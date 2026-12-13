//! Debug-only discovery for the Android emulator's virtual network.
//! The emulator maps 10.0.2.2 to host loopback. Only the rotating label
//! crosses UDP. Pairing and reconnect use the normal authenticated session.
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};

const PORT: u16 = 41421;
const QUERY: &[u8] = b"taxmate-emulator/4";

#[cfg(desktop)]
pub(super) mod host {
    use super::*;
    use std::net::{TcpListener, TcpStream};

    const LOCAL: SocketAddr = SocketAddr::new(std::net::IpAddr::V4(Ipv4Addr::LOCALHOST), PORT);

    pub(in crate::device_sync) struct Listener {
        discovery: UdpSocket,
        pairing: TcpListener,
    }

    impl Listener {
        pub(in crate::device_sync) fn start() -> Result<Option<Self>, String> {
            if std::env::var("TAXMATE_EMULATOR_SYNC").as_deref() != Ok("1") {
                return Ok(None);
            }
            Self::bind(LOCAL).map(Some).map_err(|_| {
                format!("Cannot start emulator pairing. Check local port {PORT} and try again.")
            })
        }

        fn bind(addr: SocketAddr) -> std::io::Result<Self> {
            let pairing = TcpListener::bind(addr)?;
            let discovery = UdpSocket::bind(pairing.local_addr()?)?;
            pairing.set_nonblocking(true)?;
            discovery.set_nonblocking(true)?;
            Ok(Self { discovery, pairing })
        }

        pub(in crate::device_sync) fn accept(
            &self,
            label: &str,
        ) -> std::io::Result<Option<TcpStream>> {
            let mut request = [0; 32];
            if let Ok((n, source)) = self.discovery.recv_from(&mut request) {
                if source.ip() == Ipv4Addr::LOCALHOST && &request[..n] == QUERY {
                    let _ = self.discovery.send_to(label.as_bytes(), source);
                }
            }
            match self.pairing.accept() {
                Ok((stream, peer)) if peer.ip() == Ipv4Addr::LOCALHOST => {
                    stream.set_nonblocking(false)?;
                    Ok(Some(stream))
                }
                Ok(_) => Ok(None),
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => Ok(None),
                Err(e) => Err(e),
            }
        }
    }

    pub(in crate::device_sync) fn valid(local: SocketAddr, remote: SocketAddr) -> bool {
        local == LOCAL && remote.ip() == Ipv4Addr::LOCALHOST
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn discovery_only_returns_the_label_and_stops_with_the_listener() {
            let listener = Listener::bind((Ipv4Addr::LOCALHOST, 0).into()).unwrap();
            let addr = listener.pairing.local_addr().unwrap();
            let probe = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
            use std::time::{Duration, Instant};
            let deadline = Instant::now() + Duration::from_secs(2);
            probe.set_nonblocking(true).unwrap();
            probe.send_to(QUERY, addr).unwrap();
            let mut response = [0; 64];
            let n = loop {
                assert!(listener.accept("TaxMate A1B2C3").unwrap().is_none());
                if let Ok((n, source)) = probe.recv_from(&mut response) {
                    assert_eq!(source, addr);
                    break n;
                }
                assert!(Instant::now() < deadline, "no emulator discovery reply");
                std::thread::sleep(Duration::from_millis(5));
            };
            assert_eq!(&response[..n], b"TaxMate A1B2C3");
            let client = TcpStream::connect(addr).unwrap();
            let server = loop {
                if let Some(stream) = listener.accept("TaxMate A1B2C3").unwrap() {
                    break stream;
                }
                assert!(Instant::now() < deadline, "no emulator connection");
                std::thread::sleep(Duration::from_millis(5));
            };
            assert_eq!(server.peer_addr().unwrap(), client.local_addr().unwrap());
            drop(listener);
            assert!(TcpStream::connect(addr).is_err());
        }

        #[test]
        fn only_the_dedicated_loopback_endpoint_is_valid() {
            let remote = (Ipv4Addr::LOCALHOST, 42000).into();
            assert!(valid(LOCAL, remote));
            assert!(!valid(remote, LOCAL));
            assert!(!valid(LOCAL, ([192, 168, 1, 2], 42000).into()));
            assert!(!valid(([192, 168, 1, 1], PORT).into(), remote));
        }
    }
}

#[cfg(target_os = "android")]
pub(super) mod guest {
    use super::*;
    use crate::device_sync::discovery::Peer;
    use std::time::{Duration, Instant};

    const HOST: SocketAddr =
        SocketAddr::new(std::net::IpAddr::V4(Ipv4Addr::new(10, 0, 2, 2)), PORT);

    fn is_emulator() -> bool {
        let mut value = [0; libc::PROP_VALUE_MAX as usize];
        // Android writes at most PROP_VALUE_MAX bytes, including the terminator.
        let len =
            unsafe { libc::__system_property_get(c"ro.kernel.qemu".as_ptr(), value.as_mut_ptr()) };
        len == 1 && value[0] == b'1' as libc::c_char
    }

    pub(in crate::device_sync) struct Probe {
        socket: UdpSocket,
        last: Option<(Peer, Instant)>,
    }

    impl Probe {
        pub(in crate::device_sync) fn start() -> Option<Self> {
            if !is_emulator() {
                return None;
            }
            let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
            socket.connect(HOST).ok()?;
            socket.set_nonblocking(true).ok()?;
            Some(Self { socket, last: None })
        }

        // Poll without blocking native commands. No response can supply a host or port.
        pub(in crate::device_sync) fn peer(&mut self) -> Option<Peer> {
            let mut buf = [0; 32];
            if let Ok(n) = self.socket.recv(&mut buf) {
                if let Some(label) = super::parse_label(&buf[..n]) {
                    let peer = Peer {
                        id: format!("emulator:{label}"),
                        label: label.into(),
                        addr: HOST,
                    };
                    self.last = Some((peer, Instant::now()));
                }
            }
            let _ = self.socket.send(QUERY);
            self.last
                .as_ref()
                .filter(|(_, seen)| seen.elapsed() < Duration::from_secs(2))
                .map(|(peer, _)| peer.clone())
        }
    }

    pub(in crate::device_sync) fn valid(remote: SocketAddr) -> bool {
        remote == HOST && is_emulator()
    }
}

#[cfg(any(target_os = "android", test))]
fn parse_label(bytes: &[u8]) -> Option<&str> {
    let name = std::str::from_utf8(bytes).ok()?;
    let token = name.strip_prefix("TaxMate ")?;
    (token.len() == 6 && token.bytes().all(|c| c.is_ascii_hexdigit())).then_some(name)
}

#[cfg(test)]
#[test]
fn rejects_malformed_emulator_labels() {
    assert_eq!(parse_label(b"TaxMate 0012AB"), Some("TaxMate 0012AB"));
    assert!(parse_label(b"TaxMate 0012AZ").is_none());
    assert!(parse_label(b"TaxMate 0012AB:4242").is_none());
    assert!(parse_label(b"Unknown 0012AB").is_none());
}

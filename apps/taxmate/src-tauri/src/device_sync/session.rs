use super::{
    ble::{self, Cancellation},
    discovery::{self, Peer},
    invitation::Invitation,
    protocol::{self, Link, Stream},
    DeviceSync, Phase, State, NETWORK, STALE,
};
use socket2::{Domain, Socket, Type};
use std::{
    net::{SocketAddr, TcpStream},
    thread,
    time::{Duration, Instant},
};

const UNKNOWN: &str = "The device identity did not match. Check the selected device or pair again.";
const TIMEOUT: Duration = Duration::from_secs(12);

pub(super) struct Session {
    pub token: String,
    pub phase: Phase,
    pub peer: Option<String>,
    pub code: Option<String>,
    pub socket: Option<TcpStream>,
    pub bluetooth: Option<Cancellation>,
    pub progress: super::transfer::Progress,
    pub deadline: Instant,
}

impl Session {
    pub fn new(token: String) -> Self {
        Self {
            token,
            phase: Phase::Connecting,
            peer: None,
            code: None,
            socket: None,
            bluetooth: None,
            progress: super::transfer::Progress::default(),
            deadline: Instant::now() + TIMEOUT,
        }
    }

    pub fn cancel(self) {
        if let Some(socket) = self.socket {
            let _ = socket.shutdown(std::net::Shutdown::Both);
        }
        if let Some(connection) = self.bluetooth {
            connection.cancel();
        }
    }

    pub fn validate_channel(&self) -> Result<(), String> {
        if self.bluetooth.as_ref().is_some_and(Cancellation::active) {
            return Ok(());
        }
        check_network(self.socket.as_ref().ok_or(STALE)?)
    }

    pub fn refresh_deadline(&mut self) {
        self.deadline = Instant::now()
            + if self.bluetooth.is_some() {
                Duration::from_secs(90)
            } else {
                TIMEOUT
            };
    }
}

pub(super) enum Endpoint {
    Incoming(TcpStream, String),
    Outgoing(Peer, String, Option<String>),
    IncomingQr(TcpStream, String, [u8; 16]),
    OutgoingQrLan(Vec<SocketAddr>, String, Invitation),
    IncomingQrBluetooth {
        stream: Box<dyn Stream>,
        label: String,
        secret: [u8; 16],
        cancel: Cancellation,
    },
    OutgoingQrBluetooth([u8; 16], String, Invitation),
}

fn connect(addr: SocketAddr) -> Result<TcpStream, String> {
    let source = discovery::local_source(addr.ip()).ok_or(NETWORK)?;
    let socket = Socket::new(Domain::IPV4, Type::STREAM, None).map_err(|_| NETWORK)?;
    socket
        .bind(&SocketAddr::new(source.into(), 0).into())
        .map_err(|_| NETWORK)?;
    socket
        .connect_timeout(&addr.into(), Duration::from_secs(4))
        .map_err(|_| NETWORK)?;
    Ok(socket.into())
}

fn connect_peer(peer: &Peer) -> Result<TcpStream, String> {
    #[cfg(all(debug_assertions, target_os = "android"))]
    if peer.id.starts_with("emulator:") && super::emulator::guest::valid(peer.addr) {
        return TcpStream::connect_timeout(&peer.addr, Duration::from_secs(4))
            .map_err(|_| NETWORK.into());
    }
    connect(peer.addr)
}

fn check_network(stream: &TcpStream) -> Result<(), String> {
    let local = stream.local_addr().map_err(|_| NETWORK)?;
    let remote = stream.peer_addr().map_err(|_| NETWORK)?;
    #[cfg(all(debug_assertions, desktop))]
    if super::emulator::host::valid(local, remote) {
        return Ok(());
    }
    #[cfg(all(debug_assertions, target_os = "android"))]
    if super::emulator::guest::valid(remote) {
        return Ok(());
    }
    if !discovery::is_local_connection(local.ip(), remote.ip()) {
        return Err(NETWORK.into());
    }
    Ok(())
}

impl DeviceSync {
    pub(super) fn start(&self, state: &mut State, endpoint: Endpoint) -> Result<(), String> {
        let token = state.begin()?;
        let service = self.clone();
        thread::spawn(move || {
            if let Err(error) = service.run(&token, endpoint) {
                if let Ok(mut state) = service.lock() {
                    if state.active.as_ref().is_some_and(|s| s.token == token) {
                        state.cancel();
                        state.error = Some(error);
                    }
                }
            }
        });
        Ok(())
    }

    fn run(&self, token: &str, endpoint: Endpoint) -> Result<(), String> {
        let (stream, outgoing, label, target, pin, reconnect, invitation) = match endpoint {
            Endpoint::Incoming(socket, label) => (
                self.tcp(token, socket)?,
                false,
                label,
                None,
                None,
                false,
                None,
            ),
            Endpoint::Outgoing(peer, label, pin) => {
                let reconnect = pin.is_some();
                (
                    self.tcp(token, connect_peer(&peer)?)?,
                    true,
                    label,
                    Some(peer.label),
                    pin,
                    reconnect,
                    None,
                )
            }
            Endpoint::IncomingQr(socket, label, secret) => (
                self.tcp(token, socket)?,
                false,
                label,
                None,
                None,
                false,
                Some(secret),
            ),
            Endpoint::OutgoingQrLan(addresses, label, invite) => {
                let started = Instant::now();
                let mut connection = None;
                for addr in addresses {
                    self.lock()?.session(token)?;
                    if started.elapsed() >= Duration::from_secs(8) {
                        break;
                    }
                    if let Ok(socket) = connect(addr) {
                        connection = Some(socket);
                        break;
                    }
                }
                (
                    self.tcp(token, connection.ok_or(NETWORK)?)?,
                    true,
                    label,
                    None,
                    Some(hex::encode(invite.public_key)),
                    false,
                    Some(invite.secret),
                )
            }
            Endpoint::IncomingQrBluetooth {
                stream,
                label,
                secret,
                cancel,
            } => {
                self.set_bluetooth(token, cancel)?;
                (stream, false, label, None, None, false, Some(secret))
            }
            Endpoint::OutgoingQrBluetooth(service, label, invite) => {
                let cancel = Cancellation::default();
                self.set_bluetooth(token, cancel.clone())?;
                let stream = ble::attach_android(service, cancel)?;
                (
                    stream,
                    true,
                    label,
                    None,
                    Some(hex::encode(invite.public_key)),
                    false,
                    Some(invite.secret),
                )
            }
        };
        let key = {
            let mut state = self.lock()?;
            state.session(token)?;
            let identity = state.identity.as_ref().ok_or(STALE)?;
            identity.verify_epoch()?;
            *identity.secret()
        };
        let mut link = Link::establish_stream(
            stream,
            outgoing,
            &key,
            pin.as_deref(),
            reconnect,
            invitation.as_ref(),
            &label,
        )?;
        if target.is_some_and(|name| name != link.label) {
            return Err(UNKNOWN.into());
        }
        self.authorize(token, &mut link, pin.as_deref())?;
        {
            let mut state = self.lock()?;
            state.session(token)?;
            let identity = state.identity.as_mut().ok_or(STALE)?;
            if !link.reconnect {
                identity.update(&link.remote, Some(&link.label))?;
            }
        }
        // Report Connected only after both peers have completed local storage.
        link.ready()?;
        {
            let mut state = self.lock()?;
            let session = state.session(token)?;
            session.phase = Phase::Connected;
            session.refresh_deadline();
        }
        super::transfer::run(self, token, &mut link, outgoing)
    }

    fn tcp(&self, token: &str, socket: TcpStream) -> Result<Box<dyn Stream>, String> {
        check_network(&socket)?;
        protocol::configure_tcp(&socket)?;
        self.lock()?.session(token)?.socket = Some(socket.try_clone().map_err(|_| NETWORK)?);
        Ok(Box::new(socket))
    }

    fn set_bluetooth(&self, token: &str, bluetooth: Cancellation) -> Result<(), String> {
        let mut state = self.lock()?;
        let session = state.session(token)?;
        session.bluetooth = Some(bluetooth);
        session.refresh_deadline();
        Ok(())
    }

    pub(super) fn authorize(
        &self,
        token: &str,
        link: &mut Link,
        pin: Option<&str>,
    ) -> Result<(), String> {
        let peer = if link.reconnect {
            if pin.is_some_and(|id| id != link.remote) {
                return Err(UNKNOWN.into());
            }
            self.lock()?
                .identity
                .as_ref()
                .and_then(|i| i.peers().get(&link.remote))
                .cloned()
                .ok_or(UNKNOWN)?
        } else {
            link.label.clone()
        };
        // Both ends must verify their saved keys before showing a reconnect prompt.
        link.ready()?;
        {
            let mut state = self.lock()?;
            let session = state.session(token)?;
            session.peer = Some(peer);
            session.code = (!link.reconnect).then(|| link.code.clone());
            session.phase = Phase::Confirm;
            session.deadline = Instant::now() + Duration::from_secs(60);
        }
        loop {
            let approved = self.lock()?.session(token)?.phase == Phase::Waiting;
            if link.approval(approved)? && approved {
                break;
            }
            thread::sleep(Duration::from_millis(200));
        }
        self.lock()?.session(token)?;
        link.ready()
    }
}

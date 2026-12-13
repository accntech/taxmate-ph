use super::{
    ble::{self, Cancellation},
    discovery::{self, Peer},
    invitation::Invitation,
    protocol::{self, Link, Stream},
    DeviceSync, Phase, State, NETWORK, STALE,
};
use socket2::{Domain, Socket, Type};
use std::{
    net::{SocketAddr, TcpListener, TcpStream},
    thread,
    time::{Duration, Instant},
};

const UNKNOWN: &str = "The device identity did not match. Check the selected device or pair again.";
const TIMEOUT: Duration = Duration::from_secs(12);

const TRANSFER_TIMEOUT: Duration = Duration::from_secs(30);
const RECOVERY_WINDOW: Duration = Duration::from_secs(120);

pub(super) struct Session {
    pub requesting: bool,
    pub approved: bool,
    pub token: String,
    pub phase: Phase,
    pub peer: Option<String>,
    pub remote: Option<String>,
    pub code: Option<String>,
    pub socket: Option<TcpStream>,
    pub bluetooth: Option<Cancellation>,
    pub progress: super::transfer::Progress,
    pub wake: Option<std::sync::Arc<super::wake::Wake>>,
    pub deadline: Instant,
}

impl Session {
    pub fn new(token: String) -> Self {
        Self {
            requesting: false,
            approved: false,
            token,
            phase: Phase::Connecting,
            peer: None,
            remote: None,
            code: None,
            socket: None,
            bluetooth: None,
            progress: super::transfer::Progress::default(),
            wake: None,
            deadline: Instant::now() + TIMEOUT,
        }
    }

    pub fn established(&self) -> bool {
        matches!(self.phase, Phase::Connected | Phase::Reconnecting)
    }

    pub fn cancel(mut self) {
        self.close_channel();
    }

    pub fn wake_worker(&self) {
        if let Some(wake) = &self.wake {
            wake.signal();
        }
    }

    fn close_channel(&mut self) {
        self.wake_worker();
        self.wake = None;
        if let Some(socket) = self.socket.take() {
            let _ = socket.shutdown(std::net::Shutdown::Both);
        }
        if let Some(connection) = self.bluetooth.take() {
            connection.cancel();
        }
    }

    // On wake, a suspended worker can encounter the expired deadline before
    // the monitor does. Both paths must interrupt the old transport, not discard trust.
    pub fn interrupt_if_overdue(&mut self) {
        if self.phase == Phase::Connected && Instant::now() >= self.deadline {
            self.phase = Phase::Reconnecting;
            self.deadline = Instant::now() + RECOVERY_WINDOW;
            self.close_channel();
        }
    }

    pub fn validate_channel(&self) -> Result<(), String> {
        if self.phase == Phase::Reconnecting {
            return Err(NETWORK.into());
        }
        if self.bluetooth.as_ref().is_some_and(Cancellation::active) {
            return Ok(());
        }
        check_network(self.socket.as_ref().ok_or(STALE)?)
    }

    pub fn refresh_deadline(&mut self) {
        self.deadline = Instant::now()
            + if self.bluetooth.is_some() {
                Duration::from_secs(90)
            } else if self.phase == Phase::Connected {
                TRANSFER_TIMEOUT + TIMEOUT
            } else {
                TIMEOUT
            };
    }
}

pub(super) enum Endpoint {
    Incoming(TcpStream, String, Option<String>),
    Outgoing(Peer, String, Option<String>),
    IncomingQr(TcpStream, String, [u8; 16]),
    OutgoingQrLan(Vec<SocketAddr>, String, Invitation),
    IncomingQrBluetooth {
        service: [u8; 16],
        stream: Box<dyn Stream>,
        label: String,
        secret: [u8; 16],
        cancel: Cancellation,
    },
    OutgoingQrBluetooth([u8; 16], String, Invitation),
}

// Kept only by the worker of a live, approved connection. Neither invitations
// nor addresses are stored in the pairing database.
enum Route {
    Tcp(SocketAddr),
    Bluetooth([u8; 16]),
}

fn connect(addr: SocketAddr) -> Result<TcpStream, String> {
    #[cfg(test)]
    if addr.ip().is_loopback() {
        return TcpStream::connect_timeout(&addr, Duration::from_secs(4))
            .map_err(|_| NETWORK.into());
    }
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
    #[cfg(test)]
    if local.ip().is_loopback() && remote.ip().is_loopback() {
        return Ok(());
    }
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
                    if let Some(session) = state.remove(&token) {
                        if error != protocol::ENDED {
                            state.error = Some(match &session.peer {
                                Some(peer) => format!("{peer}: {error}"),
                                None => error,
                            });
                        }
                        session.cancel();
                    }
                }
            }
        });
        Ok(())
    }

    fn run(&self, token: &str, endpoint: Endpoint) -> Result<(), String> {
        let bluetooth = match &endpoint {
            Endpoint::IncomingQrBluetooth { service, .. }
            | Endpoint::OutgoingQrBluetooth(service, ..) => Some(*service),
            _ => None,
        };
        let (stream, outgoing, label, target, pin, reconnect, invitation) = match endpoint {
            Endpoint::Incoming(socket, label, pin) => {
                let reconnect = pin.is_some();
                (
                    self.tcp(token, socket)?,
                    false,
                    label,
                    None,
                    pin,
                    reconnect,
                    None,
                )
            }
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
                service: _,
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
                let stream = ble::attach_android(service, cancel, true)?;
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
        let route = match bluetooth {
            Some(service) => Route::Bluetooth(service),
            None => {
                let mut state = self.lock()?;
                let socket = state.session(token)?.socket.as_ref().ok_or(STALE)?;
                let addr = if outgoing {
                    socket.peer_addr()
                } else {
                    socket.local_addr()
                };
                Route::Tcp(addr.map_err(|_| NETWORK)?)
            }
        };
        let remote = link.remote.clone();
        loop {
            {
                let mut state = self.lock()?;
                let session = state.session(token)?;
                if let Some(socket) = &session.socket {
                    socket
                        .set_read_timeout(Some(TRANSFER_TIMEOUT))
                        .map_err(|_| NETWORK)?;
                    socket
                        .set_write_timeout(Some(TRANSFER_TIMEOUT))
                        .map_err(|_| NETWORK)?;
                }
                session.phase = Phase::Connected;
                session.code = None;
                session.progress = Default::default();
                session.refresh_deadline();
            }
            let error = match super::transfer::run(self, token, &mut link, outgoing) {
                Ok(()) => return Ok(()),
                Err(error) => error,
            };
            // Protocol, storage and trust failures are terminal. Only a transport
            // failure can resume an already authorized pair.
            if error != protocol::LOST && error != NETWORK {
                if error != protocol::ENDED {
                    link.goodbye();
                }
                return Err(error);
            }
            drop(link);
            link = self.recover(token, &route, outgoing, &remote, &label)?;
        }
    }

    fn recover(
        &self,
        token: &str,
        route: &Route,
        outgoing: bool,
        pin: &str,
        label: &str,
    ) -> Result<Link, String> {
        let until = Instant::now() + RECOVERY_WINDOW;
        {
            let mut state = self.lock()?;
            let session = state.session(token)?;
            session.phase = Phase::Reconnecting;
            session.deadline = until;
            session.close_channel();
        }
        let mut delay = Duration::from_millis(500);
        loop {
            // The original initiator dials. The other side only listens on
            // its previous local address, without restarting public discovery.
            if outgoing {
                thread::sleep(delay);
            }
            let key = {
                let mut state = self.lock()?;
                let session = state.session(token)?;
                session.close_channel();
                let identity = state.identity.as_ref().ok_or(STALE)?;
                identity.verify_epoch()?;
                if !identity.peers().contains_key(pin) {
                    return Err(UNKNOWN.into());
                }
                *identity.secret()
            };
            let attempt = self
                .resume_stream(token, route, outgoing)
                .and_then(|stream| {
                    let mut link = Link::establish_stream(
                        stream,
                        outgoing,
                        &key,
                        Some(pin),
                        true,
                        None,
                        label,
                    )?;
                    self.authorize(token, &mut link, Some(pin))?;
                    link.ready()?;
                    Ok(link)
                });
            match attempt {
                Ok(link) => return Ok(link),
                Err(e) if e == STALE || Instant::now() >= until => return Err(e),
                Err(_) => {
                    if !outgoing {
                        thread::sleep(Duration::from_millis(250));
                    }
                    delay = (delay * 2).min(Duration::from_secs(5));
                }
            }
        }
    }

    fn resume_stream(
        &self,
        token: &str,
        route: &Route,
        outgoing: bool,
    ) -> Result<Box<dyn Stream>, String> {
        match *route {
            Route::Bluetooth(service) => {
                let cancel = Cancellation::default();
                self.lock()?.session(token)?.bluetooth = Some(cancel.clone());
                if outgoing {
                    ble::attach_android(service, cancel, false)
                } else {
                    ble::attach_desktop(service, cancel)
                }
            }
            Route::Tcp(addr) if outgoing => {
                #[cfg(all(debug_assertions, target_os = "android"))]
                if super::emulator::guest::valid(addr) {
                    return self.tcp(
                        token,
                        TcpStream::connect_timeout(&addr, Duration::from_secs(4))
                            .map_err(|_| NETWORK)?,
                    );
                }
                self.tcp(token, connect(addr)?)
            }
            Route::Tcp(addr) => {
                let listener = TcpListener::bind(addr).map_err(|_| NETWORK)?;
                listener.set_nonblocking(true).map_err(|_| NETWORK)?;
                loop {
                    self.lock()?.session(token)?;
                    match listener.accept() {
                        Ok((socket, _)) => {
                            socket.set_nonblocking(false).map_err(|_| NETWORK)?;
                            return self.tcp(token, socket);
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                            thread::sleep(Duration::from_millis(100))
                        }
                        Err(_) => return Err(NETWORK.into()),
                    }
                }
            }
        }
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
        if pin.is_some_and(|id| id != link.remote) {
            return Err(UNKNOWN.into());
        }
        let peer = if link.reconnect {
            self.lock()?
                .identity
                .as_ref()
                .and_then(|i| i.peers().get(&link.remote))
                .cloned()
                .ok_or(UNKNOWN)?
        } else {
            link.label.clone()
        };
        // Reconnect requires both saved keys. Scanning an invitation already
        // verifies the recipient key and secret. A discovered LAN name alone
        // cannot authenticate a peer, so preview the code before Request sync.
        link.ready()?;
        {
            let mut state = self.lock()?;
            // A temporary discovery label is not an identity. Reject a second
            // link to the same authenticated peer, including during recovery.
            if state
                .sessions
                .iter()
                .any(|s| s.token != token && s.remote.as_ref() == Some(&link.remote))
            {
                return Err("This device is already connected or reconnecting.".into());
            }
            let session = state.session(token)?;
            session.remote = Some(link.remote.clone());
            session.peer = Some(peer);
            if !link.reconnect {
                session.requesting = link.initiator;
                session.approved = link.initiator && pin.is_some();
                session.code = Some(link.code.clone());
                session.phase = if link.initiator && !session.approved {
                    Phase::Confirm
                } else {
                    Phase::Waiting
                };
                session.deadline = Instant::now() + Duration::from_secs(60);
            }
        }
        loop {
            let approved = link.reconnect || self.lock()?.session(token)?.approved;
            let other = link.approval(approved)?;
            if other && approved {
                break;
            }
            if other && !link.initiator {
                let mut state = self.lock()?;
                let session = state.session(token)?;
                if !session.approved {
                    session.phase = Phase::Confirm;
                }
            }
            thread::sleep(Duration::from_millis(200));
        }
        self.lock()?.session(token)?;
        link.ready()
    }
}

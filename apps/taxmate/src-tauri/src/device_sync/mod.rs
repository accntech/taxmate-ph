//! One foreground pairing prompt, with independent approved sync sessions.
mod ble;
mod checklist;
mod discovery;
#[cfg(all(debug_assertions, any(desktop, target_os = "android")))]
mod emulator;
mod evidence;
pub(crate) mod filing;
mod identity;
mod invitation;
mod protocol;
mod reconcile;
pub(crate) mod records;
mod session;
mod suite;
pub(crate) mod sync;
#[cfg(test)]
mod tests;
mod transfer;
mod ui;
mod wake;
pub(crate) use wake::observe;

use crate::app_data_secrets::random;
use discovery::Discovery;
use identity::Identity;
use invitation::{Invitation, Target};
use serde::Serialize;
use session::{Endpoint, Session};
use std::{
    collections::VecDeque,
    net::{SocketAddr, TcpListener},
    path::Path,
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::Manager;

const STALE: &str = "This connection request has ended.";
const UNAVAILABLE: &str = "Make the other device discoverable and try again.";
const NETWORK: &str = "Could not establish a connection on this local network.";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    #[default]
    Idle,
    Connecting,
    Reconnecting,
    Confirm,
    Waiting,
    Connected,
}

#[derive(Serialize)]
struct Device {
    id: String,
    label: String,
}

#[derive(Serialize, PartialEq)]
struct Connection {
    id: String,
    peer: String,
    session: String,
    phase: Phase,
}

#[derive(Serialize)]
pub(crate) struct Status {
    connections: Vec<Connection>,
    phase: Phase,
    requesting: bool,
    session: Option<String>,
    code: Option<String>,
    peer: Option<String>,
    label: Option<String>,
    invitation: Option<String>,
    #[serde(rename = "visibilityRemaining")]
    visibility_remaining: Option<u64>,
    #[serde(rename = "canShowBluetooth")]
    can_show_bluetooth: bool,
    peers: Vec<Device>,
    trusted: Vec<Device>,
    error: Option<String>,
}

struct Advertisement {
    pin: Option<String>,
    #[cfg(all(debug_assertions, desktop))]
    emulator: Option<emulator::host::Listener>,
    listener: TcpListener,
    label: String,
    deadline: Instant,
}

struct QrAdvertisement {
    invite: Invitation,
    label: String,
    deadline: Instant,
    listener: Option<TcpListener>,
    bluetooth: Option<ble::Cancellation>,
}

#[derive(Default)]
struct State {
    ui: Option<Arc<ui::Updates>>,
    pairing: Option<tauri::async_runtime::Sender<()>>,
    discovery: Option<Discovery>,
    visible: Option<Advertisement>,
    qr: Option<QrAdvertisement>,
    identity: Option<Identity>,
    sessions: Vec<Session>,
    attempts: VecDeque<Instant>,
    error: Option<String>,
    monitoring: bool,
}

impl State {
    fn pending(&self) -> Option<&Session> {
        self.sessions.iter().find(|s| !s.established())
    }

    fn connections(&self) -> Vec<Connection> {
        self.sessions
            .iter()
            .filter(|s| s.established())
            .filter_map(|s| {
                Some(Connection {
                    id: s.remote.clone()?,
                    peer: s.peer.clone()?,
                    session: s.token.clone(),
                    phase: s.phase,
                })
            })
            .collect()
    }

    fn status(&self) -> Status {
        // The single foreground prompt always takes precedence over existing links.
        let active = self.pending().or_else(|| self.sessions.last());
        let peers = self
            .discovery
            .iter()
            .flat_map(Discovery::peers)
            .map(|peer| Device {
                id: peer.id,
                label: peer.label,
            })
            .collect();
        let trusted = self
            .identity
            .iter()
            .flat_map(Identity::peers)
            .map(|(id, label)| Device {
                id: id.clone(),
                label: label.clone(),
            })
            .collect();
        Status {
            connections: self.connections(),
            phase: active.map(|a| a.phase).unwrap_or_default(),
            requesting: active.is_some_and(|s| s.requesting),
            session: active.map(|a| a.token.clone()),
            code: active
                .filter(|a| matches!(a.phase, Phase::Confirm | Phase::Waiting))
                .and_then(|a| a.code.clone()),
            peer: active.and_then(|a| a.peer.clone()),
            label: self.visible.as_ref().map(|v| v.label.clone()),
            invitation: self.qr.as_ref().map(|qr| qr.invite.encode()),
            visibility_remaining: self
                .visible
                .as_ref()
                .map(|ad| ad.deadline)
                .or_else(|| self.qr.as_ref().map(|ad| ad.deadline))
                .map(|deadline| {
                    deadline
                        .saturating_duration_since(Instant::now())
                        .as_millis()
                        .div_ceil(1000) as u64
                }),
            can_show_bluetooth: cfg!(any(
                target_os = "macos",
                target_os = "windows",
                target_os = "linux"
            )),
            peers,
            trusted,
            error: self.error.clone(),
        }
    }

    fn stop_advertising(&mut self) {
        self.visible = None;
        if let Some(connection) = self.qr.take().and_then(|qr| qr.bluetooth) {
            connection.cancel();
        }
        if let Some(d) = &mut self.discovery {
            d.stop_advertising();
        }
    }

    fn remove(&mut self, token: &str) -> Option<Session> {
        let index = self.sessions.iter().position(|s| s.token == token)?;
        let session = self.sessions.remove(index);
        self.release_identity();
        Some(session)
    }

    fn release_identity(&mut self) {
        if self.sessions.is_empty() && self.discovery.is_none() && self.pairing.is_none() {
            self.identity = None;
        }
    }

    fn cancel_pending(&mut self) {
        if let Some(index) = self.sessions.iter().position(|s| !s.established()) {
            self.sessions.remove(index).cancel();
        }
        self.release_identity();
    }

    fn expire(&mut self) {
        let now = Instant::now();
        if self.visible.as_ref().is_some_and(|v| now >= v.deadline)
            || self.qr.as_ref().is_some_and(|v| now >= v.deadline)
        {
            self.stop_advertising();
        }
        for session in &mut self.sessions {
            session.interrupt_if_overdue();
        }
        for i in (0..self.sessions.len()).rev() {
            if now >= self.sessions[i].deadline {
                let session = self.sessions.remove(i);
                self.error = Some(match &session.peer {
                    Some(peer) => format!("The connection to {peer} timed out. Try again."),
                    None => "The connection timed out. Try again.".into(),
                });
                session.cancel();
                self.release_identity();
            }
        }
    }

    fn begin(&mut self) -> Result<String, String> {
        if self.pending().is_some() {
            return Err("Finish the current pairing request first.".into());
        }
        self.stop_advertising();
        self.attempts
            .retain(|t| t.elapsed() < Duration::from_secs(60));
        if self.attempts.len() >= 5 {
            return Err("Too many pairing attempts. Try again in a minute.".into());
        }
        self.attempts.push_back(Instant::now());
        let token = hex::encode(random::<16>()?);
        self.sessions.push(Session::new(token.clone()));
        self.error = None;
        Ok(token)
    }

    fn session(&mut self, token: &str) -> Result<&mut Session, String> {
        let session = self
            .sessions
            .iter_mut()
            .find(|s| s.token == token)
            .ok_or(STALE)?;
        session.interrupt_if_overdue();
        if session.deadline <= Instant::now() {
            return Err(STALE.into());
        }
        Ok(session)
    }

    fn confirm(&mut self, token: &str) -> Result<(), String> {
        let session = self.session(token)?;
        if session.phase != Phase::Confirm {
            return Err(STALE.into());
        }
        session.phase = Phase::Waiting;
        // Keep the comparison visible on the requester until the recipient accepts.
        if !session.requesting {
            session.code = None;
        }
        session.approved = true;
        Ok(())
    }

    fn trusted_key(&self, id: &str) -> Result<String, String> {
        if self
            .sessions
            .iter()
            .any(|s| s.remote.as_deref() == Some(id))
        {
            return Err("This device is already connected or reconnecting.".into());
        }
        if !self
            .identity
            .as_ref()
            .is_some_and(|i| i.peers().contains_key(id))
        {
            return Err("This device is no longer paired.".into());
        }
        Ok(id.to_owned())
    }

    fn advertise(&mut self, id: &str) -> Result<(), String> {
        // A visibility request from a saved row is scoped to that peer.
        let pin = (!id.is_empty()).then(|| self.trusted_key(id)).transpose()?;
        self.stop_advertising();
        let discovery = self.discovery.as_mut().ok_or(UNAVAILABLE)?;
        let listener = TcpListener::bind("0.0.0.0:0").map_err(|_| NETWORK)?;
        listener.set_nonblocking(true).map_err(|_| NETWORK)?;
        #[cfg(all(debug_assertions, desktop))]
        let emulator = emulator::host::Listener::start()?;
        let label = discovery.advertise(listener.local_addr().map_err(|_| NETWORK)?.port())?;
        self.visible = Some(Advertisement {
            pin,
            #[cfg(all(debug_assertions, desktop))]
            emulator,
            listener,
            label,
            deadline: Instant::now() + Duration::from_secs(120),
        });
        Ok(())
    }

    fn accept(&mut self) -> Result<Option<Endpoint>, String> {
        if let Some(qr) = &self.qr {
            let Some(listener) = &qr.listener else {
                return Ok(None);
            };
            return match listener.accept() {
                Ok((socket, addr)) if discovery::is_local(addr.ip()) => {
                    socket.set_nonblocking(false).map_err(|_| NETWORK)?;
                    Ok(Some(Endpoint::IncomingQr(
                        socket,
                        qr.label.clone(),
                        qr.invite.secret,
                    )))
                }
                Ok(_) => Ok(None),
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => Ok(None),
                Err(_) => Err(NETWORK.into()),
            };
        }
        let Some(ad) = &self.visible else {
            return Ok(None);
        };
        #[cfg(all(debug_assertions, desktop))]
        if let Some(listener) = &ad.emulator {
            if let Some(socket) = listener.accept(&ad.label).map_err(|_| NETWORK)? {
                return Ok(Some(Endpoint::Incoming(
                    socket,
                    ad.label.clone(),
                    ad.pin.clone(),
                )));
            }
        }
        match ad.listener.accept() {
            Ok((socket, addr)) if discovery::is_local(addr.ip()) => {
                socket.set_nonblocking(false).map_err(|_| NETWORK)?;
                Ok(Some(Endpoint::Incoming(
                    socket,
                    ad.label.clone(),
                    ad.pin.clone(),
                )))
            }
            Ok(_) => Ok(None),
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => Ok(None),
            Err(_) => Err(NETWORK.into()),
        }
    }
}

#[derive(Clone, Default)]
pub(crate) struct DeviceSync(Arc<Mutex<State>>);

impl DeviceSync {
    fn lock(&self) -> Result<ui::Guard<'_>, String> {
        self.0
            .lock()
            .map(ui::Guard::new)
            .map_err(|_| "Device pairing is unavailable.".into())
    }

    // Enforce deadlines even when the webview is suspended.
    fn monitor(&self) {
        loop {
            thread::sleep(Duration::from_millis(250));
            let Ok(mut state) = self.lock() else { return };
            state.expire();
            if state.visible.is_none() && state.qr.is_none() && state.sessions.is_empty() {
                state.monitoring = false;
                return;
            }
            match state.accept() {
                Ok(None) => (),
                Ok(Some(endpoint)) => {
                    if let Err(e) = self.start(&mut state, endpoint) {
                        state.error = Some(e);
                    }
                }
                Err(e) => {
                    state.stop_advertising();
                    state.error = Some(e);
                }
            }
        }
    }

    fn show_qr(&self, state: &mut State, method: &str) -> Result<(), String> {
        let identity = state.identity.as_ref().ok_or(STALE)?;
        identity.verify_epoch()?;
        let public_key =
            curve25519_dalek::MontgomeryPoint::mul_base_clamped(*identity.secret()).to_bytes();
        let secret = random::<16>()?;
        let label = format!("TaxMate {}", hex::encode_upper(random::<3>()?));
        let (target, listener, bluetooth) = match method {
            "lan" => {
                discovery::require_local_network_permission()?;
                let addresses = invitation::lan_addresses()?;
                let listener = TcpListener::bind("0.0.0.0:0").map_err(|_| NETWORK)?;
                listener.set_nonblocking(true).map_err(|_| NETWORK)?;
                let port = listener.local_addr().map_err(|_| NETWORK)?.port();
                (Target::Lan { addresses, port }, Some(listener), None)
            }
            "bluetooth"
                if cfg!(any(
                    target_os = "macos",
                    target_os = "windows",
                    target_os = "linux"
                )) =>
            {
                (
                    Target::Bluetooth(random::<16>()?),
                    None,
                    Some(ble::Cancellation::default()),
                )
            }
            "bluetooth" => {
                return Err(
                    "Show the Bluetooth QR code on a desktop, then scan it on Android.".into(),
                )
            }
            _ => return Err("Choose LAN or Bluetooth for the pairing invitation.".into()),
        };
        state.stop_advertising();
        if let (Target::Bluetooth(service), Some(cancel)) = (&target, &bluetooth) {
            let app = self.clone();
            let cancel = cancel.clone();
            let service = *service;
            let label = label.clone();
            thread::spawn(move || app.await_bluetooth(service, label, secret, cancel));
        }
        state.qr = Some(QrAdvertisement {
            invite: Invitation {
                target,
                public_key,
                secret,
            },
            label,
            deadline: Instant::now() + Duration::from_secs(120),
            listener,
            bluetooth,
        });
        Ok(())
    }

    fn await_bluetooth(
        &self,
        service: [u8; 16],
        label: String,
        secret: [u8; 16],
        cancel: ble::Cancellation,
    ) {
        let result = ble::attach_desktop(service, cancel.clone());
        let Ok(mut state) = self.lock() else { return };
        state.expire();
        if !cancel.active()
            || !state
                .qr
                .as_ref()
                .is_some_and(|qr| qr.invite.secret == secret)
        {
            return;
        }
        // Move the cancellation handle to the active session when the Android peer arrives.
        state.qr = None;
        let result = result.and_then(|stream| {
            self.start(
                &mut state,
                Endpoint::IncomingQrBluetooth {
                    stream,
                    service,
                    label,
                    secret,
                    cancel,
                },
            )
        });
        if let Err(error) = result {
            state.error = Some(error);
        }
    }

    fn scan_qr(&self, state: &mut State, text: &str) -> Result<(), String> {
        let invite = Invitation::decode(text)?;
        let label = format!("TaxMate {}", hex::encode_upper(random::<3>()?));
        let endpoint = match &invite.target {
            Target::Lan { addresses, port } => {
                discovery::require_local_network_permission()?;
                let addresses: Vec<_> = addresses
                    .iter()
                    .copied()
                    .filter(|addr| discovery::is_local((*addr).into()))
                    .map(|addr| SocketAddr::new(addr.into(), *port))
                    .collect();
                if addresses.is_empty() {
                    return Err(
                        "Both devices must be on the same local network to use this QR code."
                            .into(),
                    );
                }
                Endpoint::OutgoingQrLan(addresses, label, invite)
            }
            Target::Bluetooth(service) => Endpoint::OutgoingQrBluetooth(*service, label, invite),
        };
        self.start(state, endpoint)
    }

    fn action(&self, root: &Path, action: &str, id: &str, target: &str) -> Result<Status, String> {
        let mut s = self.lock()?;
        s.expire();
        if action != "status" {
            s.error = None;
        }
        match action {
            "open" => {
                if s.sessions.is_empty() {
                    s.identity = Some(Identity::load(root)?);
                }
                if s.discovery.is_none() {
                    match Discovery::start(s.pairing.clone().ok_or(STALE)?) {
                        Ok(discovery) => s.discovery = Some(discovery),
                        Err(error) => s.error = Some(error),
                    }
                }
            }
            "close" => {
                s.stop_advertising();
                s.discovery = None;
                s.pairing = None;
                s.cancel_pending();
            }
            "status" => (),
            "confirm" => s.confirm(id)?,
            "cancel" | "disconnect" => {
                let phase = s.session(id)?.phase;
                let session = s.remove(id).ok_or(STALE)?;
                if phase == Phase::Connected {
                    // Revoke only this peer. Give the encrypted close notice a
                    // bounded opportunity to reach the remote worker.
                    session.wake_worker();
                    thread::spawn(move || {
                        let grace = if session.bluetooth.is_some() { 6 } else { 2 };
                        thread::sleep(Duration::from_secs(grace));
                        session.cancel();
                    });
                } else {
                    session.cancel();
                }
                if s.identity.is_none() {
                    s.identity = Some(Identity::load(root)?);
                }
            }
            _ if s.pending().is_some() => {
                return Err("Finish the current pairing request first.".into())
            }
            "advertise" => s.advertise(id)?,
            "stopAdvertising" | "hideQr" => s.stop_advertising(),
            "showQr" => self.show_qr(&mut s, id)?,
            "scanQr" => self.scan_qr(&mut s, id)?,
            "pair" | "reconnect" => {
                let reconnect = action == "reconnect";
                let pin = reconnect.then(|| s.trusted_key(id)).transpose()?;
                let selected = if reconnect { target } else { id };
                let peer = s
                    .discovery
                    .as_ref()
                    .ok_or(UNAVAILABLE)?
                    .peers()
                    .into_iter()
                    .find(|p| p.id == selected)
                    .ok_or(UNAVAILABLE)?;
                let label = match s.visible.as_ref() {
                    Some(v) => v.label.clone(),
                    None => format!("TaxMate {}", hex::encode_upper(random::<3>()?)),
                };
                self.start(&mut s, Endpoint::Outgoing(peer, label, pin))?;
            }
            "forget" => {
                s.trusted_key(id)?;
                if s.visible.as_ref().and_then(|ad| ad.pin.as_deref()) == Some(id) {
                    s.stop_advertising();
                }
                // Bookkeeping can be regenerated on catch-up. A failed write
                // must leave the saved trust available for a retry.
                sync::forget_delivery(root, id)?;
                s.identity.as_mut().ok_or(STALE)?.update(id, None)?;
            }
            _ => return Err("Unknown device pairing action.".into()),
        }
        if !s.monitoring && (s.visible.is_some() || s.qr.is_some() || !s.sessions.is_empty()) {
            s.monitoring = true;
            let service = self.clone();
            thread::spawn(move || service.monitor());
        }
        // This command returns the current pairing state directly to the dialog.
        s.pairing_read();
        Ok(s.status())
    }
}

#[tauri::command]
pub(crate) async fn device_sync(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, DeviceSync>,
    action: String,
    id: Option<String>,
    target: Option<String>,
) -> Result<Status, String> {
    if window.label() != "main" {
        return Err("Open Settings in the main window.".into());
    }
    let root = window.path().app_data_dir().map_err(|e| e.to_string())?;
    let service = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if action == "open" {
            service.watch_pairing(window.app_handle())?;
        }
        service.action(
            &root,
            &action,
            id.as_deref().unwrap_or_default(),
            target.as_deref().unwrap_or_default(),
        )
    })
    .await
    .map_err(|_| "Could not complete device pairing.")?
}

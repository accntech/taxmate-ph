//! Separate payload-free notifications keep record updates from waking discovery.
//! Each queue holds at most one pending invalidation for the main window.
use super::{wake, DeviceSync, Phase, State};
use std::{
    ops::{Deref, DerefMut},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, MutexGuard,
    },
};
use tauri::{async_runtime, Emitter, EventTarget};

pub(super) struct Updates {
    root: PathBuf,
    sender: async_runtime::Sender<()>,
    writing: AtomicBool,
}

impl Updates {
    fn new(root: PathBuf) -> (Arc<Self>, async_runtime::Receiver<()>) {
        let (sender, receiver) = async_runtime::channel(1);
        let updates = Arc::new(Self {
            root,
            sender,
            writing: AtomicBool::new(false),
        });
        wake::subscribe(updates.clone());
        (updates, receiver)
    }

    fn notify(&self) {
        let _ = self.sender.try_send(());
    }

    pub fn take_write(&self) -> bool {
        self.writing.swap(false, Ordering::AcqRel)
    }
}

impl wake::Listener for Updates {
    fn committed(&self, root: &Path) {
        if self.root == root {
            self.writing.store(true, Ordering::Release);
            self.notify();
        }
    }
}

fn forward(app: &tauri::AppHandle, event: &'static str, mut receiver: async_runtime::Receiver<()>) {
    let app = app.clone();
    async_runtime::spawn(async move {
        while receiver.recv().await.is_some() {
            let _ = app.emit_to(EventTarget::webview_window("main"), event, ());
        }
    });
}

impl DeviceSync {
    pub(super) fn watch_pairing(&self, app: &tauri::AppHandle) -> Result<(), String> {
        let mut state = self.lock()?;
        if state.pairing.is_none() {
            let (sender, receiver) = async_runtime::channel(1);
            state.pairing = Some(sender);
            forward(app, "taxmate-pairing-changed", receiver);
        }
        Ok(())
    }

    // Registered by the first summary request, including when no device is
    // connected. Reloading the webview reuses the same native subscription.
    pub(super) fn watch_ui(&self, root: &Path, app: &tauri::AppHandle) -> Result<(), String> {
        let mut state = self.lock()?;
        if state.ui.is_none() {
            let (updates, receiver) = Updates::new(root.to_owned());
            state.ui = Some(updates);
            forward(app, "taxmate-sync-changed", receiver);
        }
        Ok(())
    }

    pub(crate) fn stop_ui(&self) {
        if let Ok(mut state) = self.lock() {
            state.ui = None;
            state.pairing = None;
            state.discovery = None;
        }
    }
}

// Compare only state visible to the summary. Network heartbeats, deadline
// refreshes, and status reads must not trigger webview requests.
#[derive(PartialEq)]
struct Snapshot {
    discovery: bool,
    trusted: usize,
    sessions: Vec<(Phase, i64, usize, usize, bool)>,
    error: Option<String>,
}

impl State {
    fn snapshot(&self) -> Snapshot {
        Snapshot {
            discovery: self.discovery.is_some(),
            trusted: self
                .identity
                .as_ref()
                .map_or(0, |identity| identity.peers().len()),
            sessions: self
                .sessions
                .iter()
                .map(|s| {
                    let p = &s.progress;
                    (s.phase, p.ack, p.sent, p.received, p.ready)
                })
                .collect(),
            error: self.error.clone(),
        }
    }
}

// While the dialog is open, also observe the fields changed by the transport
// workers and by expiry. Compare deadlines, never the seconds left on screen.
#[derive(PartialEq)]
struct Pairing {
    connections: Vec<super::Connection>,
    phase: Phase,
    session: Option<String>,
    peer: Option<String>,
    code: Option<String>,
    requesting: bool,
    visible: Option<std::time::Instant>,
    qr: Option<std::time::Instant>,
    error: Option<String>,
}

impl State {
    fn pairing_snapshot(&self) -> Option<Pairing> {
        self.pairing.as_ref()?;
        let active = self.pending();
        Some(Pairing {
            connections: self.connections(),
            phase: active.map(|s| s.phase).unwrap_or_default(),
            session: active.map(|s| s.token.clone()),
            peer: active.and_then(|s| s.peer.clone()),
            code: active.and_then(|s| s.code.clone()),
            requesting: active.is_some_and(|s| s.requesting),
            visible: self.visible.as_ref().map(|ad| ad.deadline),
            qr: self.qr.as_ref().map(|ad| ad.deadline),
            error: self.error.clone(),
        })
    }
}

pub(super) struct Guard<'a> {
    state: MutexGuard<'a, State>,
    before: Snapshot,
    pairing_before: Option<Pairing>,
}

impl<'a> Guard<'a> {
    pub fn pairing_read(&mut self) {
        self.pairing_before = None;
    }

    pub fn new(state: MutexGuard<'a, State>) -> Self {
        Self {
            before: state.snapshot(),
            pairing_before: state.pairing_snapshot(),
            state,
        }
    }
}

impl Deref for Guard<'_> {
    type Target = State;
    fn deref(&self) -> &State {
        &self.state
    }
}

impl DerefMut for Guard<'_> {
    fn deref_mut(&mut self) -> &mut State {
        &mut self.state
    }
}

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        if let Some(sender) = &self.state.pairing {
            if self.pairing_before.is_some() && self.pairing_before != self.state.pairing_snapshot()
            {
                let _ = sender.try_send(());
            }
        }
        if let Some(ui) = &self.state.ui {
            if self.before != self.state.snapshot() {
                ui.notify();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_data;

    #[test]
    fn pairing_follows_session_changes_without_feedback_from_status_or_progress() {
        let service = DeviceSync::default();
        let (sender, mut receiver) = async_runtime::channel(1);
        service.lock().unwrap().pairing = Some(sender);
        assert!(receiver.try_recv().is_err());
        let token = service.lock().unwrap().begin().unwrap();
        receiver.try_recv().unwrap();
        service.lock().unwrap().session(&token).unwrap().peer = Some("Phone".into());
        receiver.try_recv().unwrap();
        service.lock().unwrap().session(&token).unwrap().phase = Phase::Confirm;
        receiver.try_recv().unwrap();
        service.lock().unwrap().session(&token).unwrap().code = Some("123456".into());
        receiver.try_recv().unwrap();
        let root = tempfile::tempdir().unwrap();
        service.action(root.path(), "confirm", &token, "").unwrap();
        service.action(root.path(), "status", "", "").unwrap();
        service
            .lock()
            .unwrap()
            .session(&token)
            .unwrap()
            .progress
            .sent += 1;
        service
            .lock()
            .unwrap()
            .session(&token)
            .unwrap()
            .refresh_deadline();
        assert!(receiver.try_recv().is_err());
        service.lock().unwrap().remove(&token).unwrap().cancel();
        receiver.try_recv().unwrap();
        service.lock().unwrap().error = Some("Unavailable".into());
        receiver.try_recv().unwrap();
        service.action(root.path(), "close", "", "").unwrap();
        assert!(receiver.is_closed());
    }

    #[test]
    fn expiry_of_an_older_link_notifies_without_dismissing_a_new_prompt() {
        let service = DeviceSync::default();
        let (sender, mut receiver) = async_runtime::channel(1);
        let (old, pending) = {
            let mut state = service.lock().unwrap();
            state.pairing = Some(sender);
            let old = state.begin().unwrap();
            let session = state.session(&old).unwrap();
            session.peer = Some("Laptop".into());
            session.remote = Some("first".into());
            session.phase = Phase::Reconnecting;
            session.deadline = std::time::Instant::now();
            let pending = state.begin().unwrap();
            state.session(&pending).unwrap().phase = Phase::Confirm;
            (old, pending)
        };
        service.lock().unwrap().expire();
        receiver.try_recv().unwrap();
        let mut state = service.lock().unwrap();
        assert!(state.session(&old).is_err());
        assert_eq!(state.status().session.as_ref(), Some(&pending));
        assert_eq!(state.status().phase, Phase::Confirm);
    }

    #[test]
    fn offline_changes_reach_the_ui_and_coalesce_before_consumption() {
        let root = tempfile::tempdir().unwrap();
        let db = app_data::open_database(root.path()).unwrap();
        let (updates, mut receiver) = Updates::new(root.path().to_owned());
        db.execute_batch(
            "CREATE TABLE sync_log(id INTEGER PRIMARY KEY);
            CREATE TABLE sync_manual(id INTEGER PRIMARY KEY);
            CREATE TABLE sync_dirty(id INTEGER PRIMARY KEY);
            BEGIN; INSERT INTO sync_log VALUES(1); ROLLBACK;",
        )
        .unwrap();
        assert!(receiver.try_recv().is_err());
        db.execute_batch("INSERT INTO sync_log VALUES(2); INSERT INTO sync_dirty VALUES(2);")
            .unwrap();
        receiver.try_recv().unwrap();
        assert!(receiver.try_recv().is_err());
        assert!(updates.take_write());
        assert!(!updates.take_write());
        db.execute_batch("INSERT INTO sync_manual VALUES(1);")
            .unwrap();
        receiver.try_recv().unwrap();
        assert!(updates.take_write());
    }

    #[test]
    fn progress_connection_and_errors_notify_but_idle_activity_does_not() {
        let root = tempfile::tempdir().unwrap();
        let service = DeviceSync::default();
        let (updates, mut receiver) = Updates::new(root.path().to_owned());
        service.lock().unwrap().ui = Some(updates.clone());
        let token = service.lock().unwrap().begin().unwrap();
        receiver.try_recv().unwrap();
        service.lock().unwrap().session(&token).unwrap().phase = Phase::Connected;
        receiver.try_recv().unwrap();
        service
            .lock()
            .unwrap()
            .session(&token)
            .unwrap()
            .progress
            .ready = true;
        receiver.try_recv().unwrap();
        service
            .lock()
            .unwrap()
            .session(&token)
            .unwrap()
            .progress
            .sent += 1;
        receiver.try_recv().unwrap();
        service
            .lock()
            .unwrap()
            .session(&token)
            .unwrap()
            .refresh_deadline();
        service.lock().unwrap().status();
        assert!(receiver.try_recv().is_err());
        service.lock().unwrap().session(&token).unwrap().phase = Phase::Reconnecting;
        receiver.try_recv().unwrap();
        service.lock().unwrap().remove(&token).unwrap().cancel();
        receiver.try_recv().unwrap();
        service.lock().unwrap().error = Some("Unavailable".into());
        receiver.try_recv().unwrap();
        assert!(!updates.take_write());
    }
}

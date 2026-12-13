//! Wake a connected worker for journal commits, peer traffic or cancellation.
//! SQLite callbacks never take a session lock or perform database work.
use super::NETWORK;
use polling::{Event, Events, Poller};
use rusqlite::{hooks::Action, Connection};
use std::{
    net::TcpStream,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, Weak,
    },
    time::Instant,
};

pub(super) trait Listener: Send + Sync {
    fn committed(&self, root: &Path);
}

static LISTENERS: Mutex<Vec<Weak<dyn Listener>>> = Mutex::new(Vec::new());

pub(super) fn subscribe(listener: Arc<dyn Listener>) {
    let mut listeners = LISTENERS.lock().unwrap_or_else(|e| e.into_inner());
    listeners.retain(|entry| entry.strong_count() != 0);
    listeners.push(Arc::downgrade(&listener));
}

pub(super) struct Wake {
    root: PathBuf,
    pending: AtomicBool,
    poller: Poller,
}

impl Listener for Wake {
    fn committed(&self, root: &Path) {
        if self.root == root {
            self.signal();
        }
    }
}

impl Wake {
    pub fn subscribe(root: &Path) -> Result<Arc<Self>, String> {
        let wake = Arc::new(Self {
            root: root.to_owned(),
            pending: AtomicBool::new(false),
            poller: Poller::new().map_err(|_| NETWORK)?,
        });
        subscribe(wake.clone());
        Ok(wake)
    }

    pub fn signal(&self) {
        self.pending.store(true, Ordering::Release);
        let _ = self.poller.notify();
    }

    pub fn take_pending(&self) -> bool {
        self.pending.swap(false, Ordering::AcqRel)
    }

    // Only watch the socket while idle. Readiness from an active bulk transfer
    // must never be mistaken for a new control frame.
    pub fn wait(&self, tcp: Option<&TcpStream>, deadline: Instant) -> Result<bool, String> {
        if self.pending.load(Ordering::Acquire) {
            return Ok(false);
        }
        let mut events = Events::new();
        if let Some(socket) = tcp {
            // SAFETY: the borrowed socket stays alive through delete, including on wait errors.
            unsafe { self.poller.add(socket, Event::readable(0)) }.map_err(|_| NETWORK)?;
        }
        let result = self.poller.wait_deadline(&mut events, deadline);
        if let Some(socket) = tcp {
            self.poller.delete(socket).map_err(|_| NETWORK)?;
        }
        result.map(|count| count > 0).map_err(|_| NETWORK.into())
    }
}

pub(crate) fn observe(db: &mut Connection, root: &Path) -> rusqlite::Result<()> {
    let changed = Arc::new(AtomicBool::new(false));
    let writes = changed.clone();
    db.update_hook(Some(move |action, schema: &str, table: &str, _| {
        if action == Action::SQLITE_INSERT
            && schema == "main"
            && matches!(table, "sync_log" | "sync_dirty" | "sync_manual")
        {
            writes.store(true, Ordering::Relaxed);
        }
    }))?;
    // A rollback can leave this hint set until the next commit. The worker
    // checks the committed watermark before sending anything. Avoid a rollback
    // callback: SQLite can invoke it during close after freeing hook data.
    let root = root.to_owned();
    db.commit_hook(Some(move || {
        // Resolve the subscriber at commit time, including for handles opened
        // before pairing or before an automatic reconnect.
        if changed.swap(false, Ordering::Relaxed) {
            let listeners = LISTENERS.lock().unwrap_or_else(|e| e.into_inner());
            for listener in listeners.iter().filter_map(Weak::upgrade) {
                listener.committed(&root);
            }
        }
        false
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commit_hints_are_scoped_and_include_trigger_writes() {
        let root = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let db = crate::app_data::open_database(root.path()).unwrap();
        db.execute_batch(
            "CREATE TABLE sync_log(id INTEGER PRIMARY KEY);
            CREATE TABLE sync_dirty(id INTEGER PRIMARY KEY);
            CREATE TABLE sync_delivery(id INTEGER PRIMARY KEY);
            CREATE TABLE receipts(id INTEGER PRIMARY KEY);
            CREATE TRIGGER payment AFTER INSERT ON receipts
                BEGIN INSERT OR IGNORE INTO sync_dirty VALUES(1); END;",
        )
        .unwrap();
        let wake = Wake::subscribe(root.path()).unwrap();
        let unrelated = Wake::subscribe(other.path()).unwrap();
        db.execute_batch("INSERT INTO receipts VALUES(1);").unwrap();
        assert!(wake.take_pending());
        db.execute_batch("INSERT INTO sync_delivery VALUES(1);")
            .unwrap();
        assert!(!wake.take_pending());
        db.execute_batch("BEGIN; INSERT INTO sync_log VALUES(1),(2); COMMIT;")
            .unwrap();
        assert!(wake.take_pending());
        assert!(!wake.take_pending());
        assert!(!unrelated.take_pending());
        db.execute_batch("BEGIN; INSERT INTO sync_log VALUES(3);")
            .unwrap();
        assert!(!wake.take_pending());
        db.execute_batch("ROLLBACK;").unwrap();
        assert!(!wake.take_pending());
        // Closing with an outstanding write implicitly rolls it back.
        db.execute_batch("BEGIN; INSERT INTO sync_log VALUES(3);")
            .unwrap();
        drop(db);
        assert!(!wake.take_pending());
    }
}

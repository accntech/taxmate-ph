//! Serialized, bounded pulls over the mutually approved Noise stream. Each
//! direction advertises immutable IDs in local journal order. The peer asks
//! for gaps only. A reconnect can start at zero without replaying record bodies.
use super::{
    protocol::{Link, MESSAGE_LIMIT},
    reconcile::{Node, INVALID},
    sync::{self, sql},
    wake::Wake,
    DeviceSync, Phase, NETWORK, STALE,
};
use crate::app_data;
use rusqlite::{params, Connection, TransactionBehavior};
use serde_json::{json, Value};
use std::{
    net::TcpStream,
    thread,
    time::{Duration, Instant},
};

const PAGE: usize = 48;
const MAX_BATCH: usize = 6 * 1024 * 1024;
#[derive(Clone, Default)]
pub(super) struct Progress {
    pub ack: i64,
    pub sent: usize,
    pub received: usize,
    pub ready: bool,
    event_driven: bool,
    #[cfg(test)]
    pub rounds: usize,
}

struct Channel<'a> {
    service: &'a DeviceSync,
    token: &'a str,
    link: &'a mut Link,
}
impl Channel<'_> {
    fn local<T>(&self, op: impl FnOnce(&Connection) -> Result<T, String>) -> Result<T, String> {
        self.transaction(TransactionBehavior::Immediate, op)
    }

    fn transaction<T>(
        &self,
        behavior: TransactionBehavior,
        op: impl FnOnce(&Connection) -> Result<T, String>,
    ) -> Result<T, String> {
        // Holding the session guard prevents a revoked peer from committing a batch.
        // Never hold this guard or the app-data lease across a network call.
        let mut state = self.service.lock()?;
        let session = state.session(self.token)?;
        session.validate_channel()?;
        if session.phase != Phase::Connected {
            return Err(STALE.into());
        }
        session.refresh_deadline();
        let identity = state.identity.as_ref().ok_or(STALE)?;
        let root = identity.root();
        let _lease = app_data::lease(root, false)?;
        identity.verify_epoch()?;
        let mut db = app_data::open_database(root)?;
        // A writer can briefly hold SQLite during a save. Wait before starting
        // the transaction, never replay a partially applied batch or Noise frame.
        db.busy_timeout(Duration::from_secs(12)).map_err(sql)?;
        let tx = db.transaction_with_behavior(behavior).map_err(sql)?;
        let result = op(&tx)?;
        tx.commit().map_err(sql)?;
        Ok(result)
    }

    fn validate(&self) -> Result<(), String> {
        let mut state = self.service.lock()?;
        let session = state.session(self.token)?;
        session.validate_channel()?;
        session.refresh_deadline();
        state.identity.as_ref().ok_or(STALE)?.verify_epoch()
    }

    fn frame(&mut self, data: &[u8]) -> Result<Vec<u8>, String> {
        self.validate()?;
        self.link.exchange(data)
    }

    fn control(&mut self, v: Value) -> Result<Value, String> {
        let bytes = self.frame(v.to_string().as_bytes())?;
        serde_json::from_slice(&bytes).map_err(|_| INVALID.into())
    }

    fn exchange(&mut self, bytes: &[u8]) -> Result<Vec<u8>, String> {
        if bytes.len() > MAX_BATCH {
            return Err(INVALID.into());
        }
        let incoming = self
            .control(json!(bytes.len()))?
            .as_u64()
            .filter(|n| *n <= MAX_BATCH as u64)
            .ok_or(INVALID)? as usize;
        let mut out = Vec::with_capacity(incoming);
        for i in (0..incoming.max(bytes.len())).step_by(MESSAGE_LIMIT) {
            let end = (i + MESSAGE_LIMIT).min(bytes.len());
            let frame = self.frame(&bytes[i.min(end)..end])?;
            if frame.len() != incoming.saturating_sub(i).min(MESSAGE_LIMIT) {
                return Err(INVALID.into());
            }
            out.extend(frame);
        }
        Ok(out)
    }

    fn idle(&mut self, wake: &Wake, tcp: Option<&TcpStream>, ack: i64) -> Result<(), String> {
        // Heartbeats detect a lost peer without advertising or scanning records.
        // Bluetooth has a pull-only GATT stream and an eight-second read timeout.
        let heartbeat = Duration::from_secs(if tcp.is_some() { 15 } else { 4 });
        let mut deadline = Instant::now() + heartbeat;
        loop {
            let readable = wake.wait(tcp, deadline)?;
            // SQLite invokes commit hooks before releasing the write lock. An
            // IMMEDIATE transaction waits for visibility, flushes trigger-only
            // changes, and suppresses wakes for already acknowledged revisions.
            let changed = wake.take_pending()
                && self.local(|db| {
                    sync::flush(db)?;
                    Ok(sync::watermark(db)? > ack)
                })?;
            if !changed && !readable && Instant::now() < deadline {
                continue;
            }
            self.validate()?;
            let send_first = if tcp.is_some() {
                !readable
            } else {
                self.link.initiator
            };
            if self.link.idle(changed, send_first)? {
                return Ok(());
            }
            deadline = Instant::now() + heartbeat;
        }
    }

    fn round(&mut self, progress: &mut Progress) -> Result<bool, String> {
        #[cfg(test)]
        {
            progress.rounds += 1;
        }
        // Read a consistent snapshot without competing for the writer slot.
        // Restart under a write lock only if an edit needs journaling.
        let page_at_ack = |db: &Connection| -> Result<_, String> {
            Ok((inventory(db, progress.ack)?, sync::watermark(db)?))
        };
        let clean = self.transaction(TransactionBehavior::Deferred, |db| {
            let dirty = db
                .query_row("SELECT EXISTS(SELECT 1 FROM sync_dirty)", [], |row| {
                    row.get::<_, bool>(0)
                })
                .map_err(sql)?;
            if dirty {
                Ok(None)
            } else {
                page_at_ack(db).map(Some)
            }
        })?;
        let (page, end) = match clean {
            Some(snapshot) => snapshot,
            None => self.local(|db| {
                sync::flush(db)?;
                page_at_ack(db)
            })?,
        };
        let ids: Vec<_> = page.iter().map(|(_, id, _)| id.clone()).collect();
        let last = page.last().map_or(progress.ack, |row| row.0);
        let manifest = self.control(json!({"v":2,"ids":ids,"more":last<end,"wake":true}))?;
        if manifest["v"] != 2 {
            return Err(INVALID.into());
        }
        progress.event_driven = manifest["wake"] == true;
        let advertised: Vec<String> =
            serde_json::from_value(manifest["ids"].clone()).map_err(|_| INVALID)?;
        if advertised.len() > PAGE
            || advertised
                .iter()
                .any(|id| id.len() != 64 || !id.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Err(INVALID.into());
        }
        if ids.is_empty() && advertised.is_empty() && progress.ready {
            return Ok(true);
        }
        let need =
            self.transaction(TransactionBehavior::Deferred, |db| missing(db, &advertised))?;
        let requested: Vec<String> =
            serde_json::from_value(self.control(json!(need))?).map_err(|_| INVALID)?;
        let selected: Vec<_> = page
            .iter()
            .filter(|(_, id, _)| requested.contains(id))
            .collect();
        if !selected.iter().map(|(_, id, _)| id).eq(requested.iter()) {
            return Err(INVALID.into());
        }
        let send = selected
            .iter()
            .map(|row| row.2.as_str())
            .collect::<Vec<_>>()
            .join(",");
        let bytes = self.exchange(format!("[{send}]").as_bytes())?;
        let nodes: Vec<Node> = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
        if nodes.len() != need.len() || !nodes.iter().zip(&need).all(|(n, id)| n.id() == *id) {
            return Err(INVALID.into());
        }
        let peer = format!("Via {}", self.link.label);
        self.local(|db| sync::receive(db, nodes, &peer))?;
        // Only committed journal rows or durable conflicts are acknowledged.
        if self.control(json!(advertised))? != json!(ids) {
            return Err(INVALID.into());
        }
        // Received rows and any resulting merges enter the other journal.
        // Drain those IDs in the same burst, before either side waits for a wake.
        let complete = last == end
            && manifest["more"] == false
            && (!progress.event_driven || (requested.is_empty() && need.is_empty()));
        let receipt = sync::delivery_id(&self.link.remote);
        self.local(|db| {
            db.execute(
                "INSERT OR IGNORE INTO sync_shared SELECT DISTINCT key FROM sync_log WHERE seq>?1 AND seq<=?2",
                params![progress.ack, last],
            ).map_err(sql)?;
            db.execute(
                "INSERT INTO sync_delivery VALUES(?1,?2,CASE WHEN ?3 THEN unixepoch()*1000 END)
                 ON CONFLICT(id) DO UPDATE SET ack=max(ack,excluded.ack),completed=coalesce(excluded.completed,completed)",
                params![receipt, last, complete],
            ).map_err(sql)?;
            Ok(())
        })?;
        progress.ack = last;
        progress.ready = complete;
        progress.sent += requested.len();
        progress.received += need.len();
        Ok(complete)
    }
}
fn inventory(db: &Connection, after: i64) -> Result<Vec<(i64, String, String)>, String> {
    let mut stmt = db
        .prepare("SELECT seq,id,body FROM sync_log WHERE seq>?1 ORDER BY seq LIMIT ?2")
        .map_err(sql)?;
    let mut rows = stmt.query(params![after, PAGE]).map_err(sql)?;
    let mut page = vec![];
    let mut size = 2;
    while let Some(row) = rows.next().map_err(sql)? {
        let body: String = row.get(2).map_err(sql)?;
        size += body.len() + 1;
        if size > MAX_BATCH {
            if page.is_empty() {
                return Err(INVALID.into());
            }
            break;
        }
        page.push((row.get(0).map_err(sql)?, row.get(1).map_err(sql)?, body));
    }
    Ok(page)
}
fn missing(db: &Connection, ids: &[String]) -> Result<Vec<String>, String> {
    let mut q = db
        .prepare("SELECT EXISTS(SELECT 1 FROM sync_log WHERE id=?1)")
        .map_err(sql)?;
    let mut result = vec![];
    for id in ids {
        if !q.query_row([id], |r| r.get::<_, bool>(0)).map_err(sql)? {
            result.push(id.clone());
        }
    }
    Ok(result)
}

pub(super) fn run(
    service: &DeviceSync,
    token: &str,
    link: &mut Link,
    _initiator: bool,
) -> Result<(), String> {
    let mut channel = Channel {
        service,
        token,
        link,
    };
    let root = service
        .lock()?
        .identity
        .as_ref()
        .ok_or(STALE)?
        .root()
        .to_owned();
    crate::alphalist::migrate(&root)?;
    // Subscribe before the first snapshot so saves racing catch-up stay pending.
    let wake = Wake::subscribe(&root)?;
    let tcp = {
        let mut state = service.lock()?;
        let session = state.session(token)?;
        session.wake = Some(wake.clone());
        session
            .socket
            .as_ref()
            .map(TcpStream::try_clone)
            .transpose()
            .map_err(|_| NETWORK)?
    };
    let receipt = sync::delivery_id(&channel.link.remote);
    channel.local(|db| {
        sync::init(db)?;
        db.execute(
            "INSERT OR IGNORE INTO sync_delivery VALUES(?1,0,NULL)",
            [receipt],
        )
        .map_err(sql)?;
        Ok(())
    })?;
    let mut progress = Progress::default();
    loop {
        let caught_up = channel.round(&mut progress)?;
        service.lock()?.session(token)?.progress = progress.clone();
        if caught_up {
            if progress.event_driven {
                channel.idle(&wake, tcp.as_ref(), progress.ack)?;
            } else {
                // Older v2 peers expect another manifest after every round.
                thread::sleep(Duration::from_millis(900));
            }
        }
    }
}

#[cfg(test)]
#[path = "transfer_tests.rs"]
mod tests;

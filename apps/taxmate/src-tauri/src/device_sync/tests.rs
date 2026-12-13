use super::protocol::Link;
use std::net::{TcpListener, TcpStream};
use std::thread;

pub(super) fn links() -> (Link, Link) {
    channel(None)
}

fn channel(pin: Option<&str>) -> (Link, Link) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let responder = thread::spawn(move || {
        let (socket, _) = listener.accept().unwrap();
        Link::establish(socket, false, &[7; 32], None, "TaxMate 1234AB").unwrap()
    });
    let initiator = Link::establish(
        TcpStream::connect(addr).unwrap(),
        true,
        &[9; 32],
        pin,
        "TaxMate 5678CD",
    )
    .unwrap();
    (initiator, responder.join().unwrap())
}

#[test]
fn pairing_displays_the_same_code_and_pins_stable_peer_keys() {
    let (a, b) = links();
    assert_eq!(a.code, b.code);
    assert_eq!(a.code.len(), 6);
    assert!(a.code.bytes().all(|digit| digit.is_ascii_digit()));
    assert_eq!(a.label, "TaxMate 1234AB");
    assert_eq!(b.label, "TaxMate 5678CD");
    assert_ne!(a.remote, b.remote);
    let (next_a, next_b) = links();
    assert_eq!(a.remote, next_a.remote);
    assert_eq!(b.remote, next_b.remote);
    assert_ne!(a.binding, next_a.binding);
}

use super::{DeviceSync, Phase, State};
use std::time::{Duration, Instant};

#[test]
fn stale_confirmation_cannot_approve_a_different_session() {
    let mut state = State::default();
    let old = state.begin().unwrap();
    state.cancel();
    let new = state.begin().unwrap();
    state.session(&new).unwrap().phase = Phase::Confirm;
    assert!(state.confirm(&old).is_err());
    assert_eq!(state.session(&new).unwrap().phase, Phase::Confirm);
    state.session(&new).unwrap().deadline = Instant::now();
    assert!(state.confirm(&new).is_err());
}

#[test]
fn an_unsent_request_cannot_be_approved_remotely() {
    let (mut a, mut b) = links();
    let worker = thread::spawn(move || {
        assert!(a.approval(false).unwrap());
    });
    assert!(!b.approval(true).unwrap());
    worker.join().unwrap();
    assert!(b.approval(true).is_err());
}

fn wait_for(service: &DeviceSync, phase: Phase) -> super::Status {
    let start = Instant::now();
    loop {
        let status = service.lock().unwrap().status();
        if status.phase == phase {
            return status;
        }
        assert!(
            start.elapsed() < Duration::from_secs(3),
            "stalled at {:?}, expected {:?}, error {:?}",
            status.phase,
            phase,
            status.error
        );
        thread::sleep(Duration::from_millis(10));
    }
}

fn approve(service: &DeviceSync, token: &str) {
    service.lock().unwrap().confirm(token).unwrap();
}

fn start_approval(
    service: &DeviceSync,
    mut link: Link,
    pin: Option<String>,
) -> thread::JoinHandle<Result<(), String>> {
    let token = service.lock().unwrap().begin().unwrap();
    let service = service.clone();
    thread::spawn(move || service.authorize(&token, &mut link, pin.as_deref()))
}

#[test]
fn nearby_recipient_can_accept_only_after_the_requester_verifies_the_code() {
    let (left, right) = links();
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    let first = start_approval(&a, left, None);
    let second = start_approval(&b, right, None);
    let sa = wait_for(&a, Phase::Confirm);
    let sb = wait_for(&b, Phase::Waiting);
    assert!(sa.requesting && !sb.requesting && sa.code.is_some());
    assert_eq!(sa.code, sb.code);
    assert!(b
        .lock()
        .unwrap()
        .confirm(sb.session.as_ref().unwrap())
        .is_err());
    approve(&a, sa.session.as_ref().unwrap());
    assert_eq!(wait_for(&a, Phase::Waiting).code, sb.code);
    wait_for(&b, Phase::Confirm);
    thread::sleep(Duration::from_millis(250));
    assert!(!first.is_finished() && !second.is_finished());
    approve(&b, sb.session.as_ref().unwrap());
    first.join().unwrap().unwrap();
    second.join().unwrap().unwrap();
}

#[test]
fn canceled_request_cannot_be_completed_by_remote_confirmation() {
    let (left, right) = links();
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    let first = start_approval(&a, left, None);
    let second = start_approval(&b, right, None);
    let sa = wait_for(&a, Phase::Confirm);
    approve(&a, sa.session.as_ref().unwrap());
    wait_for(&b, Phase::Confirm);
    b.lock().unwrap().cancel();
    assert!(first.join().unwrap().is_err());
    assert!(second.join().unwrap().is_err());
    assert!(b.lock().unwrap().status().trusted.is_empty());
}

#[test]
fn reconnect_checks_pinned_key_before_sending_client_identity() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let responder = thread::spawn(move || {
        let (socket, _) = listener.accept().unwrap();
        Link::establish(socket, false, &[7; 32], None, "TaxMate 1234AB")
    });
    let result = Link::establish(
        TcpStream::connect(addr).unwrap(),
        true,
        &[9; 32],
        Some(&"00".repeat(32)),
        "TaxMate 5678CD",
    );
    assert!(result.is_err());
    assert!(responder.join().unwrap().is_err());
}

#[test]
fn reconnect_requires_both_saved_keys_and_no_new_prompt() {
    let pin = links().0.remote;
    let (left, right) = channel(Some(&pin));
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    a.lock().unwrap().identity = Some(super::Identity::paired(&left.remote));
    b.lock().unwrap().identity = Some(super::Identity::paired(&right.remote));
    let first = start_approval(&a, left, Some(pin.clone()));
    let second = start_approval(&b, right, None);
    first.join().unwrap().unwrap();
    second.join().unwrap().unwrap();
    let sb = b.lock().unwrap().status();
    assert_eq!(sb.peer.as_deref(), Some("Saved peer"));
    assert!(sb.code.is_none());
    assert_ne!(sb.phase, Phase::Confirm);

    let (left, right) = channel(Some(&pin));
    let new_b = DeviceSync::default();
    a.lock().unwrap().cancel();
    a.lock().unwrap().identity = Some(super::Identity::paired(&left.remote));
    let first = start_approval(&a, left, Some(pin));
    let second = start_approval(&new_b, right, None);
    assert!(first.join().unwrap().is_err());
    assert!(second.join().unwrap().is_err());
}

#[test]
fn restore_invalidates_trust_and_prevents_saving_a_stale_request() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let mut identity = super::Identity::load(root).unwrap();
    identity.verify_epoch().unwrap();
    crate::app_data::open_database(root).unwrap()
        .execute_batch("CREATE TABLE restore_state(id INTEGER PRIMARY KEY,epoch TEXT); INSERT INTO restore_state VALUES(1,'restored');").unwrap();
    assert!(identity.verify_epoch().is_err());
    assert!(identity.update("id", Some("peer")).is_err());
    assert!(super::Identity::load(root).unwrap().peers().is_empty());
}

#[test]
fn expired_advertisement_stops_listening() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let state = State {
        pairing: Some(sender),
        visible: Some(super::Advertisement {
            pin: None,
            #[cfg(all(debug_assertions, desktop))]
            emulator: None,
            listener,
            label: "peer".into(),
            deadline: Instant::now(),
        }),
        ..Default::default()
    };
    let service = super::DeviceSync(std::sync::Arc::new(std::sync::Mutex::new(state)));
    service.lock().unwrap().expire();
    receiver.try_recv().unwrap();
    assert!(service.lock().unwrap().status().label.is_none());
    assert!(receiver.try_recv().is_err());
    assert!(TcpStream::connect(addr).is_err());
}

#[test]
fn invalid_public_keys_are_rejected_before_replying() {
    use std::io::{Read, Write};
    for value in [0, 1] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (socket, _) = listener.accept().unwrap();
        let responder =
            thread::spawn(move || Link::establish(socket, false, &[7; 32], None, "TaxMate 1234AB"));
        let mut frame = [0u8; 35];
        frame[1] = 33;
        frame[2] = value;
        client.write_all(&frame).unwrap();
        client
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        assert_eq!(client.read(&mut [0; 1]).unwrap(), 0);
        assert!(responder.join().unwrap().is_err());
    }
}

#[test]
fn pinned_qr_request_only_needs_the_receivers_approval() {
    let (left, right) = links();
    let pin = left.remote.clone();
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    let first = start_approval(&a, left, Some(pin));
    let second = start_approval(&b, right, None);
    let sa = wait_for(&a, Phase::Waiting);
    let sb = wait_for(&b, Phase::Confirm);
    assert!(sa.requesting && !sb.requesting);
    assert_eq!(sa.code, sb.code);
    assert!(sa.code.is_some());
    assert!(a
        .lock()
        .unwrap()
        .confirm(sa.session.as_ref().unwrap())
        .is_err());
    assert!(!first.is_finished());
    approve(&b, sb.session.as_ref().unwrap());
    first.join().unwrap().unwrap();
    second.join().unwrap().unwrap();
}

#[test]
fn recovery_listener_rejects_new_pairing_and_unexpected_keys() {
    let pin = links().0.remote;
    for client_pin in [None, Some(pin.as_str())] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let responder = thread::spawn(move || {
            let socket = listener.accept().unwrap().0;
            Link::establish(
                socket,
                false,
                &[7; 32],
                Some(&"aa".repeat(32)),
                "TaxMate 1234AB",
            )
        });
        let result = Link::establish(
            TcpStream::connect(addr).unwrap(),
            true,
            &[9; 32],
            client_pin,
            "TaxMate 5678CD",
        );
        assert!(result.is_err());
        assert!(responder.join().unwrap().is_err());
    }
}

fn wait_synced(service: &DeviceSync) {
    let start = Instant::now();
    loop {
        let state = service.lock().unwrap();
        if state
            .active
            .as_ref()
            .is_some_and(|s| s.phase == Phase::Connected && s.progress.ready)
        {
            return;
        }
        assert!(
            start.elapsed() < Duration::from_secs(8),
            "failed to sync in phase {:?}, {:?}",
            state.status().phase,
            state.error
        );
        drop(state);
        thread::sleep(Duration::from_millis(20));
    }
}

fn sample_profile() -> serde_json::Value {
    serde_json::json!({"id":"12345678900000","tin1":"123","tin2":"456","tin3":"789","branchCode":"00000","rdoCode":"040","taxpayerName":"Sample","address":"","address2":"","zipCode":"","contactNumber":"","category":"P","email":"","taxpayerClassification":"","psicCode":"","taxpayerSize":"","lineOfBusiness":""})
}

fn trusted_pair() -> (
    DeviceSync,
    DeviceSync,
    tempfile::TempDir,
    tempfile::TempDir,
    std::net::SocketAddr,
) {
    use super::{discovery::Peer, Endpoint, Identity};
    let a_root = tempfile::tempdir().unwrap();
    let b_root = tempfile::tempdir().unwrap();
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    let mut ai = Identity::load(a_root.path()).unwrap();
    let mut bi = Identity::load(b_root.path()).unwrap();
    let key = |id: &Identity| {
        hex::encode(curve25519_dalek::MontgomeryPoint::mul_base_clamped(*id.secret()).to_bytes())
    };
    let pin = key(&bi);
    ai.trust_in_memory(&pin);
    bi.trust_in_memory(&key(&ai));
    a.lock().unwrap().identity = Some(ai);
    b.lock().unwrap().identity = Some(bi);
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let label = "TaxMate AAAAAA".to_string();
    let peer = Peer {
        id: "test".into(),
        label: label.clone(),
        addr,
    };
    a.start(
        &mut a.lock().unwrap(),
        Endpoint::Outgoing(peer, "TaxMate BBBBBB".into(), Some(pin)),
    )
    .unwrap();
    let socket = listener.accept().unwrap().0;
    drop(listener);
    b.start(
        &mut b.lock().unwrap(),
        Endpoint::Incoming(socket, label, None),
    )
    .unwrap();
    wait_synced(&a);
    wait_synced(&b);
    (a, b, a_root, b_root, addr)
}

#[test]
fn idle_connection_skips_inventories_and_wakes_from_either_side() {
    let (a, b, a_root, b_root, _) = trusted_pair();
    let left = crate::app_data::open_database(a_root.path()).unwrap();
    let right = crate::app_data::open_database(b_root.path()).unwrap();
    let rounds = |service: &DeviceSync| {
        service
            .lock()
            .unwrap()
            .active
            .as_ref()
            .unwrap()
            .progress
            .rounds
    };
    // A no-op save can mark the store dirty without producing a revision.
    super::sync::capture_if_enabled(&left).unwrap();
    thread::sleep(Duration::from_millis(1200));
    assert_eq!((rounds(&a), rounds(&b)), (1, 1));

    let key = "profile:12345678900000";
    let mut profile = sample_profile();
    let save = |root: &std::path::Path, value: &serde_json::Value| {
        let profile = serde_json::from_value(value.clone()).unwrap();
        crate::profile_store::save_taxpayer_profile_to_root(root, profile).unwrap();
    };
    let delivered = |db: &rusqlite::Connection, expected: &serde_json::Value| {
        let start = Instant::now();
        while super::records::snapshot(db).unwrap().get(key) != Some(expected) {
            assert!(
                start.elapsed() < Duration::from_secs(3),
                "missed an idle wake"
            );
            thread::sleep(Duration::from_millis(10));
        }
    };
    // The responder must be able to initiate a transfer without a client poll.
    save(b_root.path(), &profile);
    delivered(&left, &profile);
    profile["taxpayerName"] = "Changed during delivery".into();
    save(a_root.path(), &profile);
    delivered(&right, &profile);
    let start = Instant::now();
    for service in [&a, &b] {
        while !service
            .lock()
            .unwrap()
            .active
            .as_ref()
            .is_some_and(|s| s.progress.ready && s.progress.sent == 1 && s.progress.received == 1)
        {
            assert!(
                start.elapsed() < Duration::from_secs(3),
                "sync did not settle"
            );
            thread::sleep(Duration::from_millis(10));
        }
    }
    let settled = (rounds(&a), rounds(&b));
    thread::sleep(Duration::from_millis(1200));
    assert_eq!((rounds(&a), rounds(&b)), settled);
    let token = b.lock().unwrap().status().session.unwrap();
    b.action(b_root.path(), "disconnect", &token, "").unwrap();
    wait_for(&a, Phase::Idle);
}

#[test]
fn trusted_peers_resume_after_repeated_socket_loss_and_honor_disconnect() {
    let (a, b, a_root, b_root, addr) = trusted_pair();
    // Delay a receiving transaction beyond both the original SQLite and TCP
    // timeouts. The same connection must finish delivery and acknowledge it.
    let source = crate::app_data::open_database(a_root.path()).unwrap();
    let dest = crate::app_data::open_database(b_root.path()).unwrap();
    let client_addr = || {
        a.lock()
            .unwrap()
            .active
            .as_ref()
            .unwrap()
            .socket
            .as_ref()
            .unwrap()
            .local_addr()
            .unwrap()
    };
    let before = client_addr();
    dest.execute_batch("BEGIN IMMEDIATE").unwrap();
    let profile = sample_profile();
    super::records::apply(&source, "profile:12345678900000", Some(&profile)).unwrap();
    super::sync::capture_if_enabled(&source).unwrap();
    thread::sleep(Duration::from_millis(6400));
    dest.execute_batch("COMMIT").unwrap();
    let start = Instant::now();
    while !a
        .lock()
        .unwrap()
        .active
        .as_ref()
        .is_some_and(|s| s.progress.sent == 1)
    {
        assert!(start.elapsed() < Duration::from_secs(4));
        thread::sleep(Duration::from_millis(25));
    }
    assert_eq!(client_addr(), before);
    assert_eq!(
        super::records::snapshot(&dest).unwrap()["profile:12345678900000"],
        profile
    );
    for service in [&a, &b] {
        service
            .lock()
            .unwrap()
            .active
            .as_ref()
            .unwrap()
            .socket
            .as_ref()
            .unwrap()
            .shutdown(std::net::Shutdown::Both)
            .unwrap();
        let status = wait_for(&a, Phase::Reconnecting);
        assert!(status.code.is_none());
        assert_eq!(status.peer.as_deref(), Some("Saved peer"));
        a.action(a_root.path(), "close", "", "").unwrap();
        wait_synced(&a);
        wait_synced(&b);
        assert_eq!(a.lock().unwrap().status().trusted.len(), 1);
    }
    // A process waking from sleep can observe expiry before the monitor.
    {
        let mut state = b.lock().unwrap();
        state.active.as_mut().unwrap().deadline = Instant::now();
        state.expire();
        assert_eq!(state.status().phase, Phase::Reconnecting);
    }
    wait_for(&a, Phase::Reconnecting);
    wait_synced(&a);
    wait_synced(&b);
    let token = a.lock().unwrap().status().session.unwrap();
    a.action(a_root.path(), "disconnect", &token, "").unwrap();
    wait_for(&b, Phase::Idle);
    assert_eq!(a.lock().unwrap().status().phase, Phase::Idle);
    assert!(TcpStream::connect(addr).is_err());
}

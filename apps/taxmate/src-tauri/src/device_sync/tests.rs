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
fn a_single_approval_never_pairs() {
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
            "stalled at {:?}",
            status.phase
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
fn pairing_waits_for_both_screens_and_hides_the_code_after_confirmation() {
    let (left, right) = links();
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    let first = start_approval(&a, left, None);
    let second = start_approval(&b, right, None);
    let sa = wait_for(&a, Phase::Confirm);
    let sb = wait_for(&b, Phase::Confirm);
    assert!(sa.code.is_some());
    assert_eq!(sa.code, sb.code);
    approve(&a, sa.session.as_ref().unwrap());
    assert!(wait_for(&a, Phase::Waiting).code.is_none());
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
    wait_for(&b, Phase::Confirm);
    b.lock().unwrap().cancel();
    approve(&a, sa.session.as_ref().unwrap());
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
fn reconnect_requires_trust_and_consent_on_both_sides() {
    let pin = links().0.remote;
    let (left, right) = channel(Some(&pin));
    let (a, b) = (DeviceSync::default(), DeviceSync::default());
    a.lock().unwrap().identity = Some(super::Identity::paired(&left.remote));
    b.lock().unwrap().identity = Some(super::Identity::paired(&right.remote));
    let first = start_approval(&a, left, Some(pin.clone()));
    let second = start_approval(&b, right, None);
    let sa = wait_for(&a, Phase::Confirm);
    let sb = wait_for(&b, Phase::Confirm);
    assert!(sa.code.is_none() && sb.code.is_none());
    assert_eq!(sb.peer.as_deref(), Some("Saved peer"));
    approve(&b, sb.session.as_ref().unwrap());
    thread::sleep(Duration::from_millis(250));
    assert!(!first.is_finished() && !second.is_finished());
    approve(&a, sa.session.as_ref().unwrap());
    first.join().unwrap().unwrap();
    second.join().unwrap().unwrap();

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
    let mut s = State {
        visible: Some(super::Advertisement {
            #[cfg(all(debug_assertions, desktop))]
            emulator: None,
            listener,
            label: "peer".into(),
            deadline: Instant::now(),
        }),
        ..Default::default()
    };
    s.expire();
    assert!(s.status().label.is_none());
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

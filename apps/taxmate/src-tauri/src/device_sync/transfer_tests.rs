use super::*;
use crate::device_sync::{records, tests::links, Identity};
use tempfile::{tempdir, TempDir};

struct Device {
    root: TempDir,
    service: DeviceSync,
    token: String,
}
impl Device {
    fn new() -> Self {
        let root = tempdir().unwrap();
        let service = DeviceSync::default();
        let token = {
            let mut state = service.lock().unwrap();
            state.identity = Some(Identity::load(root.path()).unwrap());
            let token = state.begin().unwrap();
            let session = state.session(&token).unwrap();
            session.phase = Phase::Connected;
            // A mock radio lifetime with an actual encrypted TCP loopback stream.
            session.bluetooth = Some(Default::default());
            token
        };
        Self {
            root,
            service,
            token,
        }
    }
    fn db(&self) -> Connection {
        app_data::open_database(self.root.path()).unwrap()
    }
    fn save(&self, key: &str, v: Option<&Value>) {
        let mut db = self.db();
        let tx = db.transaction().unwrap();
        records::apply(&tx, key, v).unwrap();
        sync::capture_if_enabled(&tx).unwrap();
        tx.commit().unwrap()
    }
    fn read(&self, key: &str) -> Value {
        records::snapshot(&self.db())
            .unwrap()
            .remove(key)
            .unwrap_or(Value::Null)
    }
    fn seed(&self) {
        let p = json!({"id":"12345678900000","tin1":"123","tin2":"456","tin3":"789","branchCode":"00000","rdoCode":"040","taxpayerName":"Sample","address":"","address2":"","zipCode":"","contactNumber":"","category":"P","email":"","taxpayerClassification":"","psicCode":"","taxpayerSize":"","lineOfBusiness":""});
        self.save("profile:12345678900000", Some(&p));
        self.save("draft:one", Some(&draft("one", "0", "0")));
    }
    fn init(&self) {
        sync::init(&self.db()).unwrap();
    }
    fn review(&self) -> String {
        self.db()
            .query_row("SELECT id FROM sync_inbox LIMIT 1", [], |r| r.get(0))
            .unwrap()
    }
    fn resolve(&self, action: &str) {
        let id = self.review();
        sync::decide(
            &self.db(),
            "resolve",
            &id,
            &json!({"$action":action}),
            &Value::Null,
        )
        .unwrap();
    }
    fn empty(&self) -> bool {
        self.db()
            .query_row("SELECT NOT EXISTS(SELECT 1 FROM sync_inbox)", [], |r| {
                r.get(0)
            })
            .unwrap()
    }
    fn project(&self) {
        let db = self.db();
        let (id, raw): (String, String) = db
            .query_row("SELECT id,body FROM sync_jobs", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        let job: Node = serde_json::from_str(&raw).unwrap();
        let values = &job.projected_value()["values"];
        sync::decide(&db, "project", &id, &Value::Null, values).unwrap();
    }
}
fn draft(id: &str, surcharge: &str, interest: &str) -> Value {
    json!({"id":id,"taxpayerId":"12345678900000","formCode":"1601EQ","status":"Draft","finalFlag":"0","returnPeriod":"2025Q1","values":{"frm1601EQ:txtSurcharge":surcharge,"frm1601EQ:txtInterest":interest}})
}
fn exchange(a: &Device, b: &Device) -> usize {
    let (mut x, mut y) = links();
    thread::scope(|scope| {
        let go = |d: &Device, link: &mut Link| {
            let mut c = Channel {
                service: &d.service,
                token: &d.token,
                link,
            };
            let mut p = Progress::default();
            for _ in 0..4 {
                c.round(&mut p).unwrap();
            }
            p.sent
        };
        let first = scope.spawn(move || go(a, &mut x));
        go(b, &mut y) + first.join().unwrap()
    })
}
#[test]
fn two_stores_exchange_only_missing_changes_and_project_concurrent_edits() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    assert_eq!(exchange(&a, &b), 2);
    assert_eq!(b.read("draft:one"), a.read("draft:one"));
    assert_eq!(exchange(&b, &a), 0);
    let mut large = draft("one", "10", "0");
    large["values"]["notes"] = json!("x".repeat(90_000));
    b.save("draft:one", Some(&large));
    assert_eq!(exchange(&a, &b), 1);
    assert_eq!(a.read("draft:one"), large);
    a.save("draft:one", Some(&draft("one", "100", "0")));
    b.save("draft:one", Some(&draft("one", "10", "50")));
    exchange(&a, &b);
    a.project();
    exchange(&b, &a);
    assert_eq!(b.read("draft:one"), draft("one", "100", "50"));
    assert!(a.empty() && b.empty());
    assert_eq!(exchange(&a, &b), 0);
}
#[test]
fn delete_versus_edit_and_opposing_decisions_survive_reopen() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    exchange(&a, &b);
    a.save("draft:one", None);
    b.save("draft:one", Some(&draft("one", "0", "10")));
    exchange(&b, &a);
    assert_eq!(a.review(), b.review());
    a.resolve("delete");
    b.resolve("keep");
    a.init();
    b.init();
    exchange(&a, &b);
    assert_eq!(a.review(), b.review());
    b.resolve("keep");
    exchange(&a, &b);
    assert_eq!(a.read("draft:one"), draft("one", "0", "10"));
    assert!(a.empty() && b.empty());
    assert_eq!(exchange(&b, &a), 0);
}
#[test]
fn first_sync_merge_or_keep_both_does_not_repeat() {
    for action in ["merge", "both"] {
        let (a, b) = (Device::new(), Device::new());
        a.seed();
        b.seed();
        b.save("draft:one", None);
        b.save("draft:two", Some(&draft("two", "0", "0")));
        a.init();
        b.init();
        exchange(&a, &b);
        assert_eq!(a.review(), b.review());
        a.resolve(action);
        if action == "merge" {
            a.project();
        }
        exchange(&a, &b);
        a.init();
        b.init();
        assert_eq!(a.read("draft:two").is_null(), action == "merge");
        assert_eq!(a.read("draft:two"), b.read("draft:two"));
        assert!(a.empty() && b.empty());
        assert_eq!(exchange(&a, &b), 0);
    }
}

#[test]
fn stale_review_does_not_overwrite_a_later_edit() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    exchange(&a, &b);
    a.save("draft:one", Some(&draft("one", "10", "0")));
    b.save("draft:one", Some(&draft("one", "20", "0")));
    exchange(&b, &a);
    let old = a.review();
    a.save("draft:one", Some(&draft("one", "30", "0")));
    assert!(sync::decide(
        &a.db(),
        "resolve",
        &old,
        &json!({"$action":"merge","frm1601EQ:txtSurcharge":"left"}),
        &Value::Null
    )
    .is_err());
    exchange(&a, &b);
    assert_ne!(a.review(), old);
    assert_eq!(a.review(), b.review());
}

#[test]
fn restored_backup_cannot_silently_resurrect_a_deleted_shared_return() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    exchange(&a, &b);
    let backup = tempdir().unwrap();
    let path = backup.path().join("test.tmb");
    crate::app_data_backup::export(a.root.path(), &path, "synthetic fixture passphrase").unwrap();
    a.save("draft:one", None);
    crate::app_data_backup::restore(a.root.path(), &path, "synthetic fixture passphrase").unwrap();
    assert!(!a.empty());
    assert!(a
        .service
        .lock()
        .unwrap()
        .identity
        .as_ref()
        .unwrap()
        .verify_epoch()
        .is_err());
    a.resolve("delete");
    assert!(a.read("draft:one").is_null());
    assert_eq!(
        a.db()
            .query_row("SELECT count(*) FROM sync_delivery", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
}

#[test]
fn a_remote_filing_event_never_dispatches_and_a_failed_attempt_releases_its_hold() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    exchange(&a, &b);
    a.db().execute_batch("INSERT INTO filing_attempts VALUES('try1','reserved','123456789:00000:1601EQ:2025Q1','form',0);
      INSERT INTO filing_attempt_inputs VALUES('try1','123456789:00000:1601EQ:2025Q1',X'00','{\"workingCopyId\":\"one\",\"xml\":\"LOCAL SECRET\"}');").unwrap();
    exchange(&a, &b);
    assert!(!b.empty());
    assert_eq!(
        b.db()
            .query_row("SELECT count(*) FROM filing_attempts", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        b.db()
            .query_row(
                "SELECT count(*) FROM sync_log WHERE instr(body,'LOCAL SECRET')>0",
                [],
                |r| r.get::<_, u32>(0)
            )
            .unwrap(),
        0
    );
    a.db().execute("INSERT INTO filing_attempts VALUES('try1','failed_before_send','123456789:00000:1601EQ:2025Q1','form',0)",[]).unwrap();
    exchange(&a, &b);
    assert!(b.empty());
}

#[test]
fn merged_source_does_not_reappear_after_deleting_the_survivor() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    b.seed();
    b.save("draft:one", None);
    b.save("draft:two", Some(&draft("two", "0", "0")));
    a.init();
    b.init();
    exchange(&a, &b);
    a.resolve("merge");
    a.project();
    exchange(&a, &b);
    a.save("draft:one", None);
    exchange(&b, &a);
    for d in [&a, &b] {
        assert!(d.read("draft:one").is_null());
        assert!(d.read("draft:two").is_null());
    }
}

#[test]
fn live_channel_observes_a_commit_after_baseline_without_reconnecting() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    let (mut x, mut y) = links();
    let mut first = Channel {
        service: &a.service,
        token: &a.token,
        link: &mut x,
    };
    let mut second = Channel {
        service: &b.service,
        token: &b.token,
        link: &mut y,
    };
    let (mut pa, mut pb) = (Progress::default(), Progress::default());
    let mut step = || {
        thread::scope(|s| {
            let handle = s.spawn(|| first.round(&mut pa));
            second.round(&mut pb).unwrap();
            handle.join().unwrap().unwrap();
        })
    };
    step();
    step();
    step();
    let mut body = draft("one", "77", "0");
    let db = b.db();
    let previous =
        crate::working_returns::load_snapshot(&db).unwrap().unwrap()["returns"][0].clone();
    body["updatedAt"] = json!(previous["updatedAt"].as_u64().unwrap() + 1);
    crate::working_returns::save_one_to_root(b.root.path(), body, Some(previous)).unwrap();
    step();
    assert_eq!(a.read("draft:one"), draft("one", "77", "0"));
    save_checklist(&a, "12345678900000", &checklist("15", ""));
    step();
    assert_eq!(b.read("checklist:12345678900000"), checklist("15", ""));
}

#[test]
fn edit_without_seeing_merge_keeps_both_sources_for_review() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    b.seed();
    b.save("draft:one", None);
    b.save("draft:two", Some(&draft("two", "0", "4")));
    a.init();
    b.init();
    exchange(&a, &b);
    sync::decide(
        &a.db(),
        "resolve",
        &a.review(),
        &json!({"$action":"merge","frm1601EQ:txtInterest":"right"}),
        &Value::Null,
    )
    .unwrap();
    a.project();
    b.save("draft:one", Some(&draft("one", "5", "0")));
    exchange(&a, &b);
    for d in [&a, &b] {
        assert_eq!(d.read("draft:one"), draft("one", "5", "0"));
        assert_eq!(d.read("draft:two"), draft("two", "0", "4"));
        assert!(!d.empty());
    }
}

#[test]
fn reviewed_not_filed_releases_only_the_matching_unknown_attempt() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    let add = |id: &str, state: &str| {
        a.db().execute("INSERT INTO filing_attempts VALUES(?1,?2,'123456789:00000:1601EQ:2025Q1','form',0)",[id,state]).unwrap();
    };
    add("first", "reserved");
    add("first", "uncertain");
    add("second", "reserved");
    exchange(&a, &b);
    assert!(!b.empty());
    add("first", "review_not_filed");
    exchange(&a, &b);
    assert!(!b.empty());
    add("second", "review_not_filed");
    exchange(&a, &b);
    assert!(b.empty());
}

#[test]
fn merged_alias_does_not_block_filing_the_current_survivor() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    b.seed();
    b.save("draft:one", None);
    b.save("draft:two", Some(&draft("two", "0", "0")));
    a.init();
    b.init();
    exchange(&a, &b);
    a.resolve("merge");
    a.project();
    exchange(&a, &b);
    let db = a.db();
    let previous =
        crate::working_returns::load_snapshot(&db).unwrap().unwrap()["returns"][0].clone();
    let mut request=serde_json::from_value::<crate::submission::SubmissionRequest>(json!({"workingCopyId":"one","workingCopyUpdatedAt":previous["updatedAt"],"xml":"","returnFilename":"12345678900000-1601EQ-2025Q1.xml","formCode":"1601EQ","tin":"123456789","email":"","mode":"dry_run","fetchDispatcher":false})).unwrap();
    let guard = |r: &crate::submission::SubmissionRequest| {
        crate::device_sync::filing::guard(&db, r, "123456789:00000:1601EQ:2025Q1", false)
    };
    guard(&request).unwrap();
    request.working_copy_id = Some("two".into());
    assert!(guard(&request).is_err());
}

#[test]
fn restore_invalidates_even_an_already_prepared_frame() {
    let a = Device::new();
    let (mut link, other) = links();
    let mut channel = Channel {
        service: &a.service,
        token: &a.token,
        link: &mut link,
    };
    channel.local(sync::init).unwrap();
    a.db().execute_batch("CREATE TABLE restore_state(id INTEGER PRIMARY KEY,epoch TEXT); INSERT INTO restore_state VALUES(1,'restored');").unwrap();
    drop(other);
    let expected = a
        .service
        .lock()
        .unwrap()
        .identity
        .as_ref()
        .unwrap()
        .verify_epoch()
        .unwrap_err();
    assert_eq!(
        channel.frame(b"prepared before restore").unwrap_err(),
        expected
    );
}

fn checklist(day: &str, submitted: &str) -> Value {
    json!({"version":1,"years":{"2026":[{"code":"1601EQ","months":{
        "12":{"deadline":format!("2026-12-{day}"),"submitted":submitted}
    }}]}})
}

fn save_checklist(device: &Device, id: &str, data: &Value) -> String {
    use crate::{alphalist::store, profile_store};
    let revision = store::transact(device.root.path(), |tx| {
        store::load_versioned(tx, &profile_store::checklist_key(id))
    })
    .unwrap();
    let baseline = json!(revision);
    profile_store::save_checklist(
        device.root.path(),
        id,
        data,
        baseline["revision"].as_str().unwrap(),
    )
    .unwrap()
}

#[test]
fn filing_checklist_backfills_and_syncs_live_edits_and_deletion() {
    use crate::profile_store;
    let (a, b) = (Device::new(), Device::new());
    let id = "12345678900000";
    let key = "checklist:12345678900000";
    a.seed();
    let original = save_checklist(&a, id, &checklist("15", ""));
    a.init();
    b.init();
    exchange(&a, &b);
    assert_eq!(b.read(key), checklist("15", ""));
    save_checklist(&b, id, &checklist("16", "2026-12-12"));
    assert_eq!(exchange(&b, &a), 1);
    assert_eq!(a.read(key), checklist("16", "2026-12-12"));
    assert!(
        profile_store::save_checklist(a.root.path(), id, &checklist("17", ""), &original).is_err()
    );
    assert_eq!(exchange(&a, &b), 0);
    profile_store::delete_taxpayer_profile_from_root(a.root.path(), id).unwrap();
    exchange(&a, &b);
    assert_eq!(b.read(key), Value::Null);
    b.init();
    a.seed();
    exchange(&a, &b);
    assert_eq!(b.read(key), Value::Null);
    assert!(a.empty() && b.empty());
}

#[test]
fn filing_checklist_conflicts_require_a_copy_choice() {
    let (a, b) = (Device::new(), Device::new());
    let id = "12345678900000";
    let key = "checklist:12345678900000";
    a.seed();
    a.init();
    b.init();
    exchange(&a, &b);
    save_checklist(&a, id, &checklist("15", ""));
    save_checklist(&b, id, &checklist("16", ""));
    exchange(&a, &b);
    assert_eq!(a.review(), b.review());
    assert_eq!(a.read(key), checklist("15", ""));
    assert_eq!(b.read(key), checklist("16", ""));
    a.resolve("left");
    exchange(&a, &b);
    assert_eq!(a.read(key), b.read(key));
    assert!(a.empty() && b.empty());
}

#[test]
fn checklist_waits_for_its_profile_and_protects_unreadable_local_data() {
    let device = Device::new();
    device.init();
    let db = device.db();
    let key = "checklist:12345678900000";
    let dates = checklist("15", "");
    let first = Node::edit(key, vec![], dates.clone());
    sync::receive(&db, vec![first.clone()], "Peer").unwrap();
    assert!(!device.empty());
    assert_eq!(device.read(key), Value::Null);
    device.seed();
    sync::flush(&db).unwrap();
    assert!(device.empty());
    assert_eq!(device.read(key), dates);

    db.execute("UPDATE suite_snapshot SET document='broken' WHERE source='filing-checklist/12345678900000'", []).unwrap();
    let previous = sync::watermark(&db).unwrap();
    sync::capture_if_enabled(&db).unwrap();
    assert_eq!(sync::watermark(&db).unwrap(), previous);
    let next = Node::edit(key, vec![first.id()], checklist("16", ""));
    sync::receive(&db, vec![next], "Peer").unwrap();
    assert!(!device.empty());
    let stored: String = db
        .query_row(
            "SELECT document FROM suite_snapshot WHERE source='filing-checklist/12345678900000'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(stored, "broken");
}

#[test]
fn checklist_rejects_unsupported_fields_duplicate_codes_and_invalid_dates() {
    let key = "checklist:12345678900000";
    let valid = checklist("15", "2027-01-03");
    assert!(records::validate(key, &valid).is_ok());
    for (pointer, value) in [
        ("/version", json!(2)),
        ("/years/2026/0/code", json!("")),
        ("/years/2026/0/months/12/deadline", json!("2026-11-15")),
        ("/years/2026/0/months/12/submitted", json!("2026-02-29")),
        (
            "/years/2026/0/months/12",
            json!({"deadline":"","submitted":"","extra":""}),
        ),
    ] {
        let mut invalid = valid.clone();
        *invalid.pointer_mut(pointer).unwrap() = value;
        assert!(records::validate(key, &invalid).is_err());
    }
    let mut duplicate = valid;
    duplicate["years"]["2026"]
        .as_array_mut()
        .unwrap()
        .push(json!({"code":"1601eq","months":{}}));
    assert!(records::validate(key, &duplicate).is_err());
}

#[test]
fn older_manifest_without_wake_capability_keeps_rounds_compatible() {
    let a = Device::new();
    a.init();
    let (mut link, mut legacy) = links();
    let worker = thread::spawn(move || {
        let frame = legacy
            .exchange(br#"{"v":2,"ids":[],"more":false}"#)
            .unwrap();
        let manifest: Value = serde_json::from_slice(&frame).unwrap();
        assert_eq!(manifest["wake"], true);
        assert_eq!(manifest["v"], 2);
    });
    let mut channel = Channel {
        service: &a.service,
        token: &a.token,
        link: &mut link,
    };
    let mut progress = Progress {
        ready: true,
        ..Default::default()
    };
    assert!(channel.round(&mut progress).unwrap());
    assert!(!progress.event_driven);
    worker.join().unwrap();
}

#[test]
fn encrypted_idle_frames_handle_heartbeats_and_simultaneous_saves() {
    let (mut a, mut b) = links();
    let worker = thread::spawn(move || {
        assert!(!a.idle(false, true).unwrap());
        assert!(a.idle(true, true).unwrap());
        assert!(a.idle(false, false).unwrap());
        a.ready().unwrap();
    });
    assert!(!b.idle(false, true).unwrap());
    assert!(b.idle(true, true).unwrap());
    assert!(b.idle(true, true).unwrap());
    b.ready().unwrap();
    worker.join().unwrap();
}

#[test]
fn idle_goodbye_ends_the_session_without_a_reply() {
    let (mut sender, mut receiver) = links();
    sender.goodbye();
    drop(sender);
    assert_eq!(
        receiver.idle(false, false).unwrap_err(),
        crate::device_sync::protocol::ENDED
    );
}

#[test]
fn three_conflicting_edits_survive_relay_and_converge_after_two_reviews() {
    let (a, b, hub) = (Device::new(), Device::new(), Device::new());
    let key = "profile:12345678900000";
    a.seed();
    a.init();
    b.init();
    hub.init();
    exchange(&a, &hub);
    exchange(&hub, &b);
    for (device, name) in [(&a, "Leaf A"), (&b, "Leaf B"), (&hub, "Hub")] {
        let mut profile = device.read(key);
        profile["taxpayerName"] = json!(name);
        device.save(key, Some(&profile));
    }
    exchange(&a, &hub);
    exchange(&b, &hub);
    exchange(&a, &hub);
    assert_eq!(sync::load(&hub.db()).unwrap().heads[key].len(), 3);
    assert_eq!(a.review(), hub.review());
    assert_eq!(b.review(), hub.review());
    let first = hub.review();
    hub.service.lock().unwrap().error = Some("A different peer disconnected.".into());
    let result = sync::summary(
        hub.root.path(),
        &hub.service,
        "resolve",
        &first,
        &json!({"$action": "left"}),
        &Value::Null,
    )
    .unwrap();
    assert!(result["error"].is_null());
    assert_eq!(sync::load(&hub.db()).unwrap().heads[key].len(), 2);
    assert_ne!(first, hub.review());
    hub.resolve("right");
    exchange(&a, &hub);
    exchange(&hub, &b);
    assert!(a.empty() && b.empty() && hub.empty());
    assert_eq!(a.read(key), hub.read(key));
    assert_eq!(b.read(key), hub.read(key));
    assert_eq!(exchange(&a, &b), 0);
}

#[test]
fn delivery_receipts_and_filing_checks_include_the_slower_peer() {
    let d = Device::new();
    d.seed();
    let db = d.db();
    db.execute_batch("CREATE TABLE sync_delivery(id INTEGER PRIMARY KEY CHECK(id=1), ack INTEGER, completed INTEGER);
        INSERT INTO sync_delivery VALUES(1,42,123);").unwrap();
    d.init();
    db.execute_batch("INSERT INTO sync_shared VALUES('draft:one')")
        .unwrap();
    let revision = sync::watermark(&db).unwrap();
    let summary = || {
        sync::summary(
            d.root.path(),
            &d.service,
            "filing",
            "one",
            &Value::Null,
            &Value::Null,
        )
        .unwrap()
    };
    let second = {
        let mut s = d.service.lock().unwrap();
        for name in ["a", "b"] {
            s.identity.as_mut().unwrap().trust_in_memory(name);
            db.execute(
                "INSERT INTO sync_delivery VALUES(?1,?2,100)",
                params![
                    sync::delivery_id(name),
                    if name == "a" { revision } else { 0 }
                ],
            )
            .unwrap();
        }
        let a = s.session(&d.token).unwrap();
        a.remote = Some("a".into());
        a.progress.ready = true;
        a.progress.ack = revision;
        let token = s.begin().unwrap();
        let b = s.session(&token).unwrap();
        b.remote = Some("b".into());
        b.phase = Phase::Connected;
        b.progress.ready = true;
        token
    };
    let lagging = summary();
    assert_eq!(lagging["pending"], revision);
    assert_eq!(lagging["synced"], false);
    assert_eq!(lagging["warn"], true);
    d.service
        .lock()
        .unwrap()
        .session(&second)
        .unwrap()
        .progress
        .ack = revision;
    assert_eq!(summary()["warn"], false);
    d.service.lock().unwrap().session(&second).unwrap().phase = Phase::Reconnecting;
    assert_eq!(summary()["warn"], true);
    d.service.lock().unwrap().remove(&second).unwrap().cancel();
    assert_eq!(summary()["warn"], true);
    d.service.lock().unwrap().remove(&d.token).unwrap().cancel();
    assert_eq!(summary()["pending"], revision);
    sync::forget_delivery(d.root.path(), "b").unwrap();
    assert_eq!(summary()["pending"], 0);
    sync::prepare_backup(&db).unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM sync_delivery", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

// Snapshot all three senders before delivering either of the two incoming
// batches. Each device sees the other histories in a different cyclic order.
fn triangle_round(devices: [&Device; 3]) -> usize {
    let pages = devices.map(|device| inventory(&device.db(), 0).unwrap());
    let mut transfers = 0;
    for (i, device) in devices.iter().enumerate() {
        let db = device.db();
        for j in [(i + 1) % 3, (i + 2) % 3] {
            let ids: Vec<_> = pages[j].iter().map(|(_, id, _)| id.clone()).collect();
            let need = missing(&db, &ids).unwrap();
            transfers += need.len();
            let nodes = pages[j]
                .iter()
                .filter(|(_, id, _)| need.contains(id))
                .map(|(_, _, body)| serde_json::from_str(body).unwrap())
                .collect();
            sync::receive(&db, nodes, "Via test").unwrap();
        }
    }
    transfers
}

#[test]
fn equal_histories_in_a_triangle_settle_and_allow_a_later_edit() {
    let (a, b, c) = (Device::new(), Device::new(), Device::new());
    let devices = [&a, &b, &c];
    let key = "profile:12345678900000";
    let agreed = crate::device_sync::tests::sample_profile();
    for (device, branch) in devices.into_iter().zip(["A", "B", "C"]) {
        device.init();
        let mut first = agreed.clone();
        first["taxpayerName"] = json!(branch);
        device.save(key, Some(&first));
        device.save(key, Some(&agreed));
    }
    for _ in 0..4 {
        triangle_round(devices);
    }
    assert_eq!(
        triangle_round(devices),
        0,
        "unchanged histories kept generating revisions"
    );
    let expected = sync::load(&a.db()).unwrap().heads[key].clone();
    assert_eq!(expected.len(), 1);
    for device in devices {
        device.init();
        assert_eq!(sync::load(&device.db()).unwrap().heads[key], expected);
        assert_eq!(device.read(key), agreed);
        assert!(device.empty());
    }
    let mut next = agreed;
    next["taxpayerName"] = json!("After convergence");
    a.save(key, Some(&next));
    assert_eq!(triangle_round(devices), 2);
    assert_eq!(triangle_round(devices), 0);
    for device in devices {
        assert_eq!(device.read(key), next);
        assert!(device.empty());
    }
}

#[test]
fn equivalent_join_preserves_a_pending_manual_merge() {
    let d = Device::new();
    d.save(
        "profile:12345678900000",
        Some(&crate::device_sync::tests::sample_profile()),
    );
    d.init();
    let db = d.db();
    let key = "draft:one";
    // Replay an older journal with a binary join across three matching drafts.
    let append = |node: Node| {
        db.execute(
            "INSERT INTO sync_log(id,key,body,label) VALUES(?1,?2,?3,'Legacy')",
            rusqlite::params![node.id(), key, json!(node).to_string()],
        )
        .unwrap();
        node.id()
    };
    let agreed = draft("one", "4", "0");
    let mut ids = vec![];
    for starting in ["1", "2", "3"] {
        let parent = append(Node::edit(key, vec![], draft("one", starting, "0")));
        ids.push(append(Node::edit(key, vec![parent], agreed.clone())));
    }
    let join = |parents| {
        let mut node = Node::edit(key, parents, agreed.clone());
        node.op = "join".into();
        node
    };
    let first = append(join(ids[..2].to_vec()));
    let old = append(join(vec![first, ids[2].clone()]));
    let other = append(Node::edit(key, vec![], draft("one", "7", "0")));
    let graph = sync::load(&db).unwrap();
    let review = graph.plan().unwrap().reviews.into_values().next().unwrap();
    let side = if old < other { "left" } else { "right" };
    let choices = json!({"$action":"merge","frm1601EQ:txtSurcharge":side});
    let job = graph.choose(&review, &choices).unwrap().remove(0);
    db.execute(
        "INSERT INTO sync_manual VALUES(?1,?2)",
        rusqlite::params![review.id, choices.to_string()],
    )
    .unwrap();
    db.execute(
        "INSERT INTO sync_jobs VALUES(?1,?2)",
        rusqlite::params![review.id, json!(job).to_string()],
    )
    .unwrap();
    assert!(d.empty());
    sync::receive(&db, vec![join(ids)], "Upgraded peer").unwrap();
    assert!(d.empty(), "an equivalent join reopened a saved decision");
    d.project();
    assert_eq!(d.read(key), agreed);
    assert!(d.empty());
}

const FILING: &str = "123456789:00000:1601EQ:2025Q1";

fn add_attempt(device: &Device, id: &str, state: &str) {
    device
        .db()
        .execute(
            "INSERT INTO filing_attempts VALUES(?1,?2,?3,'form',0)",
            [id, state, FILING],
        )
        .unwrap();
}

fn review_filing(device: &Device, id: &str, choices: Value) -> Result<Value, String> {
    sync::summary(
        device.root.path(),
        &device.service,
        "resolve",
        id,
        &choices,
        &Value::Null,
    )
}

fn filing_guard(device: &Device) -> Result<(), String> {
    let request = serde_json::from_value(json!({"xml":"","returnFilename":"12345678900000-1601EQ-2025Q1.xml","formCode":"1601EQ","tin":"123456789","email":"","mode":"dry_run","fetchDispatcher":false})).unwrap();
    crate::device_sync::filing::guard(&device.db(), &request, FILING, false)
}

#[test]
fn sync_filing_review_round_trips_without_dispatching_or_rewriting_history() {
    for outcome in ["filed", "not_filed"] {
        let (a, b) = (Device::new(), Device::new());
        a.seed();
        a.init();
        b.init();
        exchange(&a, &b);
        add_attempt(&a, "first", "reserved");
        add_attempt(&a, "first", "uncertain");
        exchange(&a, &b);
        let id = b.review();
        let detail = sync::summary(
            b.root.path(),
            &b.service,
            "review",
            &id,
            &Value::Null,
            &Value::Null,
        )
        .unwrap();
        let review = &detail["reviews"][0];
        assert_eq!(
            review["attempts"][0]["states"],
            json!(["reserved", "uncertain"])
        );
        assert_eq!(review["attempts"][0]["identity"], FILING);
        assert!(filing_guard(&b).is_err());
        assert!(review_filing(
            &b,
            &id,
            json!({"$action":"filing","0":outcome,"reference":"   "})
        )
        .is_err());
        let choices = json!({"$action":"filing","0":outcome,"reference":"  channel log 42  "});
        review_filing(&b, &id, choices.clone()).unwrap();
        assert!(review_filing(&b, &id, choices).is_err());
        assert!(b.empty());
        exchange(&a, &b);
        a.init();
        b.init();
        assert_eq!(exchange(&a, &b), 0);
        for device in [&a, &b] {
            assert!(device.empty());
            assert_eq!(filing_guard(device).is_err(), outcome == "filed");
            let db = device.db();
            assert_eq!(db.query_row("SELECT count(*) FROM sync_log WHERE json_extract(body,'$.value.reference')='channel log 42'",[],|r|r.get::<_,u32>(0)).unwrap(),1);
            assert_eq!(
                db.query_row("SELECT count(*) FROM filing_history", [], |r| r
                    .get::<_, u32>(0))
                    .unwrap(),
                0
            );
        }
        let states: String = a.db().query_row("SELECT group_concat(state,',') FROM (SELECT state FROM filing_attempts WHERE id='first' ORDER BY rowid)",[],|r|r.get(0)).unwrap();
        assert_eq!(states, format!("reserved,uncertain,review_{outcome}"));
        assert_eq!(
            b.db()
                .query_row("SELECT count(*) FROM filing_attempts", [], |r| r
                    .get::<_, u32>(0))
                .unwrap(),
            0
        );
        add_attempt(&a, "second", "reserved");
        exchange(&a, &b);
        assert!(!b.empty());
        assert!(filing_guard(&b).is_err());
    }
}

#[test]
fn sync_filing_review_rejects_stale_or_contradictory_outcomes() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    add_attempt(&a, "first", "reserved");
    exchange(&a, &b);
    let old = b.review();
    let negative = json!({"$action":"filing","0":"not_filed","reference":"check"});
    assert!(review_filing(&b, &old, negative.clone()).is_err());
    add_attempt(&a, "first", "uncertain");
    exchange(&a, &b);
    assert!(review_filing(&b, &old, negative.clone()).is_err());
    review_filing(&b, &b.review(), negative.clone()).unwrap();
    add_attempt(&a, "first", "uploaded");
    exchange(&a, &b);
    assert!(filing_guard(&b).is_err());
    assert!(review_filing(&b, &b.review(), negative).is_err());
    review_filing(
        &b,
        &b.review(),
        json!({"$action":"filing","0":"filed","reference":"receipt"}),
    )
    .unwrap();
    exchange(&a, &b);
    assert!(a.empty() && b.empty());
    assert!(filing_guard(&a).is_err());
}

#[test]
fn sync_filing_review_preserves_concurrent_decisions_and_requires_confirmation() {
    let (a, b) = (Device::new(), Device::new());
    a.seed();
    a.init();
    b.init();
    let attempt = crate::return_history::unique_id();
    add_attempt(&a, &attempt, "reserved");
    add_attempt(&a, &attempt, "uncertain");
    exchange(&a, &b);
    let initial = b.review();
    let detail = sync::summary(
        b.root.path(),
        &b.service,
        "review",
        &initial,
        &Value::Null,
        &Value::Null,
    )
    .unwrap();
    assert!(detail["reviews"][0]["attempts"][0]["recordedAt"].is_u64());
    let filed = json!({"$action":"filing","0":"filed","reference":"receipt"});
    let negative = json!({"$action":"filing","0":"not_filed","reference":"channel log"});
    review_filing(&a, &a.review(), filed.clone()).unwrap();
    review_filing(&b, &initial, negative.clone()).unwrap();
    exchange(&a, &b);
    assert!(filing_guard(&a).is_err() && filing_guard(&b).is_err());
    let conflict = b.review();
    let detail = sync::summary(
        b.root.path(),
        &b.service,
        "review",
        &conflict,
        &Value::Null,
        &Value::Null,
    )
    .unwrap();
    assert_eq!(
        detail["reviews"][0]["attempts"][0]["decisions"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert!(review_filing(&b, &conflict, negative).is_err());
    review_filing(&b, &conflict, filed).unwrap();
    exchange(&a, &b);
    assert!(a.empty() && b.empty());
    assert!(filing_guard(&a).is_err() && filing_guard(&b).is_err());
}

#[test]
fn sync_filing_review_upgrades_cached_warnings_and_excludes_active_sends() {
    let a = Device::new();
    a.seed();
    a.init();
    add_attempt(&a, "local", "reserved");
    sync::flush(&a.db()).unwrap();
    a.db()
        .execute(
            "UPDATE sync_inbox SET body=json_remove(body,'$.attempts')",
            [],
        )
        .unwrap();
    let summary = sync::summary(
        a.root.path(),
        &a.service,
        "summary",
        "",
        &Value::Null,
        &Value::Null,
    )
    .unwrap();
    assert_eq!(summary["reviews"][0]["attempts"], json!([]));
    let id = a.review();
    let choices = json!({"$action":"filing","0":"not_filed","reference":"log"});
    let sending = app_data::lease(a.root.path(), false).unwrap();
    assert!(review_filing(&a, &id, choices.clone()).is_err());
    assert!(filing_guard(&a).is_err());
    drop(sending);
    review_filing(&a, &id, choices).unwrap();
    assert!(a.empty());
    assert!(filing_guard(&a).is_ok());
}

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

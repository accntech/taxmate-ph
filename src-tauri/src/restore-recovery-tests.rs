use super::*;
use serde_json::json;

const PASSPHRASE: &str = "synthetic recovery drill";

#[test]
fn restore_recovers_an_unreadable_database_and_keeps_original_files() {
    let root = tempfile::tempdir().unwrap();
    let files = tempfile::tempdir().unwrap();
    let backup = files.path().join("test.taxmate");
    let db = app_data::connect(root.path()).unwrap();
    db.execute_batch("CREATE TABLE example AS SELECT 42 AS value")
        .unwrap();
    drop(db);
    export(root.path(), &backup, PASSPHRASE).unwrap();
    let damaged = [0xAA; 4096];
    fs::write(root.path().join(app_data::DATABASE), damaged).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(
            root.path().join(app_data::DATABASE),
            fs::Permissions::from_mode(0o600),
        )
        .unwrap();
    }
    let journal = root.path().join("returns.sqlite3-journal");
    fs::write(&journal, b"original journal").unwrap();
    assert!(restore(root.path(), &backup, "wrong passphrase").is_err());
    assert_eq!(fs::read(&journal).unwrap(), b"original journal");

    let preserved = restore(root.path(), &backup, PASSPHRASE).unwrap().unwrap();
    let saved = Path::new(&preserved);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(saved).unwrap().permissions().mode() & 0o077, 0);
        assert_eq!(
            fs::metadata(root.path().join(app_data::DATABASE))
                .unwrap()
                .permissions()
                .mode()
                & 0o077,
            0
        );
    }
    let db = app_data::connect(root.path()).unwrap();
    assert_eq!(
        db.query_row("SELECT value FROM example", [], |row| row.get::<_, i64>(0))
            .unwrap(),
        42
    );
    assert!(app_data::restore_epoch(&db).unwrap().is_some());
    assert_eq!(fs::read(saved.join(app_data::DATABASE)).unwrap(), damaged);
    assert_eq!(
        fs::read(saved.join("returns.sqlite3-journal")).unwrap(),
        b"original journal"
    );
}

fn event(id: &str, parent: Option<&str>, paid: &str) -> Value {
    let mut event = json!({"id":id, "workingCopyId":"working", "formCode":"1601C",
        "payment":{"taxPaid":paid,"penaltiesPaid":"0.00","paidOn":"2025-11-10"}});
    if let Some(parent) = parent {
        event["supersedesId"] = json!(parent);
    }
    event
}

fn write_external(root: &Path, events: &[Value]) {
    let db = app_data::connect(root).unwrap();
    crate::working_returns::ensure_snapshot_table(&db).unwrap();
    let doc = json!({"version":1,"returns":[],"archivedTaxpayerIds":[],"externalFilings":events});
    db.execute(
        "INSERT OR REPLACE INTO working_return_snapshot VALUES(1,?1)",
        [doc.to_string()],
    )
    .unwrap();
}

fn external(root: &Path) -> Value {
    crate::working_returns::load_from_root(root)
        .unwrap()
        .unwrap()["externalFilings"]
        .clone()
}

#[test]
fn repeated_restores_preserve_external_correction_order() {
    let root = tempfile::tempdir().unwrap();
    let files = tempfile::tempdir().unwrap();
    let backup = files.path().join("original.taxmate");
    let first = event("z", None, "10.00");
    let correction = event("a", Some("z"), "20.00");
    write_external(root.path(), std::slice::from_ref(&first));
    export(root.path(), &backup, PASSPHRASE).unwrap();
    // A prior version's restore can leave the receiving array in reverse order.
    write_external(root.path(), &[correction.clone(), first.clone()]);
    for _ in 0..2 {
        restore(root.path(), &backup, PASSPHRASE).unwrap();
        assert_eq!(external(root.path()), json!([first, correction]));
    }
}

#[test]
fn external_filing_conflicts_leave_the_current_database_untouched() {
    let root = tempfile::tempdir().unwrap();
    let files = tempfile::tempdir().unwrap();
    let backup = files.path().join("corrected.taxmate");
    let first = event("z", None, "10.00");
    let correction = event("a", Some("z"), "20.00");
    write_external(root.path(), &[first.clone(), correction]);
    export(root.path(), &backup, PASSPHRASE).unwrap();
    for conflicting in [
        event("b", Some("z"), "30.00"),
        event("a", Some("z"), "80.00"),
        event("orphan", Some("missing"), "90.00"),
    ] {
        let receiving = vec![first.clone(), conflicting];
        write_external(root.path(), &receiving);
        let err = restore(root.path(), &backup, PASSPHRASE)
            .expect_err("ambiguous filing history must block restore");
        assert!(err.contains("external filing"), "{err}");
        assert_eq!(external(root.path()), json!(receiving));
    }
}

#[test]
fn damaged_database_recovery_defers_unavailable_legacy_files() {
    let root = tempfile::tempdir().unwrap();
    let files = tempfile::tempdir().unwrap();
    let backup = files.path().join("valid.taxmate");
    crate::return_history::migrate_file_history(root.path()).unwrap();
    export(root.path(), &backup, PASSPHRASE).unwrap();
    fs::write(root.path().join(app_data::DATABASE), [0xee; 4096]).unwrap();
    let legacy = root.path().join("submitted-returns");
    fs::write(&legacy, b"currently unavailable").unwrap();
    assert!(restore(root.path(), &backup, PASSPHRASE).unwrap().is_some());
    fs::remove_file(&legacy).unwrap();
    fs::create_dir(&legacy).unwrap();
    fs::write(legacy.join("later.json"), b"recovered local artifact").unwrap();
    crate::return_history::migrate_file_history(root.path()).unwrap();
    let db = app_data::connect(root.path()).unwrap();
    let bytes: Vec<u8> = db
        .query_row(
            "SELECT bytes FROM filing_artifacts WHERE source='submitted-returns/later.json'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(bytes, b"recovered local artifact");
}

#[test]
fn restore_preserves_orphaned_sidecars_without_creating_a_quarantined_main_file() {
    let root = tempfile::tempdir().unwrap();
    let files = tempfile::tempdir().unwrap();
    let backup = files.path().join("source.taxmate");
    export(root.path(), &backup, PASSPHRASE).unwrap();
    fs::remove_file(root.path().join(app_data::DATABASE)).unwrap();
    fs::write(root.path().join("returns.sqlite3-wal"), b"original WAL").unwrap();
    fs::write(root.path().join("returns.sqlite3-shm"), b"original SHM").unwrap();
    let directory = restore(root.path(), &backup, PASSPHRASE)
        .unwrap()
        .expect("damaged set");
    let directory = Path::new(&directory);
    assert!(!directory.join(app_data::DATABASE).exists());
    assert_eq!(
        fs::read(directory.join("returns.sqlite3-wal")).unwrap(),
        b"original WAL"
    );
    assert_eq!(
        fs::read(directory.join("returns.sqlite3-shm")).unwrap(),
        b"original SHM"
    );
    assert!(
        app_data::restore_epoch(&app_data::connect(root.path()).unwrap())
            .unwrap()
            .is_some()
    );
}

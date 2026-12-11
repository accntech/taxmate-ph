use chrono::{DateTime, Local};
use taxmate_ph_lib::submission::{
    clear_submission_log_at, read_submission_log_at, run_submission, SubmissionMode,
    SubmissionRequest,
};
use std::fs;

#[test]
fn every_submission_log_entry_has_a_readable_local_datetime_with_offset() {
    let root = tempfile::tempdir().unwrap();
    let before = Local::now().timestamp();
    run_submission(
        root.path(),
        SubmissionRequest {
            working_copy_id: None,
            working_copy_updated_at: None,
            xml: "<div>txtFinalFlag=0txtFinalFlag=</div>".into(),
            rdo_xml: None,
            rdo_filename: None,
            history: None,
            filing_snapshot: None,
            return_filename: "1234567890000-1601EQ-2026Q1.xml".into(),
            form_code: "1601EQ".into(),
            tin: "123456789".into(),
            email: "payer@example.com".into(),
            mode: SubmissionMode::DryRun,
            dispatcher: None,
            dispatcher_config: None,
            fetch_dispatcher: false,
        },
    )
    .unwrap();
    let after = Local::now().timestamp();
    let log = read_submission_log_at(root.path()).unwrap();
    let entries: Vec<_> = log.content.lines().collect();
    assert_eq!(entries.len(), 4);
    for entry in entries {
        let (timestamp, message) = entry.split_once("] ").expect("bracketed datetime prefix");
        let timestamp = timestamp
            .strip_prefix('[')
            .expect("opening datetime bracket");
        let parsed = DateTime::parse_from_rfc3339(timestamp).expect("valid RFC3339 datetime");
        assert!(parsed.timestamp() >= before && parsed.timestamp() <= after);
        assert_eq!(parsed.offset(), Local::now().offset());
        assert!(!message.is_empty());
        assert!(
            !timestamp.ends_with('Z'),
            "local time includes explicit UTC offset"
        );
    }
}

#[test]
fn missing_log_returns_empty_content_without_creating_files() {
    let root = tempfile::tempdir().unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert_eq!(
        log.path,
        "SQLite submission log"
    );
    assert_eq!(log.content, "");
    assert!(!log.truncated);
    assert!(!root.path().join("logfile").exists());
}

#[test]
fn existing_log_preserves_content_and_returns_its_path() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("logfile")).unwrap();
    let path = root.path().join("logfile/submission.log");
    let content = "ts=1 submission_start\nts=2 native_sftp_complete\n";
    fs::write(&path, content).unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert_eq!(log.path, "SQLite submission log");
    assert_eq!(log.content, content);
    assert!(!log.truncated);
}

#[test]
fn large_log_returns_only_a_bounded_utf8_tail() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("logfile")).unwrap();
    let path = root.path().join("logfile/submission.log");
    // Cut in the middle of a multibyte character when reading the last 128 KiB.
    let content = format!("{}é\n{}", "x".repeat(128 * 1024), "y".repeat(128 * 1024 - 2));
    fs::write(path, content).unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert!(log.truncated);
    assert!(log.content.len() <= 128 * 1024);
    assert!(!log.content.contains('\u{fffd}'));
    assert_eq!(log.content, "y".repeat(128 * 1024 - 2));
    let db = rusqlite::Connection::open(root.path().join("returns.sqlite3")).unwrap();
    let stored_bytes: usize = db.query_row("SELECT length(content) FROM submission_log", [], |row| row.get(0)).unwrap();
    assert!(stored_bytes <= 128 * 1024);
}

#[test]
fn truncated_legacy_log_discards_the_partial_first_record() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("logfile")).unwrap();
    let filename = "/filings/123456789#payer@example.test#.xml\n";
    let content = format!("[time] native_sftp_start remote_path={filename}{}", "y".repeat(128 * 1024 - filename.len()));
    fs::write(root.path().join("logfile/submission.log"), content).unwrap();

    let log = read_submission_log_at(root.path()).unwrap();

    assert!(log.truncated);
    assert!(log.content.starts_with("yy"));
    assert!(!log.content.contains("payer@example.test"));
}

#[test]
fn existing_sqlite_log_discards_old_bytes_and_redacts_filing_identifiers() {
    let root = tempfile::tempdir().unwrap();
    let db = rusqlite::Connection::open(root.path().join("returns.sqlite3")).unwrap();
    db.execute_batch("CREATE TABLE submission_log (id INTEGER PRIMARY KEY, content BLOB NOT NULL);").unwrap();
    let content = format!(
        "{}\n[time] dispatcher_fetch url=http://fixture.test/tinDispatcherSFTP.php?t=123456789&f=1601EQ\n[time] dispatcher_fetch_error dispatcher text with 123456789\n[time] native_sftp_start host=fixture.test port=22 remote_path=/filings/123456789#payer@example.test#.xml\n[time] native_sftp_complete\n",
        "x".repeat(128 * 1024),
    );
    db.execute("INSERT INTO submission_log VALUES (1, ?1)", [content.as_bytes()]).unwrap();

    let log = read_submission_log_at(root.path()).unwrap();

    let stored: Vec<u8> = db.query_row("SELECT content FROM submission_log", [], |row| row.get(0)).unwrap();
    assert!(stored.len() <= 128 * 1024);
    let stored = std::str::from_utf8(&stored).unwrap();
    assert!(log.truncated);
    assert!(stored.contains("dispatcher_fetch url=http://fixture.test/tinDispatcherSFTP.php"));
    assert!(stored.contains("native_sftp_complete"));
    assert!(!stored.contains("123456789"));
    assert!(!stored.contains("payer@example.test"));
}

#[test]
fn filesystem_errors_are_reported_instead_of_an_empty_log() {
    let root = tempfile::tempdir().unwrap();
    fs::write(root.path().join("logfile"), "not a directory").unwrap();
    assert!(read_submission_log_at(root.path()).is_err());
}

#[test]
fn exact_limit_is_not_truncated() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("logfile")).unwrap();
    let content = "x".repeat(128 * 1024);
    fs::write(root.path().join("logfile/submission.log"), &content).unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert_eq!(log.content, content);
    assert!(!log.truncated);
}

#[test]
fn incomplete_trailing_utf8_character_is_omitted() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("logfile")).unwrap();
    fs::write(
        root.path().join("logfile/submission.log"),
        b"stage\n\xe2\x82",
    )
    .unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert_eq!(log.content, "stage\n");
}

#[test]
fn clearing_truncates_the_entire_log_and_preserves_other_files() {
    let root = tempfile::tempdir().unwrap();
    let log_dir = root.path().join("logfile");
    fs::create_dir(&log_dir).unwrap();
    let path = log_dir.join("submission.log");
    fs::write(&path, "old entries\n".repeat(16 * 1024)).unwrap();
    let other = log_dir.join("other.log");
    fs::write(&other, "keep this").unwrap();

    assert!(read_submission_log_at(root.path()).unwrap().truncated);
    clear_submission_log_at(root.path()).unwrap();
    clear_submission_log_at(root.path()).unwrap();
    let log = read_submission_log_at(root.path()).unwrap();
    assert_eq!(log.path, "SQLite submission log");
    assert!(log.content.is_empty());
    assert!(!log.truncated);
    assert!(fs::metadata(path).unwrap().len() > 0);
    assert_eq!(fs::read_to_string(other).unwrap(), "keep this");
}

#[test]
fn clearing_migrates_once_and_does_not_read_legacy_files_again() {
    let root = tempfile::tempdir().unwrap();
    clear_submission_log_at(root.path()).unwrap();
    let log_dir = root.path().join("logfile");
    assert!(!log_dir.exists());
    fs::create_dir_all(log_dir.join("submission.log")).unwrap();
    clear_submission_log_at(root.path()).unwrap();
    assert!(read_submission_log_at(root.path()).unwrap().content.is_empty());
}

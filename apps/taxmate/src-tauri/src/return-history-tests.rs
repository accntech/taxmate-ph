use super::*;

fn record_test_submission(
    root: &Path,
    path: &Path,
    xml: &str,
    form_code: &str,
    tin: &str,
) -> io::Result<()> {
    let record = metadata(
        path,
        xml,
        form_code,
        tin,
        unique_id(),
        milliseconds(SystemTime::now()),
    )?;
    migrate_file_history(root).map_err(io::Error::other)?;
    let db = crate::app_data::connect(root).map_err(io::Error::other)?;
    store_sqlite_row(&db, &StoredReturn { record, snapshot: None }).map_err(io::Error::other)
}

pub(crate) fn load_history(root: &Path) -> io::Result<Vec<SubmittedReturn>> {
    Ok(sqlite_rows(root, false)?
        .into_iter()
        .map(|row| row.record)
        .collect())
}

fn xml(flag: &str) -> String {
    [
        ("txtFinalFlag", flag),
        ("frm1601EQ:txtYear", "2026"),
        ("frm1601EQ:optQuarter", "Q1"),
        ("frm1601EQ:txtTaxpayerName", "A &amp; B"),
        ("frm1601EQ:txtTotalAmountDue", "1,234.50"),
        ("frm1601EQ:optAmendedReturn", "Y"),
    ]
    .iter()
    .map(|(k, v)| format!("<div>{k}={v}{k}=</div>"))
    .collect()
}

#[test]
fn repeated_submissions_survive_reload_with_distinct_ids() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("savefile/1234567890000-1601EQ-2026Q1.xml");
    record_test_submission(root.path(), &path, &xml("1"), "1601EQ", "1234567890000").unwrap();
    record_test_submission(root.path(), &path, &xml("1"), "1601EQ", "1234567890000").unwrap();
    let rows = load_history(root.path()).unwrap();
    assert_eq!(rows.len(), 2);
    assert_ne!(rows[0].id, rows[1].id);
    assert_eq!(rows[0].taxpayer_name, "A & B");
    assert_eq!(rows[0].return_period, "2026Q1");
    assert_eq!(rows[0].amount_due, "1,234.50");
    assert!(rows[0].amended);
    assert!(rows[0].submitted_at > 0);
}

#[test]
fn imports_only_submitted_legacy_returns_once_and_retains_them_after_overwrite() {
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("savefile");
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("1234567890000-1601EQ-2026Q1.xml");
    fs::write(&path, xml("1")).unwrap();
    fs::write(dir.join("1234567890000-1601EQ-2026Q2.xml"), xml("2")).unwrap();
    assert_eq!(load_history(root.path()).unwrap().len(), 1);
    assert_eq!(load_history(root.path()).unwrap().len(), 1);
    fs::write(&path, xml("0")).unwrap();
    assert_eq!(load_history(root.path()).unwrap().len(), 1);
}

#[test]
fn rejects_non_submitted_records() {
    let root = tempfile::tempdir().unwrap();
    assert!(record_test_submission(
        root.path(),
        &root.path().join("draft.xml"),
        &xml("2"),
        "1601EQ",
        "123"
    )
    .is_err());
    assert!(load_history(root.path()).unwrap().is_empty());
}

#[test]
fn dry_run_preserves_prior_submission_without_adding_history() {
    use crate::submission::{run_submission, SubmissionMode, SubmissionRequest};
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("savefile");
    fs::create_dir_all(&dir).unwrap();
    let filename = "1234567890000-1601EQ-2026Q1.xml";
    fs::write(dir.join(filename), xml("1")).unwrap();
    run_submission(
        root.path(),
        SubmissionRequest {
            working_copy_id: None,
            working_copy_updated_at: None,
            xml: xml("0"),
            rdo_xml: None,
            rdo_filename: None,
            history: None,
            filing_snapshot: None,
            return_filename: filename.into(),
            form_code: "1601EQ".into(),
            tin: "123456789".into(),
            email: "test@example.com".into(),
            mode: SubmissionMode::DryRun,
            dispatcher: None,
            dispatcher_config: None,
            fetch_dispatcher: false,
        },
    )
    .unwrap();
    assert_eq!(load_history(root.path()).unwrap().len(), 1);
    assert!(fs::read_to_string(dir.join(filename))
        .unwrap()
        .contains("txtFinalFlag=1"));
}

#[test]
fn imports_actual_legacy_radio_fields_and_amount_due() {
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("savefile");
    fs::create_dir_all(&dir).unwrap();
    let xml: String = [
        ("txtFinalFlag", "1"),
        ("frm1601EQ:txtYear", "2025"),
        ("frm1601EQ:optQuarter:3", "true"),
        ("frm1601EQ:optAmend:Y", "true"),
        ("frm1601EQ:txtTax30", "1,234.50"),
        ("frm1601EQ:txtTaxpayerName", "Legacy Company"),
    ]
    .iter()
    .map(|(k, v)| format!("<div>{k}={v}{k}=</div>"))
    .collect();
    fs::write(dir.join("1234567890000-1601EQ-2025Q3V1.xml"), xml).unwrap();
    let rows = load_history(root.path()).unwrap();
    assert_eq!(rows[0].return_period, "2025Q3");
    assert_eq!(rows[0].amount_due, "1,234.50");
    assert!(rows[0].amended);
    assert_eq!(rows[0].taxpayer_name, "Legacy Company");
}

#[test]
fn new_submissions_keep_branch_code_even_when_dispatcher_uses_nine_digit_tin() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("savefile/1234567890123-1601EQ-2026Q1.xml");
    record_test_submission(root.path(), &path, &xml("1"), "1601EQ", "123456789").unwrap();
    assert_eq!(load_history(root.path()).unwrap()[0].tin, "1234567890123");
}

#[test]
fn scoped_lookup_emits_only_matching_filing_metadata_and_requested_values() {
    let root = tempfile::tempdir().unwrap();
    let history = root.path().join("submitted-returns");
    fs::create_dir(&history).unwrap();
    let make = |id: &str, tin: &str, code: &str, end: &str, include_fields: bool| {
        let mut row = serde_json::json!({
            "id": id, "submittedAt": 100, "formCode": code, "returnPeriod": "2026Q1",
            "taxpayerName": "Private name", "amountDue": "100", "amended": true,
            "savePath": "/private/return.xml", "tin": tin
        });
        if include_fields {
            row["snapshot"] = serde_json::json!({
                "version": 1, "periodStart": "2025-01-01", "periodEnd": end,
                "identity": {"regime": "8"},
                "fields": {"allowed": "100", "unrequested": "321"}
            });
        }
        fs::write(history.join(format!("{id}.json")), row.to_string()).unwrap();
    };
    make("original", "1234567890000", "1601EQ", "2026-03-31", true);
    make("amendment", "12345678900000", "1601EQ", "", false);
    make("other-tin", "9876543210000", "1601EQ", "2026-03-31", true);
    make(
        "other-branch",
        "1234567890001",
        "1601EQ",
        "2026-03-31",
        true,
    );
    make("other-form", "1234567890000", "1601FQ", "2026-03-31", true);
    make(
        "outside-window",
        "1234567890000",
        "1601EQ",
        "2025-03-31",
        true,
    );
    let query = FilingHistoryQuery {
        tin: "123456789".into(),
        branch: "00000".into(),
        form_codes: vec!["1601EQ".into()],
        from: "2026-01-01".into(),
        to: "2026-06-30".into(),
        field_ids: vec!["allowed".into()],
    };
    let events = scoped_history(root.path(), &query, false).unwrap();
    assert_eq!(events.len(), 2);
    let pack = serde_json::to_string(&events).unwrap();
    assert!(!pack.contains("Private name"));
    assert!(!pack.contains("savePath"));
    assert!(!pack.contains("amountDue"));
    assert!(!pack.contains("unrequested"));
    let original = events.iter().find(|row| row.id == "original").unwrap();
    assert_eq!(original.branch, "00000");
    assert_eq!(original.snapshot.as_ref().unwrap().fields["allowed"], "100");
    assert!(events
        .iter()
        .find(|row| row.id == "amendment")
        .unwrap()
        .snapshot
        .is_none());
}

#[test]
fn history_imports_confirmed_attempts_once_without_changing_legacy_evidence() {
    let root = tempfile::tempdir().unwrap();
    let pending = root.path().join("pending-filing-capture");
    let confirmed = root.path().join("confirmed-filing-capture");
    fs::create_dir(&pending).unwrap();
    fs::create_dir(&confirmed).unwrap();
    fs::write(pending.join("unconfirmed.json"), "{}").unwrap();
    let history = serde_json::json!({
        "id": "confirmed", "submittedAt": 1, "formCode": "1601EQ", "returnPeriod": "2026Q1",
        "taxpayerName": "Example", "amountDue": "110", "amended": false,
        "savePath": "/example/return.xml", "tin": "1234567890000",
        "snapshot": {
            "version": 1, "identity": {}, "fields": {"eligible": "100"}
        }
    });
    let recovery = confirmed.join("confirmed.json");
    fs::write(&recovery, history.to_string()).unwrap();
    let first = load_history(root.path()).unwrap();
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].id, "confirmed");
    assert!(recovery.exists());
    let mut conflict = history.clone();
    conflict["snapshot"]["fields"]["eligible"] = "120".into();
    fs::write(&recovery, conflict.to_string()).unwrap();
    assert_eq!(load_history(root.path()).unwrap().len(), 1);
    assert!(recovery.exists());
    assert!(!root.path().join("submitted-returns/confirmed.json").exists());
    let db = rusqlite::Connection::open(root.path().join("returns.sqlite3")).unwrap();
    let stored: String = db.query_row("SELECT body FROM filing_history WHERE id='confirmed'", [], |row| row.get(0)).unwrap();
    let persisted: serde_json::Value = serde_json::from_str(&stored).unwrap();
    assert_eq!(persisted["snapshot"]["fields"]["eligible"], "100");
}

#[test]
fn attributed_legacy_xml_download_retains_exact_bytes_after_source_is_removed() {
    let root = tempfile::tempdir().unwrap();
    let directory = root.path().join("savefile");
    fs::create_dir(&directory).unwrap();
    let filename = "1234567890000-1601EQ-2026Q1.xml";
    let path = directory.join(filename);
    let xml = "<?xml version='1.0'?>\r\n<div>txtFinalFlag=1txtFinalFlag=</div>\r\n";
    fs::write(&path, xml).unwrap();
    let history = load_history(root.path()).unwrap();
    fs::remove_file(path).unwrap();
    let downloaded = filed_xml(root.path(), &history[0].id).unwrap();
    assert_eq!(downloaded.filename, filename);
    assert_eq!(downloaded.xml.as_bytes(), xml.as_bytes());
}

#[test]
fn adds_lookup_indexes_when_upgrading_an_existing_history() {
    let root = tempfile::tempdir().unwrap();
    let db = crate::app_data::connect(root.path()).unwrap();
    db.execute_batch(
        "CREATE TABLE filing_history (
            id TEXT NOT NULL, digest BLOB NOT NULL, body TEXT NOT NULL, PRIMARY KEY(id,digest));
         CREATE TABLE filing_import (id INTEGER PRIMARY KEY);
         INSERT INTO filing_import VALUES (1);",
    )
    .unwrap();
    drop(db);

    migrate_file_history(root.path()).unwrap();
    let db = crate::app_data::connect(root.path()).unwrap();
    for index in ["filing_history_scope", "filing_history_latest"] {
        let exists: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_index_list('filing_history') WHERE name=?1)",
                [index],
                |row| row.get(0),
            )
            .unwrap();
        assert!(exists, "missing filing history index {index}");
    }
}

#[test]
fn scoped_lookup_selects_the_canonical_filing_before_applying_scope() {
    let root = tempfile::tempdir().unwrap();
    migrate_file_history(root.path()).unwrap();
    let db = crate::app_data::connect(root.path()).unwrap();
    let mut row: StoredReturn = serde_json::from_value(serde_json::json!({
        "id": "superseded", "submittedAt": 100, "formCode": "1601EQ", "returnPeriod": "2026Q1",
        "taxpayerName": "Example", "amountDue": "0", "amended": false,
        "savePath": "/example/return.xml", "tin": "1234567890000"
    }))
    .unwrap();
    store_sqlite_row(&db, &row).unwrap();
    row.record.submitted_at = 101;
    row.record.tin = "98765432100000".into();
    store_sqlite_row(&db, &row).unwrap();
    row.record.id = "tied".into();
    store_sqlite_row(&db, &row).unwrap();
    row.record.tin = "12345678900000".into();
    store_sqlite_row(&db, &row).unwrap();
    row.record.id = "match".into();
    row.record.return_period = "2025Q4".into();
    store_sqlite_row(&db, &row).unwrap();
    drop(db);

    let events = scoped_history(
        root.path(),
        &FilingHistoryQuery {
            tin: "123456789".into(),
            branch: "0000".into(),
            form_codes: vec!["1601EQ".into()],
            from: "2026-01-01".into(),
            to: "2026-06-30".into(),
            field_ids: vec![],
        },
        false,
    )
    .unwrap();
    assert_eq!(events.iter().map(|event| event.id.as_str()).collect::<Vec<_>>(), ["match"]);
    assert_eq!(events[0].branch, "00000");
}

#[test]
fn stored_history_reads_sawt_rows_without_importing_return_xml() {
    let root = tempfile::tempdir().unwrap();
    let savefile = root.path().join("savefile");
    fs::create_dir(&savefile).unwrap();
    fs::write(savefile.join("1234567890000-1601EQ-2026Q1.xml"), xml("1")).unwrap();

    let db = history_db(root.path(), true).unwrap();
    let mut row = serde_json::json!({
        "id": "stored-vat", "submittedAt": 100, "formCode": "2550Qv2024", "returnPeriod": "2026Q1",
        "taxpayerName": "Example", "amountDue": "100", "amended": false,
        "savePath": "filed.xml", "tin": "12345678900000",
        "snapshot": {
            "version": 1, "periodStart": "2026-01-01", "periodEnd": "2026-03-31",
            "hasCreditableWithholding": true, "identity": {}, "fields": {},
            "sawtRows": [{ "key": "agency:1", "values": { "registered_name": "Agency", "actual_amt_wthld": "100.00" } }]
        }
    });
    let stored: StoredReturn = serde_json::from_value(row.clone()).unwrap();
    stored.snapshot.as_ref().unwrap().validate().unwrap();
    store_sqlite_row(&db, &stored).unwrap();
    row["id"] = serde_json::json!("stored-zero");
    row["snapshot"]["hasCreditableWithholding"] = serde_json::json!(false);
    row["snapshot"]["sawtRows"] = serde_json::json!([]);
    store_sqlite_row(&db, &serde_json::from_value(row).unwrap()).unwrap();

    let records = listed_returns(root.path(), None, true).unwrap();
    assert_eq!(records.len(), 2);
    assert_eq!(records[0].record.id, "stored-zero");
    assert_eq!(records[0].sawt_rows.as_ref().unwrap().len(), 0);
    let rows = records[1].sawt_rows.as_ref().unwrap();
    assert_eq!(rows[0].values["registered_name"], "Agency");
    let query = FilingHistoryQuery {
        tin: "123456789".into(), branch: "00000".into(), form_codes: vec!["1601EQ".into()],
        from: "2026-01-01".into(), to: "2026-06-30".into(), field_ids: vec![],
    };
    assert!(scoped_history(root.path(), &query, true).unwrap().is_empty());
    let imported: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM filing_import)", [], |row| row.get(0)).unwrap();
    assert!(!imported);
    assert_eq!(scoped_history(root.path(), &query, false).unwrap().len(), 1);
}

#[test]
fn filed_xml_matches_a_complete_filing_id_and_rejects_distinct_copies() {
    let root = tempfile::tempdir().unwrap();
    migrate_file_history(root.path()).unwrap();
    let db = crate::app_data::connect(root.path()).unwrap();
    store_artifact(&db, "native/filing-10/other.xml", b"other").unwrap();
    store_artifact(&db, "native/filing-1/return.xml", b"first").unwrap();
    assert_eq!(filed_xml(root.path(), "filing-1").unwrap().xml, "first");
    assert!(filed_xml(root.path(), "filing-2").is_err());
    store_artifact(&db, "native/filing-1/return.xml", b"second").unwrap();
    assert!(filed_xml(root.path(), "filing-1").err().unwrap().contains("ambiguous"));
}

use taxmate_ph_lib::working_returns::{delete_drafts_from_root, load_from_root, save_to_root};
use serde_json::{json, Value};
use std::{fs, path::Path};

fn data() -> serde_json::Value {
    json!({"version":1,"returns":[{"id":"return-1","taxpayerId":"1234567890000","formCode":"0619E","returnPeriod":"202601","status":"Draft","updatedAt":1,"values":{"amount":"unfinished.","name":"A & B"},"finalFlag":"0"}],"archivedTaxpayerIds":["archived-profile"]})
}
#[test]
fn distinguishes_unmigrated_database_and_round_trips_raw_draft_values() {
    let root = tempfile::tempdir().unwrap();
    assert_eq!(load_from_root(root.path()).unwrap(), None);
    save_to_root(root.path(), data()).unwrap();
    assert_eq!(load_from_root(root.path()).unwrap(), Some(data()));
    assert!(std::fs::read(root.path().join("returns.sqlite3"))
        .unwrap()
        .starts_with(b"SQLite format 3"));
}
#[test]
fn rejects_bad_snapshot_without_losing_previous_records() {
    let root = tempfile::tempdir().unwrap();
    save_to_root(root.path(), data()).unwrap();
    let mut invalid = data();
    invalid["returns"][0]["values"]["amount"] = json!(42);
    assert!(save_to_root(root.path(), invalid).is_err());
    let mut duplicate = data();
    duplicate["returns"]
        .as_array_mut()
        .unwrap()
        .push(data()["returns"][0].clone());
    assert!(save_to_root(root.path(), duplicate).is_err());
    assert_eq!(load_from_root(root.path()).unwrap(), Some(data()));
}
#[test]
fn retains_unknown_form_versions_and_simulated_status_for_compatibility() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    snapshot["returns"][0]["formCode"] = json!("future-form");
    snapshot["returns"][0]["status"] = json!("Simulated");
    save_to_root(root.path(), snapshot.clone()).unwrap();
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn bulk_deletion_rechecks_current_owner_status_and_archive_state() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    let draft = snapshot["returns"][0].clone();
    let taxpayer = draft["taxpayerId"].as_str().unwrap();
    let mut confirmed_ids = vec!["return-1".to_owned()];
    for id in ["second", "moved", "finalized", "archived", "submitted", "prior-upload"] {
        let mut row = draft.clone();
        row["id"] = json!(id);
        snapshot["returns"].as_array_mut().unwrap().push(row);
        confirmed_ids.push(id.to_owned());
    }
    save_to_root(root.path(), snapshot.clone()).unwrap();

    let returns = snapshot["returns"].as_array_mut().unwrap();
    returns[2]["taxpayerId"] = json!("different-taxpayer");
    returns[3]["status"] = json!("Final");
    returns[4]["archived"] = json!(true);
    returns[5]["status"] = json!("Submitted");
    returns[6]["submittedAt"] = json!(1794441600000_u64);
    let mut new_draft = draft.clone();
    new_draft["id"] = json!("new-draft");
    new_draft["unknownLegacyField"] = json!("kept");
    returns.push(new_draft);
    save_to_root(root.path(), snapshot.clone()).unwrap();

    let result = delete_drafts_from_root(root.path(), taxpayer, &confirmed_ids).unwrap();
    let expected_ids = vec!["return-1", "second"];
    assert_eq!(result.deleted_ids, expected_ids);
    snapshot["returns"].as_array_mut().unwrap().drain(..2);
    assert_eq!(result.data, snapshot);
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot.clone()));

    let retry = delete_drafts_from_root(root.path(), taxpayer, &confirmed_ids).unwrap();
    assert!(retry.deleted_ids.is_empty());
    assert_eq!(retry.data, snapshot);
}

#[test]
fn bulk_deletion_leaves_the_snapshot_intact_if_the_write_fails() {
    let root = tempfile::tempdir().unwrap();
    save_to_root(root.path(), data()).unwrap();
    let connection = rusqlite::Connection::open(root.path().join("returns.sqlite3")).unwrap();
    connection
        .execute_batch(
            "CREATE TRIGGER fail_bulk_delete BEFORE UPDATE ON working_return_snapshot
         BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;",
        )
        .unwrap();
    let result = delete_drafts_from_root(root.path(), "1234567890000", &["return-1".to_owned()]);
    assert!(result.unwrap_err().contains("simulated write failure"));
    assert_eq!(load_from_root(root.path()).unwrap(), Some(data()));
}

const UPLOADED_AT: u64 = 1_795_870_479_330;

fn submitted_copy() -> Value {
    json!({
        "id": "submitted-copy", "taxpayerId": "1234567890012", "formCode": "1601EQ",
        "returnPeriod": "2026Q3", "status": "Submitted", "finalFlag": "1",
        "updatedAt": UPLOADED_AT + 12,
        "values": {
            "frm1601EQ:txtTIN1": "123", "frm1601EQ:txtTIN2": "456",
            "frm1601EQ:txtTIN3": "789", "frm1601EQ:txtBranchCode": "0012",
            "frm1601EQ:optAmendedReturn": "N", "frm1601EQ:txtTotalAmountDue": "1,234.50"
        }
    })
}

fn upload(id: &str, timestamp: u64, branch: &str) -> Value {
    json!({
        "id": id, "submittedAt": timestamp, "formCode": "1601EQ",
        "returnPeriod": "2026Q3", "taxpayerName": "Example Taxpayer", "tin": "123456789",
        "amountDue": "1234.50", "amended": false,
        "savePath": format!(r"C:\TaxMate\savefile\123456789{branch}-1601EQ-2026Q3.xml")
    })
}

fn save_history(root: &Path, rows: &[Value]) {
    let dir = root.join("submitted-returns");
    fs::create_dir_all(&dir).unwrap();
    for (index, row) in rows.iter().enumerate() {
        fs::write(dir.join(format!("{index}.json")), row.to_string()).unwrap();
    }
}

#[test]
fn backfills_and_persists_the_upload_that_preceded_the_saved_copy() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    snapshot["returns"]
        .as_array_mut()
        .unwrap()
        .push(submitted_copy());
    save_to_root(root.path(), snapshot.clone()).unwrap();
    save_history(
        root.path(),
        &[
            upload("older-upload", UPLOADED_AT - 86_400_000, "00012"),
            upload("matching-upload", UPLOADED_AT, "00012"),
        ],
    );
    snapshot["returns"][1]["submittedAt"] = json!(UPLOADED_AT);
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot.clone()));

    fs::remove_dir_all(root.path().join("submitted-returns")).unwrap();
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn corrects_a_submission_date_copied_from_the_local_save_time() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    let mut row = submitted_copy();
    row["submittedAt"] = row["updatedAt"].clone();
    snapshot["returns"].as_array_mut().unwrap().push(row);
    save_to_root(root.path(), snapshot.clone()).unwrap();
    save_history(
        root.path(),
        &[upload("matching-upload", UPLOADED_AT, "00012")],
    );

    snapshot["returns"][1]["submittedAt"] = json!(UPLOADED_AT);
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot.clone()));
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn skips_history_that_does_not_identify_one_uploaded_working_copy() {
    let mut amended = upload("amendment", UPLOADED_AT, "00012");
    amended["amended"] = json!(true);
    let mut different_amount = upload("different-amount", UPLOADED_AT, "00012");
    different_amount["amountDue"] = json!("1234.51");
    let matching = upload("matching-upload", UPLOADED_AT, "00012");
    for (label, history, duplicate) in [
        (
            "different branch",
            vec![upload("wrong-branch", UPLOADED_AT, "00013")],
            false,
        ),
        (
            "later upload",
            vec![upload("later-upload", UPLOADED_AT + 13, "00012")],
            false,
        ),
        (
            "legacy file date",
            vec![upload("legacy-import", UPLOADED_AT, "00012")],
            false,
        ),
        ("amendment", vec![amended], false),
        ("different amount", vec![different_amount], false),
        (
            "two uploads",
            vec![
                matching.clone(),
                upload("second-upload", UPLOADED_AT + 1, "00012"),
            ],
            false,
        ),
        ("two working copies", vec![matching], true),
    ] {
        let root = tempfile::tempdir().unwrap();
        let mut snapshot = data();
        let rows = snapshot["returns"].as_array_mut().unwrap();
        rows.push(submitted_copy());
        if duplicate {
            let mut second = submitted_copy();
            second["id"] = json!("another-copy");
            rows.push(second);
        }
        save_to_root(root.path(), snapshot.clone()).unwrap();
        save_history(root.path(), &history);
        assert_eq!(
            load_from_root(root.path()).unwrap(),
            Some(snapshot),
            "{label}"
        );
    }
}

#[test]
fn corrupt_history_leaves_the_working_snapshot_available() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    snapshot["returns"]
        .as_array_mut()
        .unwrap()
        .push(submitted_copy());
    save_to_root(root.path(), snapshot.clone()).unwrap();
    save_history(
        root.path(),
        &[upload("matching-upload", UPLOADED_AT, "00012")],
    );
    fs::write(root.path().join("submitted-returns/broken.json"), "{").unwrap();
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn existing_submission_date_takes_priority_and_prevents_another_copy_claiming_it() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    let mut dated = submitted_copy();
    dated["submittedAt"] = json!(UPLOADED_AT + 12);
    dated["updatedAt"] = json!(UPLOADED_AT + 10_000);
    let mut undated = submitted_copy();
    undated["id"] = json!("another-copy");
    snapshot["returns"]
        .as_array_mut()
        .unwrap()
        .extend([dated, undated]);
    save_to_root(root.path(), snapshot.clone()).unwrap();
    save_history(
        root.path(),
        &[upload("matching-upload", UPLOADED_AT, "00012")],
    );
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn external_submission_dates_do_not_claim_automatic_uploads() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    let mut external = submitted_copy();
    external["id"] = json!("external-copy");
    external["submissionChannel"] = json!("efps");
    external["submittedAt"] = external["updatedAt"].clone();
    snapshot["returns"]
        .as_array_mut()
        .unwrap()
        .extend([external, submitted_copy()]);
    save_to_root(root.path(), snapshot.clone()).unwrap();
    save_history(
        root.path(),
        &[upload("matching-upload", UPLOADED_AT, "00012")],
    );

    snapshot["returns"][2]["submittedAt"] = json!(UPLOADED_AT);
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn a_stale_working_copy_save_keeps_external_filing_history() {
    let root = tempfile::tempdir().unwrap();
    let original = serde_json::json!({"version": 1, "returns": [], "archivedTaxpayerIds": []});
    let mut recorded = original.clone();
    recorded["externalFilings"] = serde_json::json!([{"id": "external-1", "workingCopyId": "copy-1"}]);
    taxmate_ph_lib::working_returns::save_to_root(root.path(), recorded).unwrap();
    taxmate_ph_lib::working_returns::save_to_root(root.path(), original).unwrap();
    let loaded = taxmate_ph_lib::working_returns::load_from_root(root.path()).unwrap().unwrap();
    assert_eq!(loaded["externalFilings"][0]["id"], "external-1");
}

#[test]
fn round_trips_payment_evidence_and_rejects_invalid_amount_or_date() {
    let root = tempfile::tempdir().unwrap();
    let mut snapshot = data();
    snapshot["externalFilings"] = json!([{
        "id": "external-payment",
        "formCode": "0619E",
        "payment": {
            "taxPaid": "4000.50", "penaltiesPaid": "0.00", "paidOn": "2026-02-10",
            "bank": "Example bank", "reference": "DEBIT-004"
        }
    }]);
    save_to_root(root.path(), snapshot.clone()).unwrap();
    for (key, invalid) in [("taxPaid", "-1.00"), ("penaltiesPaid", "0.005"), ("paidOn", "2026-02-30")] {
        let mut invalid_snapshot = snapshot.clone();
        invalid_snapshot["externalFilings"][0]["id"] = json!("invalid-payment");
        invalid_snapshot["externalFilings"][0]["payment"][key] = json!(invalid);
        assert!(save_to_root(root.path(), invalid_snapshot).is_err(), "{key}");
    }
    assert_eq!(load_from_root(root.path()).unwrap(), Some(snapshot));
}

#[test]
fn rejects_conflicting_payment_corrections_from_the_same_filing() {
    let root = tempfile::tempdir().unwrap();
    let mut original = data();
    original["externalFilings"] = json!([{
        "id": "external-original", "workingCopyId": "return-1", "formCode": "0619E"
    }]);
    save_to_root(root.path(), original.clone()).unwrap();
    let correction = |id, tax_paid| json!({
        "id": id, "workingCopyId": "return-1", "formCode": "0619E",
        "supersedesId": "external-original", "previousUpdatedAt": 1,
        "payment": { "taxPaid": tax_paid, "penaltiesPaid": "0.00", "paidOn": "2026-02-10" }
    });
    let mut first = original.clone();
    first["externalFilings"].as_array_mut().unwrap().push(correction("first", "4000.50"));
    save_to_root(root.path(), first.clone()).unwrap();
    original["externalFilings"].as_array_mut().unwrap().push(correction("stale", "5000.50"));
    assert!(save_to_root(root.path(), original).is_err());
    assert_eq!(load_from_root(root.path()).unwrap(), Some(first));
}

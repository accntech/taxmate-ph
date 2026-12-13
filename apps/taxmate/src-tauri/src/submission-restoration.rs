use super::{SubmissionError, SubmissionRequest};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::path::Path;
use tauri::Manager;

const REVIEW_REQUIRED: &str = "Review filing history before sending this return.";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewEvidence {
    outcome: EvidenceOutcome,
    reference: String,
    highest_amendment: u32,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum EvidenceOutcome {
    NotFiled,
    Filed,
}

pub(crate) fn identity(filename: &str) -> Option<String> {
    let filename = filename.rsplit(['/', '\\']).next()?;
    let (taxpayer, rest) = filename.split_once('-')?;
    let (form, period) = rest.strip_suffix(".xml")?.split_once('-')?;
    let (tin, branch) = taxpayer.split_at_checked(9)?;
    if !(4..=5).contains(&branch.len()) || !taxpayer.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let form = form.to_ascii_uppercase();
    let form = form.split_once('V').map_or(form.as_str(), |(base, _)| base);
    Some(format!(
        "{tin}:{branch:0>5}:{form}:{}",
        period.to_ascii_uppercase()
    ))
}

fn request_identity(request: &SubmissionRequest) -> Option<String> {
    let mut value = identity(&request.return_filename)?;
    if matches!(
        request.form_code.as_str(),
        "1606" | "1706" | "1707" | "1707v2021"
    ) {
        let installer_name = request.rdo_filename.as_deref()?.strip_suffix(".xml")?;
        let (_, period) = installer_name.split_once('_')?;
        let document = if is_amended(request) {
            period.strip_suffix("V1").unwrap_or(period)
        } else {
            period
        };
        value.push('|');
        value.push_str(&document.to_ascii_uppercase());
    }
    Some(value)
}

fn payload_digest(request: &SubmissionRequest) -> Vec<u8> {
    let mut digest = Sha256::new();
    for value in [
        request.return_filename.as_bytes(),
        request
            .rdo_filename
            .as_deref()
            .unwrap_or_default()
            .as_bytes(),
        request.xml.as_bytes(),
        request.rdo_xml.as_deref().unwrap_or_default().as_bytes(),
        request.email.as_bytes(),
    ] {
        digest.update((value.len() as u64).to_be_bytes());
        digest.update(value);
    }
    digest.update([is_amended(request) as u8]);
    digest.finalize().to_vec()
}

fn fingerprint(request: &SubmissionRequest) -> Vec<u8> {
    let mut digest = Sha256::new();
    digest.update(payload_digest(request));
    digest.update(
        request
            .working_copy_id
            .as_deref()
            .unwrap_or_default()
            .as_bytes(),
    );
    digest.update(
        request
            .working_copy_updated_at
            .unwrap_or_default()
            .to_be_bytes(),
    );
    digest.finalize().to_vec()
}

fn is_amended(request: &SubmissionRequest) -> bool {
    request
        .history
        .as_ref()
        .is_some_and(|details| details.amended)
}

fn evidence_version(db: &Connection) -> rusqlite::Result<Vec<u8>> {
    let snapshot: String = db.query_row(
        "SELECT COALESCE((SELECT json_extract(data, '$.externalFilings') FROM working_return_snapshot WHERE id=1), '[]')",
        [],
        |row| row.get(0),
    )?;
    let latest: (i64, i64) = db.query_row(
        "SELECT COALESCE((SELECT MAX(rowid) FROM filing_history),0), COALESCE((SELECT MAX(rowid) FROM filing_attempts),0)",
        [], |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let mut digest = Sha256::new();
    digest.update(latest.0.to_be_bytes());
    digest.update(latest.1.to_be_bytes());
    digest.update(snapshot);
    Ok(digest.finalize().to_vec())
}

pub(crate) fn prepare(db: &Connection) -> Result<(), String> {
    crate::return_history::create_filing_tables(db)?;
    crate::working_returns::ensure_snapshot_table(db).map_err(|error| error.to_string())?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS filing_reviews (
            epoch TEXT NOT NULL, identity TEXT NOT NULL, fingerprint BLOB NOT NULL, evidence_version INTEGER NOT NULL,
            reference TEXT NOT NULL, outcome TEXT NOT NULL, highest_amendment INTEGER NOT NULL,
            consumed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(epoch, identity, fingerprint));",
    ).map_err(|error| error.to_string())
}

fn known_filing(db: &Connection, filing: &str, include_legacy: bool) -> Result<bool, String> {
    let recorded: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM filing_attempts WHERE identity=?1 AND state IN ('uploaded','review_filed'))",
        [filing], |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if recorded || !include_legacy {
        return Ok(recorded);
    }
    let mut rows = db
        .prepare(
            "SELECT json_extract(h.body,'$.savePath') FROM filing_history h
         WHERE NOT EXISTS(SELECT 1 FROM filing_attempts a WHERE a.id=h.id AND a.state='uploaded')",
        )
        .map_err(|error| error.to_string())?;
    let compare = filing.split_once('|').map_or(filing, |(base, _)| base);
    for row in rows
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?
    {
        if identity(&row.map_err(|error| error.to_string())?).as_deref() == Some(compare) {
            return Ok(true);
        }
    }
    let mut external = db.prepare(
        "SELECT item.value FROM working_return_snapshot s, json_each(s.data,'$.externalFilings') item",
    ).map_err(|error| error.to_string())?;
    for row in external
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?
    {
        let event: serde_json::Value =
            serde_json::from_str(&row.map_err(|error| error.to_string())?)
                .map_err(|error| error.to_string())?;
        let (Some(tin), Some(branch), Some(form), Some(period)) = (
            event["tin"].as_str(),
            event["branch"].as_str(),
            event["formCode"].as_str(),
            event["returnPeriod"].as_str(),
        ) else {
            continue;
        };
        if identity(&format!("{tin}{branch}-{form}-{period}.xml")).as_deref() == Some(compare) {
            return Ok(true);
        }
    }
    Ok(false)
}

fn unresolved_attempt(db: &Connection, filing: &str) -> rusqlite::Result<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM filing_attempts r
          WHERE r.identity=?1 AND r.state='reserved' AND NOT EXISTS (
            SELECT 1 FROM filing_attempts f WHERE f.id=r.id
              AND f.state IN ('uploaded','review_filed','review_not_filed','failed_before_send')))",
        [filing],
        |row| row.get(0),
    )
}

fn review_state(
    db: &Connection,
    request: &SubmissionRequest,
    filing: &str,
) -> Result<Option<(String, u32)>, String> {
    let epoch = crate::app_data::restore_epoch(db).map_err(|error| error.to_string())?;
    let unresolved = unresolved_attempt(db, filing).map_err(|error| error.to_string())?;
    let sent: bool = db.query_row(
        "SELECT EXISTS (SELECT 1 FROM filing_attempt_inputs p JOIN filing_attempts a ON a.id=p.attempt_id
                        WHERE p.identity=?1 AND p.digest=?2 AND a.state='uploaded')",
        params![filing, payload_digest(request)], |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if sent {
        return Err("This filing payload was already uploaded. Review the recorded filing before proceeding.".into());
    }
    let needs_review = epoch.is_some() || unresolved;
    // Older artifacts can identify only a period, even for distinct property
    // transactions. Outside reconciliation, compare exact native identities.
    if !is_amended(request) && known_filing(db, filing, needs_review)? {
        return Err(
            "A previous filing exists for this return. An original cannot be sent again.".into(),
        );
    }
    if !needs_review {
        return Ok(None);
    }
    let epoch = epoch.unwrap_or_default();
    let approval: Option<u32> = db
        .query_row(
            "SELECT highest_amendment FROM filing_reviews
         WHERE epoch=?1 AND identity=?2 AND fingerprint=?3 AND evidence_version=?4 AND consumed=0",
            params![
                epoch,
                filing,
                fingerprint(request),
                evidence_version(db).map_err(|error| error.to_string())?
            ],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    approval
        .map(|version| Some((epoch, version)))
        .ok_or_else(|| REVIEW_REQUIRED.into())
}

pub(super) fn check(db: &Connection, request: &SubmissionRequest) -> Result<(), SubmissionError> {
    prepare(db).map_err(SubmissionError::new)?;
    let filing = request_identity(request)
        .ok_or_else(|| SubmissionError::new("Could not identify this filing."))?;
    review_state(db, request, &filing).map_err(SubmissionError::new)?;
    Ok(())
}

pub(super) fn reserve(
    root: &Path,
    request: &SubmissionRequest,
    id: &str,
    family: &str,
    versioned: bool,
) -> Result<u32, SubmissionError> {
    let mut db = crate::app_data::open_database(root).map_err(SubmissionError::new)?;
    prepare(&db).map_err(SubmissionError::new)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| SubmissionError::new(error.to_string()))?;
    let filing = request_identity(request)
        .ok_or_else(|| SubmissionError::new("Could not identify this filing."))?;
    crate::device_sync::filing::guard(&tx, request, &filing, is_amended(request)).map_err(SubmissionError::new)?;
    let review = review_state(&tx, request, &filing).map_err(SubmissionError::new)?;
    let known: u32 = tx
        .query_row(
            "SELECT COALESCE(MAX(version),0) FROM filing_attempts WHERE family=?1",
            [family],
            |row| row.get(0),
        )
        .map_err(|error| SubmissionError::new(error.to_string()))?;
    let mut latest = known.max(review.as_ref().map_or(0, |(_, counter)| *counter));
    if versioned {
        let mut query = tx
            .prepare("SELECT source FROM filing_artifacts WHERE source LIKE 'IAF_RDO_Copy/%'")
            .map_err(|error| SubmissionError::new(error.to_string()))?;
        for row in query
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|error| SubmissionError::new(error.to_string()))?
        {
            let source = row.map_err(|error| SubmissionError::new(error.to_string()))?;
            if let Some(version) = source
                .strip_prefix("IAF_RDO_Copy/")
                .and_then(|name| name.strip_prefix(family))
                .and_then(|suffix| suffix.strip_prefix('V'))
                .and_then(|suffix| suffix.strip_suffix("#.xml"))
                .and_then(|suffix| suffix.split_once('#'))
                .and_then(|(number, _)| number.parse().ok())
            {
                latest = latest.max(version);
            }
        }
    }
    let version = if versioned {
        latest
            .checked_add(1)
            .ok_or_else(|| SubmissionError::new("Amendment version limit reached."))?
    } else {
        latest
    };
    if let Some((epoch, _)) = review {
        tx.execute("UPDATE filing_reviews SET consumed=1 WHERE epoch=?1 AND identity=?2 AND fingerprint=?3",
            params![epoch, filing, fingerprint(request)]).map_err(|error| SubmissionError::new(error.to_string()))?;
    }
    tx.execute(
        "INSERT INTO filing_attempts VALUES(?1,'reserved',?2,?3,?4)",
        params![id, filing, family, version],
    )
    .map_err(|error| SubmissionError::new(error.to_string()))?;
    let inputs = serde_json::json!({
        "workingCopyId": request.working_copy_id,
        "workingCopyUpdatedAt": request.working_copy_updated_at,
        "formCode": request.form_code,
        "returnFilename": request.return_filename,
        "rdoFilename": request.rdo_filename,
        "xml": request.xml,
        "rdoXml": request.rdo_xml,
        "serializerVersion": 1,
    });
    tx.execute(
        "INSERT INTO filing_attempt_inputs VALUES(?1,?2,?3,?4)",
        params![id, filing, payload_digest(request), inputs.to_string()],
    )
    .map_err(|error| SubmissionError::new(error.to_string()))?;
    tx.commit()
        .map_err(|error| SubmissionError::new(error.to_string()))?;
    Ok(version)
}

pub(super) fn outcome(db: &Connection, id: &str, status: &str) -> rusqlite::Result<()> {
    db.execute(
        "INSERT OR IGNORE INTO filing_attempts SELECT id,?2,identity,family,version FROM filing_attempts WHERE id=?1 AND state='reserved'",
        params![id, status],
    )?;
    Ok(())
}

pub(super) fn approve(
    root: &Path,
    request: SubmissionRequest,
    evidence: ReviewEvidence,
) -> Result<(), String> {
    super::validate_request(&request).map_err(|error| error.message)?;
    if request.mode != super::SubmissionMode::LegacySftp {
        return Err("Filing history review applies to live submissions.".into());
    }
    let reference = evidence.reference.trim();
    if reference.is_empty() || reference.len() > 1024 {
        return Err("Enter a reference for the independently reviewed filing evidence.".into());
    }
    crate::return_history::migrate_file_history(root)?;
    let _lease = crate::app_data::lease(root, true)?;
    let mut db = crate::app_data::open_database(root)?;
    prepare(&db)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let epoch = crate::app_data::restore_epoch(&tx)
        .map_err(|error| error.to_string())?
        .unwrap_or_default();
    let filing = request_identity(&request).ok_or("Could not identify this filing.")?;
    if epoch.is_empty() && !unresolved_attempt(&tx, &filing).map_err(|error| error.to_string())? {
        return Err("This return does not require a restore reconciliation.".into());
    }
    if evidence.outcome == EvidenceOutcome::NotFiled && known_filing(&tx, &filing, true)? {
        return Err("The reviewed outcome conflicts with an existing filing in TaxMate.".into());
    }
    if evidence.outcome == EvidenceOutcome::NotFiled && is_amended(&request) {
        return Err("Match the original or amended choice to the reviewed filing evidence.".into());
    }
    let outcome = if evidence.outcome == EvidenceOutcome::Filed {
        "review_filed"
    } else {
        "review_not_filed"
    };
    tx.execute(
        "INSERT OR IGNORE INTO filing_attempts SELECT id,?2,identity,family,version FROM filing_attempts
           WHERE identity=?1 AND state='reserved' AND NOT EXISTS (
             SELECT 1 FROM filing_attempts f WHERE f.id=filing_attempts.id
             AND f.state IN ('uploaded','review_filed','review_not_filed','failed_before_send'))",
        params![filing, outcome],
    ).map_err(|error| error.to_string())?;
    let needs_amendment = evidence.outcome == EvidenceOutcome::Filed && !is_amended(&request);
    let family_candidate = request
        .rdo_filename
        .as_deref()
        .unwrap_or(&request.return_filename);
    let family = if request.rdo_filename.is_some()
        && (request.form_code != "1706" || is_amended(&request))
    {
        family_candidate
            .strip_suffix("V1.xml")
            .unwrap_or(family_candidate)
    } else {
        family_candidate
    };
    tx.execute(
        "INSERT INTO filing_attempts VALUES(?1,?2,?3,?4,?5)",
        params![
            crate::return_history::unique_id(),
            outcome,
            filing,
            family,
            evidence.highest_amendment
        ],
    )
    .map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT OR REPLACE INTO filing_reviews VALUES (?1,?2,?3,0,?4,?5,?6,?7)",
        params![
            epoch,
            filing,
            fingerprint(&request),
            reference,
            outcome,
            evidence.highest_amendment,
            needs_amendment
        ],
    )
    .map_err(|error| error.to_string())?;
    let version = evidence_version(&tx).map_err(|error| error.to_string())?;
    tx.execute("UPDATE filing_reviews SET evidence_version=?1 WHERE epoch=?2 AND identity=?3 AND fingerprint=?4",
        params![version, epoch, filing, fingerprint(&request)]).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    if needs_amendment {
        return Err("The reviewed filing was recorded. Mark this return as amended before requesting a live send.".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn review_restored_filing(
    app: tauri::AppHandle,
    request: SubmissionRequest,
    evidence: ReviewEvidence,
) -> Result<(), String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || approve(&root, request, evidence))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn separate_property_titles_can_each_have_an_original_on_the_same_day() {
        let root = tempfile::tempdir().unwrap();
        let mut request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml": "taxpayer XML", "rdoXml": "installer XML",
            "returnFilename": "12345678900000-1706-2025-07-01.xml",
            "rdoFilename": "12345678900000-1706-07012025_TITLE1.xml",
            "formCode": "1706", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false
        })).unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        reserve(root.path(), &request, "first-title", "family1", false).unwrap();
        outcome(&db, "first-title", "uploaded").unwrap();
        request.rdo_filename = Some("12345678900000-1706-07012025_TITLE2.xml".into());
        reserve(root.path(), &request, "second-title", "family2", false).unwrap();
    }

    #[test]
    fn ordinary_installation_blocks_stale_original_and_identical_amendment() {
        let root = tempfile::tempdir().unwrap();
        let mut request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml": "original", "rdoXml": "original", "returnFilename": "12345678900000-1701A-2025.xml",
            "formCode": "1701A", "tin": "123456789", "email": "payer@example.com",
            "mode": "legacy_sftp", "fetchDispatcher": false,
            "history": {"returnPeriod":"2025", "taxpayerName":"Example", "amountDue":"100", "amended":false}
        })).unwrap();
        let db = crate::app_data::connect(root.path()).unwrap();
        let family = "12345678900000-1701A-122025";
        reserve(root.path(), &request, "first", family, false).unwrap();
        outcome(&db, "first", "uploaded").unwrap();
        assert!(reserve(root.path(), &request, "stale", family, false)
            .unwrap_err()
            .message
            .contains("already uploaded"));

        request.xml = "corrected".into();
        assert!(
            reserve(root.path(), &request, "another-original", family, false)
                .unwrap_err()
                .message
                .contains("original cannot be sent again")
        );
        request.history.as_mut().unwrap().amended = true;
        reserve(root.path(), &request, "amended", family, true).unwrap();
        outcome(&db, "amended", "uploaded").unwrap();
        assert!(
            reserve(root.path(), &request, "same-amendment", family, true)
                .unwrap_err()
                .message
                .contains("already uploaded")
        );
    }
}

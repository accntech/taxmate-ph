use crate::alphalist::store;
use rusqlite::params;
use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaxpayerSpouse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taxpayer_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tin1: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tin2: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tin3: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rdo_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub birth_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub citizenship: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub address: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub address2: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zip_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contact_number: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaxpayerProfile {
    pub id: String,
    pub tin1: String,
    pub tin2: String,
    pub tin3: String,
    pub branch_code: String,
    pub rdo_code: String,
    pub taxpayer_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taxpayer_name2: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taxpayer_name3: Option<String>,
    pub address: String,
    pub address2: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub address3: Option<String>,
    pub zip_code: String,
    pub contact_number: String,
    pub category: String,
    pub email: String,
    #[serde(default)]
    pub line_of_business: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trade_name: Option<String>,
    #[serde(default)]
    pub taxpayer_classification: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub taxpayer_type: Option<String>,
    #[serde(default)]
    pub psic_code: String,
    #[serde(default)]
    pub taxpayer_size: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub psoc_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub birth_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub citizenship: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub civil_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spouse: Option<TaxpayerSpouse>,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaxpayerProfileSaveReceipt {
    pub profile: TaxpayerProfile,
    pub path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileStoreError {
    pub message: String,
}

#[tauri::command]
pub async fn save_taxpayer_profile(
    app: tauri::AppHandle,
    profile: TaxpayerProfile,
) -> Result<TaxpayerProfileSaveReceipt, ProfileStoreError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| ProfileStoreError::new(format!("Could not resolve app data: {error}")))?;

    tauri::async_runtime::spawn_blocking(move || save_taxpayer_profile_to_root(&root, profile))
        .await
        .map_err(|error| ProfileStoreError::new(format!("Profile save task failed: {error}")))?
}

#[tauri::command]
pub async fn list_taxpayer_profiles(
    app: tauri::AppHandle,
) -> Result<Vec<TaxpayerProfile>, ProfileStoreError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| ProfileStoreError::new(format!("Could not resolve app data: {error}")))?;

    tauri::async_runtime::spawn_blocking(move || list_taxpayer_profiles_from_root(&root))
        .await
        .map_err(|error| ProfileStoreError::new(format!("Profile load task failed: {error}")))?
}

#[tauri::command]
pub async fn delete_taxpayer_profile(
    app: tauri::AppHandle,
    id: String,
) -> Result<(), ProfileStoreError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| ProfileStoreError::new(format!("Could not resolve app data: {error}")))?;

    tauri::async_runtime::spawn_blocking(move || delete_taxpayer_profile_from_root(&root, &id))
        .await
        .map_err(|error| ProfileStoreError::new(format!("Profile delete task failed: {error}")))?
}

/// Delete only the taxpayer profile. Saved returns and submission history are retained.
pub fn delete_taxpayer_profile_from_root(root: &Path, id: &str) -> Result<(), ProfileStoreError> {
    // Existing SQLite profiles can have different branch code lengths. Use the
    // stored identifier without padding or truncating it.
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(ProfileStoreError::new(
            "Taxpayer profile id must contain only digits.",
        ));
    }

    store::transact(root, |tx| {
        let removed = tx
            .execute("DELETE FROM taxpayer_profile WHERE id=?1", [id])
            .map_err(store::sql_error)?;
        if removed == 0 {
            return Err("Could not delete taxpayer profile: record does not exist".into());
        }
        Ok(())
    })
    .map_err(ProfileStoreError::new)
}

pub fn save_taxpayer_profile_to_root(
    root: &Path,
    mut profile: TaxpayerProfile,
) -> Result<TaxpayerProfileSaveReceipt, ProfileStoreError> {
    normalize_income_details(&mut profile);
    validate_profile(&profile)?;
    store::transact(root, |tx| {
        tx.execute(
            "INSERT OR IGNORE INTO record_store_edits (source) VALUES ('profile/')",
            [],
        )
        .map_err(store::sql_error)?;
        let document = serde_json::to_string(&profile).map_err(|error| error.to_string())?;
        tx.execute(
            "INSERT INTO taxpayer_profile (id,document) VALUES (?1,?2)
            ON CONFLICT(id) DO UPDATE SET document=excluded.document",
            params![profile.id, document],
        )
        .map_err(store::sql_error)?;
        Ok(())
    })
    .map_err(ProfileStoreError::new)?;
    Ok(TaxpayerProfileSaveReceipt {
        profile,
        path: "the TaxMate database".into(),
    })
}

pub fn list_taxpayer_profiles_from_root(
    root: &Path,
) -> Result<Vec<TaxpayerProfile>, ProfileStoreError> {
    let read = || -> Result<Vec<TaxpayerProfile>, String> {
        let mut db = crate::app_data::connect(root)?;
        let tx = db.transaction().map_err(store::sql_error)?;
        if !crate::app_data::has_table(&tx, "taxpayer_profile").map_err(store::sql_error)? {
            return Ok(Vec::new());
        }
        let mut query = tx
            .prepare("SELECT document FROM taxpayer_profile ORDER BY id")
            .map_err(store::sql_error)?;
        let rows = query
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(store::sql_error)?;
        rows.map(|row| {
            serde_json::from_str(&row.map_err(store::sql_error)?).map_err(|e| e.to_string())
        })
        .collect()
    };
    read().map_err(ProfileStoreError::new)
}

pub(crate) fn import_webview_profiles(
    db: &rusqlite::Connection,
    value: &serde_json::Value,
    native_absent: bool,
) -> Result<Option<String>, String> {
    let Some(rows) = value.as_array() else {
        return Ok(Some("Invalid WebView profile list".into()));
    };
    let mut ids = std::collections::HashSet::new();
    for row in rows {
        let profile: TaxpayerProfile = match serde_json::from_value(row.clone()) {
            Ok(profile) => profile,
            Err(error) => return Ok(Some(error.to_string())),
        };
        if profile.id.is_empty() || !ids.insert(profile.id) {
            return Ok(Some("Missing or duplicate WebView taxpayer ID".into()));
        }
    }
    let native_rows: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM taxpayer_profile)
        OR EXISTS(SELECT 1 FROM record_store_edits WHERE source='profile/')",
            [],
            |row| row.get(0),
        )
        .map_err(store::sql_error)?;
    if !native_absent || native_rows {
        return Ok(Some("Existing native profile store retained".into()));
    }
    for row in rows {
        db.execute(
            "INSERT INTO taxpayer_profile (id,document) VALUES (?1,?2)",
            params![row["id"].as_str(), row.to_string()],
        )
        .map_err(store::sql_error)?;
    }
    Ok(None)
}

fn validate_profile(profile: &TaxpayerProfile) -> Result<(), ProfileStoreError> {
    if profile.id.trim().is_empty() {
        return Err(ProfileStoreError::new("Taxpayer profile id is required."));
    }

    if profile.id.contains('/') || profile.id.contains('\\') || profile.id.contains("..") {
        return Err(ProfileStoreError::new(
            "Taxpayer profile id must not include a path.",
        ));
    }

    if !["", "I", "N"].contains(&profile.taxpayer_classification.as_str()) {
        return Err(ProfileStoreError::new(
            "Choose Individual or Non-individual.",
        ));
    }
    if let Some(taxpayer_type) = &profile.taxpayer_type {
        if ![
            "compensation",
            "single-proprietor",
            "professional",
            "mixed-income",
            "estate",
            "trust",
        ]
        .contains(&taxpayer_type.as_str())
        {
            return Err(ProfileStoreError::new("Choose a supported taxpayer type."));
        }
    }
    if let Some(status) = &profile.civil_status {
        if !["Single", "Married", "Separated", "Widowed"].contains(&status.as_str()) {
            return Err(ProfileStoreError::new("Choose a supported civil status."));
        }
    }
    validate_birth_date(profile.birth_date.as_deref(), "taxpayer")?;
    if profile
        .psoc_code
        .as_ref()
        .is_some_and(|code| !is_ascii_digits(code, 4))
    {
        return Err(ProfileStoreError::new("Enter a 4-digit PSOC code."));
    }

    if let Some(spouse) = &profile.spouse {
        validate_birth_date(spouse.birth_date.as_deref(), "spouse")?;
        let tin = [
            spouse.tin1.as_deref().unwrap_or_default(),
            spouse.tin2.as_deref().unwrap_or_default(),
            spouse.tin3.as_deref().unwrap_or_default(),
        ];
        let branch = spouse.branch_code.as_deref().unwrap_or_default();
        if tin.iter().any(|part| !part.is_empty()) || !branch.is_empty() {
            let valid_tin = tin.iter().all(|part| is_ascii_digits(part, 3));
            let valid_branch =
                (3..=5).contains(&branch.len()) && branch.bytes().all(|byte| byte.is_ascii_digit());
            if !valid_tin || !valid_branch {
                return Err(ProfileStoreError::new(
                    "Enter 9 spouse TIN digits and a 3- to 5-digit branch code.",
                ));
            }
            if tin == ["000", "000", "000"] {
                return Err(ProfileStoreError::new("Spouse TIN cannot be all zeros."));
            }
        }
        if spouse
            .zip_code
            .as_ref()
            .is_some_and(|zip| !is_ascii_digits(zip, 4))
        {
            return Err(ProfileStoreError::new("Enter a 4-digit spouse ZIP code."));
        }
    }

    Ok(())
}

fn is_ascii_digits(value: &str, length: usize) -> bool {
    value.len() == length && value.bytes().all(|byte| byte.is_ascii_digit())
}

fn validate_birth_date(value: Option<&str>, person: &str) -> Result<(), ProfileStoreError> {
    if let Some(value) = value {
        let valid = chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d").is_ok_and(|date| {
            date.format("%Y-%m-%d").to_string() == value
                && !value.starts_with("0000-")
                && date <= chrono::Local::now().date_naive()
        });
        if !valid {
            return Err(ProfileStoreError::new(format!(
                "Enter a valid {person} birth date on or before today."
            )));
        }
    }
    Ok(())
}

fn normalize_income_details(profile: &mut TaxpayerProfile) {
    fn trim(field: &mut Option<String>) {
        *field = field.take().and_then(|value| {
            let value = value.trim();
            (!value.is_empty()).then(|| value.to_owned())
        });
    }

    // Keep an explicit empty line so clearing it also clears older drafts.
    for line in [
        &mut profile.taxpayer_name2,
        &mut profile.taxpayer_name3,
        &mut profile.address3,
    ] {
        if let Some(value) = line {
            *value = value.trim().to_owned();
        }
    }
    trim(&mut profile.birth_date);
    trim(&mut profile.trade_name);
    trim(&mut profile.psoc_code);
    trim(&mut profile.citizenship);
    trim(&mut profile.civil_status);
    if profile.taxpayer_classification == "I" {
        trim(&mut profile.taxpayer_type);
    } else {
        profile.taxpayer_type = None;
    }
    if let Some(spouse) = &mut profile.spouse {
        for field in [
            &mut spouse.taxpayer_name,
            &mut spouse.tin1,
            &mut spouse.tin2,
            &mut spouse.tin3,
            &mut spouse.branch_code,
            &mut spouse.rdo_code,
            &mut spouse.birth_date,
            &mut spouse.citizenship,
            &mut spouse.address,
            &mut spouse.address2,
            &mut spouse.zip_code,
            &mut spouse.contact_number,
            &mut spouse.email,
        ] {
            trim(field);
        }
        if let Some(rdo) = &mut spouse.rdo_code {
            rdo.make_ascii_uppercase();
        }
        if *spouse == TaxpayerSpouse::default() {
            profile.spouse = None;
        }
    }
}

impl ProfileStoreError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taxpayer_list_remains_readable_during_a_writer_reservation() {
        let root = tempfile::tempdir().unwrap();
        let profile: TaxpayerProfile = serde_json::from_value(serde_json::json!({
            "id":"00000000100000", "tin1":"000", "tin2":"000", "tin3":"001", "branchCode":"00000",
            "rdoCode":"040", "taxpayerName":"Synthetic Taxpayer", "address":"", "address2":"",
            "zipCode":"", "contactNumber":"", "category":"", "email":""
        }))
        .unwrap();
        assert!(list_taxpayer_profiles_from_root(root.path())
            .unwrap()
            .is_empty());
        let saved = save_taxpayer_profile_to_root(root.path(), profile)
            .unwrap()
            .profile;
        let writer = crate::app_data::connect(root.path()).unwrap();
        writer
            .execute_batch("BEGIN IMMEDIATE; DELETE FROM taxpayer_profile")
            .unwrap();

        assert_eq!(
            list_taxpayer_profiles_from_root(root.path()).unwrap(),
            vec![saved]
        );
    }
}

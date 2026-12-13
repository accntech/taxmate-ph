//! Record adapters for manually saved TINs and VAT Relief listings.
use crate::{alphalist::store, app_data};
use rusqlite::Connection;
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, BTreeSet};

const INVALID: &str = "Invalid or unsupported suite sync record.";
const HELD: &str = "The local workspace needs review before this record can be applied.";
const MAX_LISTING_BYTES: usize = 2 * 1024 * 1024;
const OWNER_FIELDS: &[(&str, usize)] = &[
    ("registered", 50),
    ("last", 30),
    ("first", 30),
    ("middle", 30),
    ("trade", 50),
    ("address1", 92),
    ("address2", 74),
];
const ROW_NAMES: &[(&str, usize)] = &[
    ("registered", 50),
    ("last", 30),
    ("first", 30),
    ("middle", 30),
];
const ROW_ADDRESS: &[(&str, usize)] = &[("address1", 30), ("address2", 30)];
const TIN_FIELDS: &[(&str, usize)] = &[
    ("name", 500),
    ("lastName", 500),
    ("firstName", 500),
    ("middleName", 500),
    ("address", 500),
    ("address2", 500),
    ("birthDate", 10),
];

#[derive(Clone, Copy)]
enum Key<'a> {
    Tin(&'a str, &'a str),
    ReliefOwner(&'a str, &'a str),
    ReliefListing(&'a str, &'a str, &'a str, &'a str),
}

impl<'a> Key<'a> {
    fn parse(key: &'a str) -> Result<Self, String> {
        let parts: Vec<_> = key.splitn(7, ':').collect();
        match parts.as_slice() {
            ["suite", "tin", tin, branch] if valid_tin(tin) && digits(branch, 5) => {
                Ok(Self::Tin(tin, branch))
            }
            ["suite", "relief-owner", tin, branch] if valid_tin(tin) && valid_branch(branch) => {
                Ok(Self::ReliefOwner(tin, branch))
            }
            ["suite", "relief", tin, branch, month, kind]
                if valid_tin(tin)
                    && valid_branch(branch)
                    && valid_month(month)
                    && matches!(*kind, "S" | "P" | "I" | "V") =>
            {
                Ok(Self::ReliefListing(tin, branch, month, kind))
            }
            _ => Err(INVALID.into()),
        }
    }

    fn source(self) -> &'static str {
        match self {
            Self::Tin(..) => store::TIN,
            Self::ReliefOwner(..) | Self::ReliefListing(..) => store::RELIEF,
        }
    }
}

fn digits(text: &str, width: usize) -> bool {
    text.len() == width && text.bytes().all(|b| b.is_ascii_digit())
}

fn valid_tin(tin: &str) -> bool {
    digits(tin, 9) && tin != "000000000"
}

fn valid_branch(branch: &str) -> bool {
    branch == "-" || digits(branch, 5)
}

fn valid_month(month: &str) -> bool {
    month.split_once('-').is_some_and(|(year, month)| {
        digits(year, 4)
            && ("1900"..="2199").contains(&year)
            && digits(month, 2)
            && ("01"..="12").contains(&month)
    })
}

fn branch(value: &Value) -> Option<String> {
    match value.get("branch") {
        None => Some("-".into()),
        Some(Value::String(s)) if (3..=5).contains(&s.len()) && digits(s, s.len()) => {
            Some(format!("{s:0>5}"))
        }
        _ => None,
    }
}

fn relief_identity(owner: &Value) -> Option<(&str, String)> {
    let tin = owner["tin"].as_str().filter(|tin| valid_tin(tin))?;
    Some((tin, branch(owner)?))
}

fn text_fields(value: &Value, fields: &[(&str, usize)]) -> bool {
    fields.iter().all(|(name, max)| {
        value[*name]
            .as_str()
            .is_some_and(|s| s.encode_utf16().count() <= *max && !s.chars().any(char::is_control))
    })
}

fn has_name(value: &Value, keys: &[&str]) -> bool {
    keys.iter()
        .any(|key| value[*key].as_str().is_some_and(|s| !s.trim().is_empty()))
}

fn only(value: &Value, allowed: impl Fn(&str) -> bool) -> bool {
    value
        .as_object()
        .is_some_and(|m| m.keys().all(|key| allowed(key)))
}

fn name_in(fields: &[(&str, usize)], key: &str) -> bool {
    fields.iter().any(|(name, _)| *name == key)
}

fn amount(value: &Value) -> bool {
    // Ordinary VAT Relief saves normalize amounts to exactly two decimals.
    value.as_str().is_some_and(|text| {
        let unsigned = text.strip_prefix('-').unwrap_or(text);
        unsigned.split_once('.').is_some_and(|(whole, hundredths)| {
            (1..=11).contains(&whole.len()) && digits(whole, whole.len()) && digits(hundredths, 2)
        })
    })
}

pub(super) fn optional_date(value: &Value) -> bool {
    value.as_str().is_some_and(|text| {
        text.is_empty()
            || text.len() == 10
                && chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d")
                    .is_ok_and(|date| date.format("%Y-%m-%d").to_string() == text)
    })
}

fn valid_relief_row(kind: &str, owner_tin: &str, row: &Value) -> bool {
    let Some(id) = row["id"].as_str() else {
        return false;
    };
    if id.len() != 36 || uuid::Uuid::parse_str(id).is_err() {
        return false;
    }
    let required_text: &[(&str, usize)] = match kind {
        "I" => &[
            ("entry", 10),
            ("registered", 50),
            ("country", 30),
            ("receipt", 15),
        ],
        "V" => &[("country", 30), ("nature", 30), ("receipt", 10)],
        _ => &[],
    };
    let money: &[&str] = match kind {
        "S" => &["exempt", "zero", "taxable", "vat"],
        "P" => &["exempt", "zero", "services", "capital", "goods", "vat"],
        "I" => &["dutiable", "charges", "exempt", "taxable", "vat"],
        "V" => &["taxable", "vat"],
        _ => return false,
    };
    let dates: &[&str] = match kind {
        "I" => &["assessment", "imported", "paid"],
        "V" => &["from", "to", "paid"],
        _ => &[],
    };
    let local_counterparty = matches!(kind, "S" | "P");
    let named_person = kind != "I";
    if !only(row, |key| {
        key == "id"
            || name_in(required_text, key)
            || money.contains(&key)
            || dates.contains(&key)
            || (named_person && name_in(ROW_NAMES, key))
            || (local_counterparty
                && (name_in(ROW_ADDRESS, key) || matches!(key, "tin" | "branch")))
    }) || !text_fields(row, required_text)
        || (named_person && !text_fields(row, ROW_NAMES))
        || !has_name(row, &["registered", "first", "last", "middle"])
        || money.iter().any(|k| !amount(&row[*k]))
        || dates.iter().any(|k| !optional_date(&row[*k]))
    {
        return false;
    }
    if local_counterparty {
        let Some(tin) = row["tin"].as_str() else {
            return false;
        };
        return text_fields(row, ROW_ADDRESS)
            && ((kind == "S" && tin.is_empty()) || (digits(tin, 9) && tin != owner_tin))
            && row.get("branch").is_none_or(|branch| {
                !tin.is_empty() && branch.as_str().is_some_and(|branch| digits(branch, 5))
            });
    }
    let populated = |field: &str| row[field].as_str().is_some_and(|s| !s.is_empty());
    let vat_paid = row["vat"]
        .as_str()
        .is_some_and(|v| v.bytes().any(|byte| matches!(byte, b'1'..=b'9')));
    let required: &[&str] = if kind == "I" {
        &["entry", "country", "assessment", "imported"]
    } else {
        &["country", "from", "to", "nature"]
    };
    required.iter().all(|k| populated(k))
        && (kind != "V" || row["from"].as_str() <= row["to"].as_str())
        && (!vat_paid || (populated("receipt") && populated("paid")))
}

pub(super) fn validate(key: &str, value: &Value) -> Result<(), String> {
    let scope = Key::parse(key)?;
    let okay = match scope {
        Key::Tin(tin, branch) => {
            only(value, |k| {
                matches!(k, "id" | "tin" | "branch" | "sources") || name_in(TIN_FIELDS, k)
            }) && value["id"] == format!("{tin}:{branch}")
                && value["tin"] == tin
                && value["branch"] == branch
                && value["sources"] == json!(["TIN Library"])
                && text_fields(value, TIN_FIELDS)
                && has_name(value, &["name", "firstName", "lastName", "middleName"])
        }
        Key::ReliefOwner(tin, branch) => {
            let branch_ok = if branch == "-" {
                value.get("branch").is_none()
            } else {
                value["branch"] == branch
            };
            only(value, |k| {
                matches!(k, "tin" | "branch" | "rdo" | "start") || name_in(OWNER_FIELDS, k)
            }) && value["tin"] == tin
                && branch_ok
                && text_fields(value, OWNER_FIELDS)
                && has_name(value, &["registered", "first", "last", "middle"])
                && value["address1"].as_str().is_some_and(|s| !s.is_empty())
                && value["start"].as_str().is_some_and(|s| {
                    s.parse::<u8>()
                        .ok()
                        .is_some_and(|n| (1..=12).contains(&n) && n.to_string() == s)
                })
                && value["rdo"].as_str().is_some_and(|s| {
                    matches!(s, "113A" | "113B")
                        || (s.len() == 3
                            && s.as_bytes()[..2].iter().all(u8::is_ascii_digit)
                            && s.as_bytes()[2].is_ascii_alphanumeric()
                            && !s.as_bytes()[2].is_ascii_lowercase())
                })
        }
        Key::ReliefListing(tin, _, _, kind) => {
            only(value, |k| {
                matches!(k, "rows" | "archived" | "noncreditable")
            }) && value["archived"].is_boolean()
                && amount(&value["noncreditable"])
                && value.to_string().len() <= MAX_LISTING_BYTES
                && value["rows"].as_array().is_some_and(|rows| {
                    let mut ids = BTreeSet::new();
                    rows.iter().all(|row| {
                        valid_relief_row(kind, tin, row) && ids.insert(row["id"].as_str())
                    })
                })
        }
    };
    if okay {
        Ok(())
    } else {
        Err(INVALID.into())
    }
}

pub(super) fn owner_key_for(key: &str) -> Option<String> {
    if let Ok(Key::ReliefListing(tin, branch, ..)) = Key::parse(key) {
        Some(format!("suite:relief-owner:{tin}:{branch}"))
    } else {
        None
    }
}

pub(super) fn title(key: &str) -> Option<String> {
    match Key::parse(key).ok()? {
        Key::Tin(tin, branch) => Some(format!("TIN Library • {tin} • Branch {branch}")),
        Key::ReliefOwner(tin, branch) => {
            Some(format!("VAT Relief taxpayer • {tin} • Branch {branch}"))
        }
        Key::ReliefListing(tin, _, month, kind) => {
            let label = match kind {
                "S" => "Sales",
                "P" => "Purchases",
                "I" => "Importations",
                "V" => "Nonresident services",
                _ => return None,
            };
            Some(format!("VAT Relief • {label} • {tin} • {month}"))
        }
    }
}

pub(super) fn setup(db: &Connection) -> Result<(), String> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS suite_snapshot(source TEXT PRIMARY KEY, document TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS record_import (
             source TEXT PRIMARY KEY, disposition TEXT NOT NULL,
             sha256 TEXT, recovery_bytes BLOB, detail TEXT
         );",
    )
    .map_err(store::sql_error)
}

fn empty(source: &str) -> Value {
    if source == store::TIN {
        json!([])
    } else {
        json!({"version":1,"owners":[],"months":{}})
    }
}

fn workspace(db: &Connection, source: &str) -> Result<Value, String> {
    if !app_data::has_table(db, "suite_snapshot").map_err(store::sql_error)? {
        return Ok(empty(source));
    }
    let data = store::load(db, source)?.unwrap_or_else(|| empty(source));
    let valid = if source == store::TIN {
        data.is_array()
    } else {
        data["version"] == 1 && data["owners"].is_array() && data["months"].is_object()
    };
    if valid {
        Ok(data)
    } else {
        Err(HELD.into())
    }
}

fn owner_by_identity<'a>(
    data: &'a Value,
    tin: &str,
    branch: &str,
) -> Result<Option<&'a Value>, String> {
    let owners = data["owners"].as_array().ok_or(INVALID)?;
    // A legacy owner with no branch may refer to any branch of its TIN. A
    // recipient with a known branch may not substitute its own configuration.
    let mut possible = owners.iter().filter(|owner| {
        relief_identity(owner).is_some_and(|(stored_tin, stored_branch)| {
            stored_tin == tin && (branch == "-" || stored_branch == "-" || stored_branch == branch)
        })
    });
    let Some(owner) = possible.next() else {
        return Ok(None);
    };
    if possible.next().is_some() || relief_identity(owner).is_none_or(|(_, code)| code != branch) {
        return Err(HELD.into());
    }
    let id = owner["id"]
        .as_str()
        .filter(|&id| valid_owner_id(id))
        .ok_or(HELD)?;
    if owners.iter().filter(|other| other["id"] == id).count() != 1 {
        return Err(HELD.into());
    }
    Ok(Some(owner))
}

fn valid_owner_id(id: &str) -> bool {
    (1..=100).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn portable_owner(owner: &Value) -> Value {
    let mut copy = owner.clone();
    if let Some(fields) = copy.as_object_mut() {
        fields.remove("id");
        if let Some(branch) = branch(owner).filter(|v| v != "-") {
            fields.insert("branch".into(), json!(branch));
        }
    }
    copy
}

fn find_tin<'a>(data: &'a Value, tin: &str, branch: &str) -> Result<Option<&'a Value>, String> {
    let expected_id = format!("{tin}:{branch}");
    let mut possible = data.as_array().ok_or(HELD)?.iter().filter(|entry| {
        entry["id"] == expected_id
            || entry["tin"] == tin && self::branch(entry).as_deref() == Some(branch)
    });
    let found = possible.next();
    if possible.next().is_some() {
        return Err(HELD.into());
    }
    Ok(found)
}

pub(super) fn snapshot(db: &Connection) -> Result<BTreeMap<String, Value>, String> {
    let mut result = BTreeMap::new();
    if let Ok(data) = workspace(db, store::TIN) {
        let mut identities = BTreeMap::<String, Option<&Value>>::new();
        let mut id_counts = BTreeMap::<&str, usize>::new();
        for entry in data.as_array().ok_or(HELD)? {
            if let Some(id) = entry["id"].as_str() {
                *id_counts.entry(id).or_default() += 1;
            }
            let (Some(tin), Some(branch)) = (entry["tin"].as_str(), branch(entry)) else {
                continue;
            };
            let key = format!("suite:tin:{tin}:{branch}");
            identities
                .entry(key)
                .and_modify(|existing| *existing = None)
                .or_insert(Some(entry));
        }
        for (key, entry) in identities
            .into_iter()
            .filter_map(|(key, entry)| entry.map(|entry| (key, entry)))
        {
            if validate(&key, entry).is_ok()
                && entry["id"]
                    .as_str()
                    .is_some_and(|id| id_counts.get(id) == Some(&1))
            {
                result.insert(key, entry.clone());
            }
        }
    }
    if let Ok(data) = workspace(db, store::RELIEF) {
        let months = data["months"].as_object().ok_or(HELD)?;
        let mut listings_by_owner = BTreeMap::<&str, Vec<(&str, &Value)>>::new();
        for (local_key, listing) in months {
            if let Some((owner_id, period_and_kind)) = local_key.split_once(':') {
                listings_by_owner
                    .entry(owner_id)
                    .or_default()
                    .push((period_and_kind, listing));
            }
        }
        for owner in data["owners"].as_array().ok_or(HELD)? {
            let Some((tin, branch)) = relief_identity(owner) else {
                continue;
            };
            if !matches!(owner_by_identity(&data, tin, &branch), Ok(Some(_))) {
                continue;
            }
            let Some(id) = owner["id"].as_str() else {
                continue;
            };
            let owner_key = format!("suite:relief-owner:{tin}:{branch}");
            let portable = portable_owner(owner);
            if validate(&owner_key, &portable).is_err() {
                continue;
            }
            result.insert(owner_key, portable);
            for (period_and_kind, listing) in listings_by_owner.get(id).into_iter().flatten() {
                let Some((month, kind)) = period_and_kind.split_once(':') else {
                    continue;
                };
                let key = format!("suite:relief:{tin}:{branch}:{month}:{kind}");
                if validate(&key, listing).is_ok() {
                    result.insert(key, (*listing).clone());
                }
            }
        }
    }
    Ok(result)
}

pub(super) fn protected(db: &Connection, key: &str) -> Result<bool, String> {
    let scope = Key::parse(key)?;
    let Ok(data) = workspace(db, scope.source()) else {
        return Ok(true);
    };
    match scope {
        Key::Tin(tin, branch) => Ok(match find_tin(&data, tin, branch) {
            Ok(None) => false,
            Ok(Some(local)) => validate(key, local).is_err(),
            Err(_) => true,
        }),
        Key::ReliefOwner(tin, branch) => Ok(match owner_by_identity(&data, tin, branch) {
            Ok(None) => false,
            Ok(Some(owner)) => validate(key, &portable_owner(owner)).is_err(),
            Err(_) => true,
        }),
        Key::ReliefListing(tin, branch, month, kind) => {
            match owner_by_identity(&data, tin, branch) {
                Ok(Some(owner)) => {
                    let owner_key = format!("suite:relief-owner:{tin}:{branch}");
                    if validate(&owner_key, &portable_owner(owner)).is_err() {
                        return Ok(true);
                    }
                    let local_key = format!("{}:{month}:{kind}", owner["id"].as_str().ok_or(HELD)?);
                    Ok(data["months"]
                        .get(local_key)
                        .is_some_and(|listing| validate(key, listing).is_err()))
                }
                Err(_) => Ok(true),
                Ok(None) => {
                    // A malformed legacy owner can leave a listing that cannot
                    // be mapped safely. Keep any observed sync revision.
                    Ok(data["months"]
                        .as_object()
                        .ok_or(HELD)?
                        .keys()
                        .any(|local_key| {
                            local_key.ends_with(&format!(":{month}:{kind}"))
                                && local_key.split_once(':').is_some_and(|(id, _)| {
                                    !data["owners"].as_array().is_some_and(|owners| {
                                        owners.iter().any(|owner| {
                                            owner["id"] == id && relief_identity(owner).is_some()
                                        })
                                    })
                                })
                        }))
                }
            }
        }
    }
}

pub(super) fn ready(db: &Connection, key: &str, value: Option<&Value>) -> Result<bool, String> {
    if protected(db, key)? {
        return Ok(false);
    }
    let scope = Key::parse(key)?;
    match scope {
        Key::Tin(..) => Ok(true),
        Key::ReliefOwner(tin, branch) if value.is_none() => {
            let data = workspace(db, scope.source())?;
            let Some(owner) = owner_by_identity(&data, tin, branch)? else {
                return Ok(true);
            };
            let prefix = format!("{}:", owner["id"].as_str().ok_or(HELD)?);
            Ok(!data["months"]
                .as_object()
                .ok_or(HELD)?
                .keys()
                .any(|key| key.starts_with(&prefix)))
        }
        Key::ReliefOwner(..) => Ok(true),
        Key::ReliefListing(tin, branch, ..) if value.is_some() => {
            let data = workspace(db, scope.source())?;
            Ok(owner_by_identity(&data, tin, branch)?.is_some())
        }
        Key::ReliefListing(..) => Ok(true),
    }
}

fn replace_array_record(
    records: &mut Vec<Value>,
    position: Option<usize>,
    replacement: Option<Value>,
) {
    match (position, replacement) {
        (Some(n), Some(new)) => records[n] = new,
        (Some(n), None) => {
            records.remove(n);
        }
        (None, Some(new)) => records.push(new),
        (None, None) => {}
    }
}

pub(super) fn apply(db: &Connection, key: &str, value: Option<&Value>) -> Result<(), String> {
    let scope = Key::parse(key)?;
    if let Some(value) = value {
        validate(key, value)?;
    }
    if !ready(db, key, value)? {
        return Err(HELD.into());
    }
    setup(db)?;
    let mut data = workspace(db, scope.source())?;
    let original = data.clone();
    match scope {
        Key::Tin(tin, branch) => {
            let id = format!("{tin}:{branch}");
            let records = data.as_array_mut().ok_or(HELD)?;
            let position = records.iter().position(|row| row["id"] == id);
            replace_array_record(records, position, value.cloned());
        }
        Key::ReliefOwner(tin, branch) => {
            let mut id = owner_by_identity(&data, tin, branch)?
                .and_then(|v| v["id"].as_str())
                .map(str::to_owned);
            let owners = data["owners"].as_array_mut().ok_or(HELD)?;
            if id.is_none() && value.is_some() {
                let proposed = if branch == "-" {
                    format!("relief-{tin}")
                } else {
                    format!("{tin}{branch}")
                };
                // The local ID space includes legacy taxpayer links. Do not
                // attach an incoming listing to an unrelated ID.
                if owners.iter().any(|owner| owner["id"] == proposed) {
                    return Err(HELD.into());
                }
                id = Some(proposed);
            }
            if let Some(id) = id {
                let position = owners.iter().position(|row| row["id"] == id);
                let replacement = value.cloned().map(|mut row| {
                    if let Some(Value::String(local_branch)) =
                        position.and_then(|n| owners[n].get("branch"))
                    {
                        row["branch"] = json!(local_branch);
                    }
                    row["id"] = json!(id);
                    row
                });
                replace_array_record(owners, position, replacement);
            }
        }
        Key::ReliefListing(tin, branch, month, kind) => {
            if let Some(owner) = owner_by_identity(&data, tin, branch)? {
                let local_key = format!("{}:{month}:{kind}", owner["id"].as_str().ok_or(HELD)?);
                let months: &mut Map<String, Value> = data["months"].as_object_mut().ok_or(HELD)?;
                if let Some(listing) = value {
                    months.insert(local_key, listing.clone());
                } else {
                    months.remove(&local_key);
                }
            }
        }
    }
    if data != original {
        store::save(db, scope.source(), &data)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn database() -> Connection {
        Connection::open_in_memory().unwrap()
    }

    fn tin(tin: &str, name: &str) -> Value {
        json!({
            "id":format!("{tin}:00000"),"tin":tin,"branch":"00000",
            "name":name,"lastName":"","firstName":"","middleName":"","address":"","address2":"",
            "birthDate":"","sources":["TIN Library"]
        })
    }

    fn owner() -> Value {
        json!({
            "tin":"123456789","branch":"00000","registered":"Sample taxpayer","last":"",
            "first":"","middle":"","trade":"","address1":"Sample address","address2":"",
            "rdo":"040","start":"1"
        })
    }

    fn month() -> Value {
        json!({"rows":[{
            "id":"eae4dd33-e37e-4468-8a5a-cb6a4087c081","tin":"222233333","registered":"Sample buyer",
            "last":"","first":"","middle":"","address1":"","address2":"","exempt":"0.00",
            "zero":"0.00","taxable":"100.00","vat":"12.00"
        }],"archived":false,"noncreditable":"0.00"})
    }

    #[test]
    fn tin_row_updates_and_deletes_preserve_unrelated_entries() {
        let db = database();
        let a = tin("123456789", "A");
        let b = tin("987654321", "B");
        apply(&db, "suite:tin:123456789:00000", Some(&a)).unwrap();
        apply(&db, "suite:tin:987654321:00000", Some(&b)).unwrap();
        apply(&db, "suite:tin:123456789:00000", Some(&a)).unwrap();
        apply(&db, "suite:tin:123456789:00000", None).unwrap();
        assert_eq!(
            snapshot(&db).unwrap(),
            BTreeMap::from([("suite:tin:987654321:00000".into(), b)])
        );
    }

    #[test]
    fn relief_defers_a_listing_until_its_owner_and_protects_dependent_records() {
        let db = database();
        let owner_key = "suite:relief-owner:123456789:00000";
        let listing_key = "suite:relief:123456789:00000:2026-11:S";
        assert!(!ready(&db, listing_key, Some(&month())).unwrap());
        apply(&db, owner_key, Some(&owner())).unwrap();
        assert!(ready(&db, listing_key, Some(&month())).unwrap());
        assert_eq!(owner_key_for(listing_key).as_deref(), Some(owner_key));
        apply(&db, listing_key, Some(&month())).unwrap();
        assert!(!ready(&db, owner_key, None).unwrap());
        assert_eq!(snapshot(&db).unwrap()[listing_key], month());
        apply(&db, listing_key, None).unwrap();
        apply(&db, owner_key, None).unwrap();
        assert!(snapshot(&db).unwrap().is_empty());
    }

    #[test]
    fn rejects_extra_fields_unknown_sources_and_mismatched_keys() {
        let mut record = tin("123456789", "Sample");
        assert!(validate("suite:tin:987654321:00000", &record).is_err());
        record["sources"] = json!(["Alphalist"]);
        assert!(validate("suite:tin:123456789:00000", &record).is_err());
        record = month();
        record["rows"][0]["path"] = json!("/temporary/upload");
        assert!(validate("suite:relief:123456789:00000:2026-11:S", &record).is_err());
    }

    #[test]
    fn relief_upserts_use_the_existing_owner_id() {
        let db = database();
        setup(&db).unwrap();
        let mut local_owner = owner();
        local_owner["id"] = json!("local-id");
        store::save(
            &db,
            store::RELIEF,
            &json!({
                "version":1,"owners":[local_owner],"months":{"local-id:2026-11:S":month()}
            }),
        )
        .unwrap();
        let mut archived = month();
        archived["archived"] = json!(true);
        apply(
            &db,
            "suite:relief:123456789:00000:2026-11:S",
            Some(&archived),
        )
        .unwrap();
        let workspace = store::load(&db, store::RELIEF).unwrap().unwrap();
        assert_eq!(workspace["owners"][0]["id"], "local-id");
        assert_eq!(workspace["months"]["local-id:2026-11:S"], archived);
        assert_eq!(workspace["months"].as_object().unwrap().len(), 1);
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use crate::device_sync::sync;

    fn saved_entry(name: &str) -> Value {
        json!({
            "id":"123456789:00000","tin":"123456789","branch":"00000",
            "name":name,"lastName":"","firstName":"","middleName":"","address":"","address2":"",
            "birthDate":"","sources":["TIN Library"]
        })
    }

    fn save_tins(db: &mut Connection, value: &Value) {
        let tx = db.transaction().unwrap();
        let baseline =
            serde_json::to_value(store::load_versioned(&tx, store::TIN).unwrap()).unwrap();
        store::save_versioned(
            &tx,
            store::TIN,
            value,
            baseline["revision"].as_str().unwrap(),
        )
        .unwrap();
        tx.commit().unwrap();
    }

    #[test]
    fn versioned_save_captures_only_committed_eligible_tin_changes() {
        let mut db = Connection::open_in_memory().unwrap();
        setup(&db).unwrap();
        sync::init(&db).unwrap();
        let count = |db: &Connection| {
            db.query_row(
                "SELECT count(*) FROM sync_log WHERE key='suite:tin:123456789:00000'",
                [],
                |row| row.get::<_, usize>(0),
            )
            .unwrap()
        };
        assert_eq!(count(&db), 0);
        save_tins(&mut db, &json!([saved_entry("Sample A")]));
        assert_eq!(count(&db), 1);

        let tx = db.transaction().unwrap();
        let baseline =
            serde_json::to_value(store::load_versioned(&tx, store::TIN).unwrap()).unwrap();
        store::save_versioned(
            &tx,
            store::TIN,
            &json!([saved_entry("Never committed")]),
            baseline["revision"].as_str().unwrap(),
        )
        .unwrap();
        tx.rollback().unwrap();
        assert_eq!(count(&db), 1);
        assert_eq!(
            snapshot(&db).unwrap()["suite:tin:123456789:00000"],
            saved_entry("Sample A")
        );

        let mut unsupported = saved_entry("Saved locally");
        unsupported["unknownExtension"] = json!("kept");
        save_tins(&mut db, &json!([unsupported]));
        assert!(protected(&db, "suite:tin:123456789:00000").unwrap());
        assert!(snapshot(&db).unwrap().is_empty());
        assert_eq!(count(&db), 1);
    }

    #[test]
    fn corrupt_source_blocks_sync_changes_without_affecting_other_suites() {
        let db = Connection::open_in_memory().unwrap();
        setup(&db).unwrap();
        db.execute(
            "INSERT INTO suite_snapshot VALUES (?1,'not json')",
            [store::RELIEF],
        )
        .unwrap();
        apply(
            &db,
            "suite:tin:123456789:00000",
            Some(&saved_entry("Sample")),
        )
        .unwrap();
        assert!(snapshot(&db)
            .unwrap()
            .contains_key("suite:tin:123456789:00000"));
        assert!(protected(&db, "suite:relief:123456789:00000:2026-11:S").unwrap());
    }
}

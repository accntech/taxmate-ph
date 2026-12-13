//! Portable counterpart of the v1 filing checklist schema in filing-checklist.ts.
//! Keep the complete ordered checklist together so concurrent edits go to copy review.
use super::suite::optional_date;
use serde_json::Value;
use std::collections::BTreeSet;

pub(super) fn valid(data: &Value) -> bool {
    let Some(years) = data["years"].as_object() else {
        return false;
    };
    if data["version"] != 1 || !has_two_fields(data) {
        return false;
    }
    for (year, rows) in years {
        let Some(rows) = rows.as_array() else {
            return false;
        };
        if year.len() != 4 || !year.bytes().all(|b| b.is_ascii_digit()) {
            return false;
        }
        let mut codes = BTreeSet::new();
        for row in rows {
            let (Some(code), Some(months)) = (row["code"].as_str(), row["months"].as_object())
            else {
                return false;
            };
            if !has_two_fields(row)
                || code.is_empty()
                || code.trim() != code
                || !codes.insert(code.to_lowercase())
                || !months
                    .iter()
                    .all(|(month, dates)| valid_dates(year, month, dates))
            {
                return false;
            }
        }
    }
    true
}

// Each object with named fields in v1 has exactly two. Reject extensions
// rather than forwarding unknown data to another device.
fn has_two_fields(value: &Value) -> bool {
    value.as_object().is_some_and(|fields| fields.len() == 2)
}

fn valid_dates(year: &str, month: &str, dates: &Value) -> bool {
    let Ok(number @ 1..=12) = month.parse::<u8>() else {
        return false;
    };
    month == number.to_string()
        && has_two_fields(dates)
        && optional_date(&dates["submitted"])
        && optional_date(&dates["deadline"])
        && dates["deadline"].as_str().is_some_and(|date| {
            date.is_empty() || date.starts_with(&format!("{year}-{number:02}-"))
        })
}

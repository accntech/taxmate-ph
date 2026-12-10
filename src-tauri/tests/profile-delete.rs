use std::fs;

use taxmate_ph_lib::profile_store::{
    delete_taxpayer_profile_from_root, list_taxpayer_profiles_from_root,
    save_taxpayer_profile_to_root,
};

#[test]
fn deletes_only_the_selected_sqlite_profile_and_preserves_returns() {
    for (id, branch) in [
        ("123456789000", "000"),
        ("1234567890000", "0000"),
        ("12345678900000", "00000"),
        ("legacy-profile", "00000"),
    ] {
        let root = tempfile::tempdir().unwrap();
        let returns = root.path().join("savefile");
        fs::create_dir_all(&returns).unwrap();
        let saved_return = returns.join(format!("{id}-1601EQ-2026Q1.xml"));
        fs::write(&saved_return, "keep saved return").unwrap();

        for (profile_id, branch) in [(id, branch), ("9876543210000", "0000")] {
            let profile = serde_json::from_value(serde_json::json!({
                "id": profile_id, "tin1": "123", "tin2": "456", "tin3": "789",
                "branchCode": branch, "rdoCode": "040", "taxpayerName": "Example",
                "address": "", "address2": "", "zipCode": "", "contactNumber": "",
                "category": "", "email": ""
            }))
            .unwrap();
            save_taxpayer_profile_to_root(root.path(), profile).unwrap();
        }

        delete_taxpayer_profile_from_root(root.path(), id).unwrap();

        let remaining = list_taxpayer_profiles_from_root(root.path()).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, "9876543210000");
        assert_eq!(
            fs::read_to_string(saved_return).unwrap(),
            "keep saved return"
        );
    }
}

#[test]
fn unmatched_identifiers_cannot_remove_files() {
    let root = tempfile::tempdir().unwrap();
    let outside = root.path().join("1234567890000.xml");
    fs::write(&outside, "keep").unwrap();
    for id in [
        "",
        "../1234567890000",
        "..\\1234567890000",
        "/1234567890000",
        "..",
        "1234567890000.xml",
        " 1234567890000",
        "1234567890000 ",
        "１２３４５６７８９００００",
        "123456789000a",
    ] {
        let error = delete_taxpayer_profile_from_root(root.path(), id).unwrap_err();
        assert!(
            error.message.contains("required") || error.message.contains("does not exist"),
            "{}",
            error.message
        );
    }
    assert_eq!(fs::read_to_string(outside).unwrap(), "keep");
}

#[test]
fn reports_missing_profile_without_claiming_success() {
    let root = tempfile::tempdir().unwrap();
    let error = delete_taxpayer_profile_from_root(root.path(), "1234567890000").unwrap_err();
    assert!(error.message.contains("Could not delete taxpayer profile"));
}

use std::{
    fs,
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    sync::mpsc,
    time::Duration,
};

use aes::{
    cipher::{generic_array::GenericArray, BlockEncrypt, KeyInit},
    Aes256,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use taxmate_ph_lib::submission::{
    build_dispatcher_url, build_sftp_upload_plan, decrypt_dispatcher_secret,
    decrypt_native_return_copy, email_file_name, encrypt_native_return_copy,
    parse_dispatcher_response, run_submission, run_submission_with_passwords,
    test_dispatcher_connection, update_final_flag, DispatcherConnection, DispatcherSettings,
    SubmissionMode, SubmissionRequest, SubmissionStatus,
};
use pbkdf2::pbkdf2_hmac;
use sha1::Sha1;

const FIXTURE_DISPATCHER_PASSWORD: &str = "test-dispatcher-password";
const FIXTURE_RETURN_COPY_PASSWORD: &str = "test-return-copy-password";

#[test]
fn email_file_name_matches_legacy_hash_format() {
    let file_name = email_file_name("1234567890000-1601EQ-2026Q1.xml", "payer@example.com")
        .expect("valid email file name");

    assert_eq!(
        file_name,
        "1234567890000-1601EQ-2026Q1#payer@example.com#.xml"
    );
}

#[test]
fn email_file_name_rejects_path_like_values() {
    assert!(email_file_name("../return.xml", "payer@example.com").is_err());
    assert!(email_file_name("return.xml", "bad#payer@example.com").is_err());
}

#[test]
fn update_final_flag_rewrites_existing_legacy_record() {
    let xml = "<?xml version='1.0'?><div>txtFinalFlag=0txtFinalFlag=</div><div>x=1x=</div>";

    assert_eq!(
        update_final_flag(xml, "2"),
        "<?xml version='1.0'?><div>txtFinalFlag=2txtFinalFlag=</div><div>x=1x=</div>"
    );
}

#[test]
fn update_final_flag_does_not_rewrite_marker_text_inside_taxpayer_values() {
    let xml = "<div>name=ACME txtFinalFlag=0txtFinalFlag= INCname=</div> <div>txtFinalFlag=0txtFinalFlag=</div>";
    assert_eq!(update_final_flag(xml, "2"), "<div>name=ACME txtFinalFlag=0txtFinalFlag= INCname=</div> <div>txtFinalFlag=2txtFinalFlag=</div>");
}

#[test]
fn build_dispatcher_url_uses_legacy_query_shape() {
    let url = build_dispatcher_url(
        "https://dispatcher.example.invalid/",
        "123456789",
        "1601EQ",
        "7.9.6.0",
    )
    .expect("dispatcher URL");

    assert_eq!(
        url.as_str(),
        "https://dispatcher.example.invalid/tinDispatcherSFTP.php?t=123456789&f=1601EQ&v=7.9.6.0"
    );
}

#[test]
fn connection_test_only_sends_queryless_heads_to_configured_dispatchers() {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = server.local_addr().unwrap();
    let (requests, received) = mpsc::channel();
    let worker = std::thread::spawn(move || {
        for (response, stream) in [
            "302 Found\r\nLocation: /redirect-must-not-be-followed",
            "404 Not Found",
            "200 OK",
        ]
        .into_iter()
        .zip(server.incoming())
        {
            let mut stream = stream.unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut reader = BufReader::new(&stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            requests.send(line).unwrap();
            loop {
                let mut header = String::new();
                let read = reader.read_line(&mut header).unwrap();
                if read == 0 || header == "\r\n" {
                    break;
                }
            }
            write!(
                stream,
                "HTTP/1.1 {response}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            )
            .unwrap();
        }
    });
    let primary = format!("http://{address}/primary");
    let backup = format!("http://{address}/backup/");
    let results =
        tauri::async_runtime::block_on(test_dispatcher_connection(primary.clone(), backup))
            .unwrap();
    assert_eq!(results.primary, DispatcherConnection::Http { status: 302 });
    assert_eq!(
        results.backup,
        Some(DispatcherConnection::Http { status: 404 })
    );

    let results =
        tauri::async_runtime::block_on(test_dispatcher_connection(primary, " ".into())).unwrap();
    assert_eq!(results.primary, DispatcherConnection::Http { status: 200 });
    assert_eq!(results.backup, None);
    for endpoint in ["primary", "backup", "primary"] {
        assert_eq!(
            received.recv_timeout(Duration::from_secs(1)).unwrap(),
            format!("HEAD /{endpoint}/tinDispatcherSFTP.php HTTP/1.1\r\n")
        );
    }
    worker.join().unwrap();
}

#[test]
fn direct_sender_with_blank_backup_reports_primary_connection_failure() {
    let root = tempfile::tempdir().unwrap();
    let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
        "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
        "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
        "returnFilename": "fixture-1601EQ-2026Q1.xml",
        "formCode": "1601EQ",
        "tin": "fixture-only",
        "email": "payer@example.test",
        "mode": "legacy_sftp",
        "fetchDispatcher": true,
        "dispatcherConfig": {
            "primaryAddress": "http://127.0.0.1:0/",
            "backupAddress": "",
            "clientVersion": "7.9.6.0"
        }
    }))
    .unwrap();

    let error = run_with_fixture_passwords(root.path(), request)
        .expect_err("loopback port zero cannot accept requests");
    assert!(
        error.message.starts_with("Dispatcher request failed:"),
        "{}",
        error.message
    );
    let log = fs::read_to_string(error.log_path.unwrap()).unwrap();
    assert_eq!(log.matches("dispatcher_fetch url=").count(), 1);
    assert!(log.contains("dispatcher_fetch url=http://127.0.0.1:0/"));
}

#[test]
fn direct_sender_uses_configured_addresses_and_client_version_for_failover() {
    let server = TcpListener::bind("127.0.0.1:0").expect("local dispatcher");
    let address = server.local_addr().unwrap();
    let (requests, received) = mpsc::channel();
    std::thread::spawn(move || {
        for stream in server.incoming().take(2) {
            let mut stream = stream.unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut reader = BufReader::new(&stream);
            let mut request_line = String::new();
            reader.read_line(&mut request_line).unwrap();
            loop {
                let mut header = String::new();
                if reader.read_line(&mut header).unwrap() == 0 || header == "\r\n" {
                    break;
                }
            }
            requests.send(request_line).unwrap();
            let body =
                r#"{"mode":"0","server":"","SSLPort":"","port":"","username":"","password":""}"#;
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            )
            .unwrap();
        }
    });

    let root = tempfile::tempdir().unwrap();
    let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
        "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
        "rdoXml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
        "returnFilename": "1234567890000-1601EQ-2026Q1.xml",
        "formCode": "1601EQ",
        "tin": "123456789",
        "email": "payer@example.com",
        "mode": "legacy_sftp",
        "fetchDispatcher": true,
        "dispatcherConfig": {
            "primaryAddress": format!("http://{address}/primary"),
            "backupAddress": format!("http://{address}/backup/"),
            "clientVersion": "7.9.7.0"
        }
    }))
    .unwrap();

    let error =
        run_with_fixture_passwords(root.path(), request).expect_err("both dispatchers are closed");
    assert_eq!(
        error.message,
        "BIR online filing is currently closed or unavailable."
    );
    for path in ["primary", "backup"] {
        assert_eq!(
            received.recv_timeout(Duration::from_secs(1)).unwrap(),
            format!(
                "GET /{path}/tinDispatcherSFTP.php?t=123456789&f=1601EQ&v=7.9.7.0 HTTP/1.1\r\n"
            )
        );
    }
}

#[test]
fn parse_dispatcher_response_maps_legacy_keys() {
    let settings = parse_dispatcher_response(
		r#"{"mode":"2","server":"sftp.example.test","SSLPort":"990","port":"22","username":"u","password":"p"}"#,
	)
	.expect("dispatcher json");

    assert_eq!(
        settings,
        DispatcherSettings {
            mode: "2".into(),
            server: "sftp.example.test".into(),
            ssl_port: "990".into(),
            port: "22".into(),
            username: "u".into(),
            password: "p".into()
        }
    );
}

#[test]
fn parse_dispatcher_response_accepts_legacy_single_quoted_object() {
    let response = concat!(
        "{'mode':'2', 'server':'sftp.example.test', 'SSLPort':'990', ",
        "'port':'23', 'username':'u', 'password':'p'} "
    );
    let settings = parse_dispatcher_response(response).expect("legacy dispatcher object");

    assert_eq!(
        settings,
        DispatcherSettings {
            mode: "2".into(),
            server: "sftp.example.test".into(),
            ssl_port: "990".into(),
            port: "23".into(),
            username: "u".into(),
            password: "p".into()
        }
    );
}

#[test]
fn decrypt_dispatcher_secret_uses_supplied_password() {
    let cipher_text = dispatcher_cipher_text("sftp.example.test");

    assert_eq!(
        decrypt_dispatcher_secret(&cipher_text, FIXTURE_DISPATCHER_PASSWORD)
            .expect("decrypted dispatcher value"),
        "sftp.example.test"
    );
}

#[test]
fn native_return_copy_encryption_round_trips_compressed_xml() {
    let root = tempfile::tempdir().expect("root temp dir");
    let file = root.path().join("return.xml");
    let xml = "<?xml version='1.0'?><div>txtFinalFlag=2txtFinalFlag=</div>";
    fs::write(&file, xml).unwrap();

    encrypt_native_return_copy(&file, FIXTURE_RETURN_COPY_PASSWORD).expect("encrypt return copy");
    let encrypted = fs::read(&file).expect("encrypted file");

    assert_ne!(encrypted, xml.as_bytes());
    assert_eq!(
        decrypt_native_return_copy(&encrypted, FIXTURE_RETURN_COPY_PASSWORD)
            .expect("decrypt return copy"),
        xml.as_bytes()
    );
}

#[test]
fn sftp_upload_plan_decrypts_dispatcher_and_uses_legacy_remote_folder() {
    let dispatcher = DispatcherSettings {
        mode: "2".into(),
        server: dispatcher_cipher_text("sftp.example.test"),
        ssl_port: "990".into(),
        port: "23".into(),
        username: dispatcher_cipher_text("sample-user"),
        password: dispatcher_cipher_text("sample-password"),
    };

    for (form, filename) in [
        (
            "1601EQ",
            "4215391750000-1601EQ-2026Q2#payer@example.com#.xml",
        ),
        ("1704", "42153917500000-1704-122020#payer@example.com#.xml"),
        (
            "1706",
            "42153917500000-1706-07012025_T1234#payer@example.com#.xml",
        ),
        (
            "1800v2018",
            "42153917500000-1800v2018-03072024#payer@example.com#.xml",
        ),
        (
            "2000v2018",
            "42153917500000-2000v2018-092023#payer@example.com#.xml",
        ),
        (
            "2000OTv2018",
            "42153917500000-2000OTv2018-09152023#payer@example.com#.xml",
        ),
    ] {
        let plan = build_sftp_upload_plan(
            &dispatcher,
            form,
            format!("/tmp/{filename}").into(),
            FIXTURE_DISPATCHER_PASSWORD,
        )
        .expect("sftp upload plan");

        assert_eq!(plan.host, "sftp.example.test");
        assert_eq!(plan.port, 23);
        assert_eq!(plan.username, "sample-user");
        assert_eq!(plan.password, "sample-password");
        assert_eq!(plan.remote_path, format!("/{form}/{filename}"));
    }
}

#[test]
fn manual_upload_settings_cannot_bypass_closed_mode_or_zero_port_checks() {
    let settings = DispatcherSettings {
        mode: "".into(),
        server: "invalid".into(),
        ssl_port: "".into(),
        port: "22".into(),
        username: "invalid".into(),
        password: "invalid".into(),
    };
    let error = build_sftp_upload_plan(
        &settings,
        "1601EQ",
        "return.xml".into(),
        FIXTURE_DISPATCHER_PASSWORD,
    )
    .unwrap_err();
    assert!(
        error.message.contains("disabled"),
        "empty mode must close filing, got {}",
        error.message
    );
}

#[test]
fn manual_upload_settings_reject_zero_port_before_secret_decryption() {
    let settings = DispatcherSettings {
        mode: "2".into(),
        server: "invalid".into(),
        ssl_port: "".into(),
        port: "0".into(),
        username: "invalid".into(),
        password: "invalid".into(),
    };
    let error = build_sftp_upload_plan(
        &settings,
        "1601EQ",
        "return.xml".into(),
        FIXTURE_DISPATCHER_PASSWORD,
    )
    .unwrap_err();
    assert!(
        error.message.contains("port"),
        "zero port must fail before decryption, got {}",
        error.message
    );
}

#[test]
fn dry_run_writes_savefile_and_email_copy_without_uploading() {
    let root = tempfile::tempdir().expect("temp dir");
    let request = SubmissionRequest {
        xml: "<?xml version='1.0'?><div>txtFinalFlag=0txtFinalFlag=</div>".into(),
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
    };

    let result = run_submission(root.path(), request).expect("dry run submission");

    assert_eq!(result.status, SubmissionStatus::Drafted);
    assert!(serde_json::to_value(&result)
        .unwrap()
        .get("submittedAt")
        .is_none());
    assert_eq!(result.exit_code, None);
    assert!(result
        .save_path
        .ends_with("savefile/1234567890000-1601EQ-2026Q1.xml"));
    assert!(result
        .send_path
        .ends_with("IAF_RDO_Copy/1234567890000-1601EQ-2026Q1#payer@example.com#.xml"));
    assert!(fs::read_to_string(result.save_path)
        .unwrap()
        .contains("txtFinalFlag=2"));
    assert!(fs::read_to_string(result.send_path)
        .unwrap()
        .contains("txtFinalFlag=2"));
}

#[test]
fn live_1601eq_prepares_encrypted_copy_and_rejects_invalid_dispatcher() {
    let root = tempfile::tempdir().expect("root temp dir");
    let request = SubmissionRequest {
        xml: "<?xml version='1.0'?><div>txtFinalFlag=0txtFinalFlag=</div>".into(),
        rdo_xml: Some("<?xml version='1.0'?><div>txtFinalFlag=0txtFinalFlag=</div>".into()),
        rdo_filename: None,
        history: None,
        filing_snapshot: None,
        return_filename: "1234567890000-1601EQ-2026Q1.xml".into(),
        form_code: "1601EQ".into(),
        tin: "123456789".into(),
        email: "payer@example.com".into(),
        mode: SubmissionMode::LegacySftp,
        dispatcher: Some(DispatcherSettings {
            mode: "2".into(),
            server: "encrypted-host".into(),
            ssl_port: "".into(),
            port: "22".into(),
            username: "encrypted-user".into(),
            password: "encrypted-pass".into(),
        }),
        dispatcher_config: None,
        fetch_dispatcher: false,
    };

    let error = run_with_fixture_passwords(root.path(), request)
        .expect_err("invalid dispatcher should fail");
    assert!(error.message.contains("Dispatcher secret is not base64"));
    assert!(root.path().join("savefile").exists());
    let encrypted = fs::read(
        root.path()
            .join("IAF_RDO_Copy/1234567890000-1601EQ-2026Q1#payer@example.com#.xml"),
    )
    .unwrap();
    assert!(decrypt_native_return_copy(&encrypted, FIXTURE_RETURN_COPY_PASSWORD).is_ok());
}

fn run_with_fixture_passwords(
    root: &std::path::Path,
    request: SubmissionRequest,
) -> Result<
    taxmate_ph_lib::submission::SubmissionReceipt,
    taxmate_ph_lib::submission::SubmissionError,
> {
    run_submission_with_passwords(
        root,
        request,
        FIXTURE_DISPATCHER_PASSWORD,
        FIXTURE_RETURN_COPY_PASSWORD,
    )
}

fn dispatcher_cipher_text(plain: &str) -> String {
    let salt = [1_u8; 32];
    let iv = [2_u8; 16];
    let mut key = [0_u8; 32];
    pbkdf2_hmac::<Sha1>(
        FIXTURE_DISPATCHER_PASSWORD.as_bytes(),
        &salt,
        100_000,
        &mut key,
    );

    let mut padded = plain.as_bytes().to_vec();
    let padding_len = 16 - padded.len() % 16;
    padded.extend(std::iter::repeat(padding_len as u8).take(padding_len));

    let cipher = Aes256::new_from_slice(&key).expect("test cipher");
    let mut encrypted = Vec::with_capacity(padded.len());
    let mut previous = iv;

    for chunk in padded.chunks_exact(16) {
        let mut block = [0_u8; 16];
        block.copy_from_slice(chunk);

        for index in 0..16 {
            block[index] ^= previous[index];
        }

        let block_ref = GenericArray::from_mut_slice(&mut block);
        cipher.encrypt_block(block_ref);
        encrypted.extend_from_slice(&block);
        previous = block;
    }

    let mut payload = Vec::with_capacity(salt.len() + iv.len() + encrypted.len());
    payload.extend_from_slice(&salt);
    payload.extend_from_slice(&iv);
    payload.extend_from_slice(&encrypted);

    STANDARD.encode(payload)
}

#[test]
fn mock_mode_is_no_longer_accepted() {
    assert!(
        serde_json::from_value::<SubmissionRequest>(serde_json::json!({
            "xml": "<div>txtFinalFlag=0txtFinalFlag=</div>",
            "returnFilename": "1234567890000-1601EQ-2026Q1.xml", "formCode": "1601EQ",
            "tin": "123456789", "email": "payer@example.com", "mode": "mock",
            "fetchDispatcher": false
        }))
        .is_err()
    );
}

#[test]
fn live_submissions_require_a_supported_route_and_an_installer_filename() {
    let root = tempfile::tempdir().unwrap();
    for (form, rdo_filename, expected) in [
        ("unknown", None, "no legacy submission route"),
        ("0619E", None, "installer-compatible filename is required"),
        (
            "0619E",
            Some("12345678900000-0619F-012026.xml"),
            "must match",
        ),
        (
            "0619E",
            Some("12345678900000-0619E-../012026.xml"),
            "must match",
        ),
    ] {
        let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
            "xml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoXml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
            "rdoFilename":rdo_filename,
            "returnFilename":"return.xml", "formCode":form,
            "tin":"123456789", "email":"payer@example.com",
            "mode":"legacy_sftp", "fetchDispatcher":true
        }))
        .unwrap();
        let error = run_submission(root.path(), request).unwrap_err();
        assert!(error.message.contains(expected), "{}", error.message);
        assert!(!root.path().join("savefile").exists());
    }
}

#[test]
fn routes_installer_efps_only_returns_away_from_sftp() {
    let dispatcher = DispatcherSettings {
        mode: "4".into(),
        server: "unused".into(),
        ssl_port: "".into(),
        port: "22".into(),
        username: "unused".into(),
        password: "unused".into(),
    };
    let error = build_sftp_upload_plan(
        &dispatcher,
        "1701",
        "return.xml".into(),
        FIXTURE_DISPATCHER_PASSWORD,
    )
    .unwrap_err();
    assert!(error.message.contains("requires eFPS"));
}

#[test]
fn live_1601eq_requires_sending_settings_when_fetching_is_disabled() {
    let root = tempfile::tempdir().unwrap();
    let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
        "xml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
        "rdoXml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
        "returnFilename":"return.xml", "formCode":"1601EQ",
        "tin":"123456789", "email":"payer@example.com",
        "mode":"legacy_sftp", "fetchDispatcher":false
    }))
    .unwrap();
    let error = run_with_fixture_passwords(root.path(), request).unwrap_err();
    assert!(error.message.contains("Dispatcher settings are required"));
    assert!(error.log_path.is_some());
}

#[test]
fn local_preparation_keeps_saved_values_separate_from_the_original_rdo_payload() {
    let root = tempfile::tempdir().unwrap();
    let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
        "xml":"<div>name=ACME &amp; COname=</div><div>txtFinalFlag=0txtFinalFlag=</div>",
        "rdoXml":"<?xml version='1.0'?> <div>name=ACME & COname=</div> <div>txtFinalFlag=0txtFinalFlag=</div> All Rights Reserved BIR 2012.0",
        "returnFilename":"return.xml", "formCode":"1601EQ", "tin":"123456789",
        "email":"payer@example.com", "mode":"dry_run", "fetchDispatcher":false
    })).unwrap();
    let receipt = run_submission(root.path(), request).unwrap();
    assert_eq!(receipt.status, SubmissionStatus::Drafted);
    assert!(fs::read_to_string(receipt.save_path)
        .unwrap()
        .contains("ACME &amp; CO"));
    let rdo = fs::read_to_string(receipt.send_path).unwrap();
    assert!(
        rdo.contains("ACME & CO"),
        "RDO payload must keep the installer serializer's raw value"
    );
    assert!(rdo.contains("txtFinalFlag=2txtFinalFlag="));
    assert!(receipt.dispatcher_url.is_none());
}

#[test]
fn live_submission_requires_an_explicit_compatible_rdo_payload_before_any_network() {
    let root = tempfile::tempdir().unwrap();
    let request: SubmissionRequest = serde_json::from_value(serde_json::json!({
        "xml":"<div>txtFinalFlag=0txtFinalFlag=</div>",
        "returnFilename":"return.xml", "formCode":"1601EQ", "tin":"123456789",
        "email":"payer@example.com", "mode":"legacy_sftp", "fetchDispatcher":false
    }))
    .unwrap();
    let error = run_submission(root.path(), request).unwrap_err();
    assert!(
        error.message.contains("RDO payload"),
        "unexpected preflight error: {}",
        error.message
    );
    assert!(!root.path().join("savefile").exists());
}

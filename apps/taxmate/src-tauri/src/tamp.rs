use std::time::Duration;

const RELEASE: &str =
    "https://github.com/accntech/taxmate-ph/releases/download/tamp-data/taxpayers.json";

// GitHub's release asset redirect doesn't allow cross-origin webview requests.
#[tauri::command]
pub(crate) async fn download_tamp_taxpayers() -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(|| {
        ureq::get(RELEASE)
            .header("User-Agent", "TaxMate-PH")
            .config()
            .timeout_global(Some(Duration::from_secs(120)))
            .build()
            .call()
            .and_then(|response| {
                response
                    .into_body()
                    .into_with_config()
                    .limit(64 * 1024 * 1024)
                    .read_to_vec()
            })
            .map(tauri::ipc::Response::new)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn tamp_release_version() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let response = ureq::head(RELEASE)
            .header("User-Agent", "TaxMate-PH")
            .config()
            .timeout_global(Some(Duration::from_secs(10)))
            .build()
            .call()
            .map_err(|error| error.to_string())?;
        response
            .headers()
            .get("etag")
            .and_then(|tag| tag.to_str().ok())
            .map(str::to_owned)
            .ok_or_else(|| "Missing TAMP release version".to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

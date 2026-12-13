use std::time::Duration;

// The webview cannot follow GitHub's cross-origin release redirect.
#[tauri::command]
pub(crate) async fn download_tax_calendar(year: u16) -> Result<Option<String>, String> {
    if !(2026..=9999).contains(&year) {
        return Err("Unsupported calendar year".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!(
            "https://github.com/accntech/taxmate-ph/releases/download/tax-calendar-data/calendar-{year}.json"
        );
        let response = match ureq::get(&url)
            .header("User-Agent", "TaxMate-PH")
            .config()
            .timeout_global(Some(Duration::from_secs(15)))
            .build()
            .call()
        {
            Ok(response) => response,
            Err(ureq::Error::StatusCode(404)) => return Ok(None),
            Err(error) => return Err(error.to_string()),
        };
        response
            .into_body()
            .into_with_config()
            .limit(2 * 1024 * 1024)
            .read_to_string()
            .map(Some)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

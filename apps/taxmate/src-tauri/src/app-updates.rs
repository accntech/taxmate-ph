#[tauri::command]
pub(crate) fn app_update_channel(app: tauri::AppHandle) -> Option<&'static str> {
    if cfg!(debug_assertions) {
        return None;
    }

    let plugins = &app.config().plugins.0;
    #[cfg(desktop)]
    {
        use tauri::utils::{config::BundleType, platform::bundle_type};

        let supported_bundle = matches!(
            bundle_type(),
            Some(
                BundleType::Nsis
                    | BundleType::Msi
                    | BundleType::App
                    | BundleType::AppImage
                    | BundleType::Deb
                    | BundleType::Rpm
            )
        );
        let configured = plugins.get("updater").is_some_and(|updater| {
            updater
                .get("pubkey")
                .and_then(|key| key.as_str())
                .is_some_and(|key| !key.is_empty())
                && updater
                    .get("endpoints")
                    .and_then(|urls| urls.as_array())
                    .is_some_and(|urls| !urls.is_empty())
        });
        if supported_bundle && configured {
            return Some("desktop");
        }
    }
    #[cfg(target_os = "android")]
    if plugins
        .get("taxmate-android-updates")
        .and_then(|value| value.as_bool())
        == Some(true)
    {
        return Some("android");
    }
    #[cfg(target_os = "ios")]
    let _ = plugins;
    None
}

#[cfg(target_os = "android")]
#[derive(serde::Serialize)]
pub(crate) struct AndroidUpdate {
    version: String,
    url: String,
}

#[cfg(target_os = "android")]
#[tauri::command]
pub(crate) async fn check_android_update(
    app: tauri::AppHandle,
) -> Result<Option<AndroidUpdate>, String> {
    if app_update_channel(app.clone()) != Some("android") {
        return Ok(None);
    }

    let current = app.package_info().version.clone();
    tauri::async_runtime::spawn_blocking(move || android_release(&current))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(target_os = "android")]
fn android_release(current: &semver::Version) -> Result<Option<AndroidUpdate>, String> {
    const APK_ASSET: &str = "TaxMate-PH-android.apk";
    #[derive(serde::Deserialize)]
    struct Release {
        tag_name: String,
        assets: Vec<Asset>,
    }

    #[derive(serde::Deserialize)]
    struct Asset {
        name: String,
    }

    let release: Release =
        match ureq::get("https://api.github.com/repos/accntech/taxmate-ph/releases/latest")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "TaxMate-PH-Updater")
            .config()
            .timeout_global(Some(std::time::Duration::from_secs(15)))
            .build()
            .call()
        {
            Ok(response) => response
                .into_body()
                .read_json()
                .map_err(|error| error.to_string())?,
            Err(ureq::Error::StatusCode(404)) => return Ok(None),
            Err(error) => return Err(error.to_string()),
        };
    let Some(tag_version) = release.tag_name.strip_prefix("taxmate-ph-v") else {
        return Ok(None);
    };
    let version = semver::Version::parse(tag_version).map_err(|error| error.to_string())?;
    if version.pre.is_empty()
        && version.cmp_precedence(current).is_gt()
        && release.assets.iter().any(|asset| asset.name == APK_ASSET)
    {
        let tag = release.tag_name;
        return Ok(Some(AndroidUpdate {
            version: version.to_string(),
            url: format!(
                "https://github.com/accntech/taxmate-ph/releases/download/{tag}/{APK_ASSET}"
            ),
        }));
    }
    Ok(None)
}

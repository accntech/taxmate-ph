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

#[cfg(any(target_os = "android", test))]
#[derive(Debug, PartialEq, serde::Serialize)]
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
    tauri::async_runtime::spawn_blocking(move || android::check(&current))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(any(target_os = "android", test))]
mod android {
    use super::AndroidUpdate;
    use semver::Version;
    use std::time::Duration;

    const APK_ASSET: &str = "TaxMate-PH-android.apk";
    const API: &str = "https://api.github.com/repos/accntech/taxmate-ph/releases/latest";
    const MANIFEST: &str =
        "https://github.com/accntech/taxmate-ph/releases/latest/download/latest.json";

    #[derive(serde::Deserialize)]
    struct Release {
        tag_name: String,
        assets: Vec<Asset>,
    }

    #[derive(serde::Deserialize)]
    struct Asset {
        name: String,
    }

    #[derive(serde::Deserialize)]
    struct Manifest {
        version: String,
    }

    pub(super) fn check(current: &Version) -> Result<Option<AndroidUpdate>, String> {
        // Mobile networks can share GitHub's anonymous API quota. The desktop
        // manifest is also public, but it doesn't attest to an Android asset.
        from_api(current).or_else(|api_error| {
            from_manifest(current).map_err(|error| {
                format!("Release check failed ({api_error}). Manifest check failed ({error}).")
            })
        })
    }

    fn from_api(current: &Version) -> Result<Option<AndroidUpdate>, String> {
        let release: Release = match ureq::get(API)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "TaxMate-PH-Updater")
            .config()
            .timeout_global(Some(Duration::from_secs(7)))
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
        if !release.assets.iter().any(|asset| asset.name == APK_ASSET) {
            return Ok(None);
        }
        candidate(current, tag_version)
    }

    fn from_manifest(current: &Version) -> Result<Option<AndroidUpdate>, String> {
        let manifest: Manifest = ureq::get(MANIFEST)
            .header("User-Agent", "TaxMate-PH-Updater")
            .config()
            .timeout_global(Some(Duration::from_secs(5)))
            .build()
            .call()
            .and_then(|response| response.into_body().read_json())
            .map_err(|error| error.to_string())?;
        let Some(update) = candidate(current, &manifest.version)? else {
            return Ok(None);
        };
        // Confirm the version-specific APK exists without downloading it.
        match ureq::head(&update.url)
            .header("User-Agent", "TaxMate-PH-Updater")
            .config()
            .timeout_global(Some(Duration::from_secs(3)))
            .build()
            .call()
        {
            Ok(response) if response.status().is_success() => Ok(Some(update)),
            Ok(response) => Err(format!("Unexpected APK status {}", response.status())),
            Err(ureq::Error::StatusCode(404)) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    fn candidate(current: &Version, version: &str) -> Result<Option<AndroidUpdate>, String> {
        let version = Version::parse(version).map_err(|error| error.to_string())?;
        if !version.pre.is_empty() || !version.cmp_precedence(current).is_gt() {
            return Ok(None);
        }
        Ok(Some(AndroidUpdate {
            version: version.to_string(),
            url: format!("https://github.com/accntech/taxmate-ph/releases/download/taxmate-ph-v{version}/{APK_ASSET}"),
        }))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn only_newer_stable_versions_can_offer_the_official_apk() {
            let current = Version::new(0, 2, 1);
            for version in ["0.2.0", "0.2.1", "0.2.1+build", "0.2.2-beta.1"] {
                assert!(candidate(&current, version).unwrap().is_none());
            }
            assert!(candidate(&current, "0.2.2/other.apk").is_err());
            let update = candidate(&current, "0.2.2").unwrap().unwrap();
            assert_eq!(update.version, "0.2.2");
            assert_eq!(update.url, "https://github.com/accntech/taxmate-ph/releases/download/taxmate-ph-v0.2.2/TaxMate-PH-android.apk");
        }

        #[test]
        #[ignore = "requires the live GitHub release and its APK"]
        fn published_manifest_and_release_agree() {
            let old = Version::new(0, 0, 0);
            let release = from_api(&old).unwrap().unwrap();
            assert_eq!(from_manifest(&old).unwrap().as_ref(), Some(&release));
            let current = Version::parse(&release.version).unwrap();
            assert!(check(&current).unwrap().is_none());
        }
    }
}

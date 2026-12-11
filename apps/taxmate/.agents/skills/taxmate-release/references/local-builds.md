# Local builds and platform signing

Run from disposable exports of the pinned release SHA. Use one export per platform. Run `bun install --frozen-lockfile` at each export's root, then enter `apps/taxmate` for app commands and relative paths. Keep the asset directory separate from the export and keep release checks and credential-related files outside it. Resolve all paths to absolute paths before changing directories.

Check that Bun, Rust, the GitHub CLI, GnuPG, and the target tools below are available. The Mac setup uses Homebrew for tools such as `minisign`, `osslsigncode`, `llvm`, `makensis` (the `nsis` formula), and `sevenzip`. Reuse compatible installed tools or install missing tools for the requested build.

## Local keys

| Purpose | Existing identity or file | macOS Keychain service and account |
| --- | --- | --- |
| Tauri updater | `~/.config/taxmate-ph/desktop-updater/taxmate-ph-updater.key` and its `.pub` | `ph.taxmate.desktop.updater-signing` / `taxmate-ph-updater` |
| Windows Authenticode | `~/.config/taxmate-ph/windows-signing/taxmate-ph-windows.p12` and public `TaxMate-PH-Windows.cer` | `ph.taxmate.desktop.windows-signing` / `taxmate-ph-windows` |
| Android APK and AAB | `~/.config/taxmate-ph/android-signing/taxmate-ph-release.p12`, alias `taxmate-ph-release` | `ph.taxmate.desktop.android-release` / `taxmate-ph-release` |
| macOS distribution | `Developer ID Application: Ogie Galicia (5P3H8D8VLD)` | Apple signing identity in Keychain |
| macOS notarization | App Store Connect Team API key with the Developer role | `notarytool` profile `TaxMate-PH` |
| Linux and Git tag | Ogie Galicia, OpenPGP fingerprint `2C4E56F434B0781B9C7D119650758CEC248865A4` | GnuPG |

Confirm the identities are usable before building. Retrieve passwords with `security find-generic-password -s <service> -a <account> -w` inside the signing subprocess or a short-lived shell without tracing. Keep passwords out of command arguments and logs, and keep private keys out of containers, build exports and uploads. Use the previous updater and Android keys for update compatibility. Verify the expected public key or certificate against a prior trusted release when available. If an identity is unavailable or the user wants a different signer, resolve that before substituting a key.

Set `release_fingerprint` to the OpenPGP fingerprint in the table. For Git tags, set `release_tagger_name='Ogie Galicia'` and `release_tagger_email='o.galicia.cpa@gmail.com'`. Confirm that the local key can sign and includes that email as a user ID. Check `gh api users/cpa-coder/gpg_keys` for the signing key ending in `50758CEC248865A4` and confirm the tagger email is verified on that key. GitHub matches both the tagger email and signing key to `@cpa-coder`. Use the tagger identity only for the tag command.

For Windows and macOS desktop builds, set these variables inside the build shell. Exit that shell or unset the password afterward.

~~~sh
updater_key="$HOME/.config/taxmate-ph/desktop-updater/taxmate-ph-updater.key"
export TAURI_UPDATER_PUBLIC_KEY="$(cat "$updater_key.pub")"
export TAURI_SIGNING_PRIVATE_KEY="$updater_key"
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(security find-generic-password -s ph.taxmate.desktop.updater-signing -a taxmate-ph-updater -w)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
~~~

## macOS arm64 and Intel

Use Developer ID Application and Apple notarization for each new macOS build distributed on GitHub. Reuse the existing tickets when reuploading identical notarized files. Release-note edits and local test builds require no submission. Reserve Apple Development for local testing.

### Preflight

Verify the Developer ID identity and authenticate with the existing Keychain profile before the version bump. If the profile is missing or fails validation, restore it using the existing Team API key and its matching key ID and issuer ID. Use a protected local path for the `.p8` file. If a new certificate or API key is needed, follow the account setup for that credential and obtain any required approval before creating it. [Apple certificate setup](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) · [App Store Connect Team API keys](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)

~~~sh
security find-identity -v -p codesigning
xcrun notarytool history --keychain-profile TaxMate-PH --output-format json
~~~

Restore the profile only if needed.

~~~sh
xcrun notarytool store-credentials TaxMate-PH --key "$notary_key_path" \
  --key-id "$notary_key_id" --issuer "$notary_issuer_id"
~~~

### Build and submit

Install both Rust targets and use the existing Tauri release wrapper with the updater environment from above. Use the Keychain profile for explicit DMG submissions. Leave Tauri's Apple notarization credential environment variables unset during these builds to avoid automatic duplicate submissions.

~~~sh
unset APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_PATH
export APPLE_SIGNING_IDENTITY='Developer ID Application: Ogie Galicia (5P3H8D8VLD)'
rustup target add aarch64-apple-darwin x86_64-apple-darwin
bun run build:desktop-release --ci --target aarch64-apple-darwin --bundles app,dmg --features ssh2/vendored-openssl
bun run build:desktop-release --ci --target x86_64-apple-darwin --bundles app,dmg --features ssh2/vendored-openssl
~~~

1. For each architecture, name the DMG as shown in the [publishing reference](publishing.md) and keep a writable copy of the exact signed `.app` inside it. Verify the app with `codesign --verify --deep --strict` and the DMG with `codesign --verify --strict` and `hdiutil verify`. Inspect the Developer ID signatures, secure timestamps, and the app's hardened runtime using `codesign -dv --verbose=4`. If the wrapper leaves the DMG unsigned, sign it with `codesign --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"` before submitting.
2. Mount each image read-only and compare the included app's `CDHash` with the writable app's. Check `lipo -archs`, `CFBundleShortVersionString`, and the main executable's mode inside the image. Expect `arm64` and `x86_64` respectively and mode `755`. Preserve app modes when copying or extracting bundles. A restrictive umask can strip execute bits during extraction.
3. Submit each final DMG once. Preserve the submitted copy, its SHA-256, submission time, JSON receipt, status, and log outside the upload directory. Resume by submission ID after a timeout. If the receipt was lost, use `history` to find the submission by filename and time, then compare the completed log's `sha256` to the preserved image before relying on its tickets. Continue waiting on the existing ID while Apple reports `In Progress`. For an invalid submission, read the log, fix the artifact, and submit the corrected DMG under a new ID. Review the log even when Apple reports `Accepted`.

   ~~~sh
   xcrun notarytool submit "$dmg" --keychain-profile TaxMate-PH --output-format json > "$submission_receipt"
   submission_id="$(jq -er .id "$submission_receipt")"
   xcrun notarytool wait "$submission_id" --keychain-profile TaxMate-PH --output-format json
   xcrun notarytool log "$submission_id" "$notary_log" --keychain-profile TaxMate-PH
   ~~~

### Staple and verify

1. Confirm Apple accepted the DMG, the log's `sha256` matches the submitted image, and `ticketContents` contains the writable app's `CDHash`. Each submission supplies tickets for the image and the app inside it. Staple a copy of the DMG and the writable copy of the matching app with `xcrun stapler staple`. Validate both with `xcrun stapler validate`. Stapling changes the disk image bytes, so keep the unstapled submission copy for retries. [Apple's notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)
2. Assess the stapled DMG with `spctl --assess --type open --context context:primary-signature --verbose=4 "$stapled_dmg"`. Create the updater archive from the stapled app with `/usr/bin/tar --no-mac-metadata -czf "$archive" -C "$app_parent" 'TaxMate PH.app'`. This flag suppresses AppleDouble entries such as `._TaxMate PH.app`, which Tauri tries to extract over the staging directory when it strips the first path component. The stapled ticket in `Contents/CodeResources` remains part of the archive.
3. Check the raw member list with `python3 -m tarfile -l "$archive"`. Expect a single top-level `TaxMate PH.app` directory and its contents. macOS tar hides AppleDouble entries when listing archives. Extract into a fresh directory with `tar -xzpf "$archive"` to preserve modes. Verify the extracted app's signature, ticket, architecture, version, executable mode, and matching `CDHash`. Require Gatekeeper acceptance using `syspolicy_check distribution "$extracted_app"` or `spctl --assess --type execute --verbose=4 "$extracted_app"` on hosts without `syspolicy_check`.
4. Generate a fresh Tauri signature for the final archive bytes with the existing updater key. Use `TAURI_SIGNING_PRIVATE_KEY_PATH` in place of `TAURI_SIGNING_PRIVATE_KEY` in the signing shell, and keep the updater password in the environment. Run `bun run tauri signer sign --app-version "$version" "$archive"`. Stage the DMG, updater archive, and matching `.sig` with the filenames in the [publishing reference](publishing.md).

## Windows x64 from macOS

Use the x64 MSVC Rust target, `cargo-xwin` 0.24.2 or a compatible version, LLVM with `llvm-rc` and `lld-link` on PATH, NSIS, `osslsigncode`, and 7-Zip. Version 0.20.2 of cargo-xwin failed on this Mac while locating WinSDK headers.

The Windows Tauri build calls `scripts/build-window-chrome.ts --bundle-runtime`. For a Mac cross-build, adapt that script **in the disposable export**. Allow non-Windows only with `--bundle-runtime`, use `process.env.TAURI_ENV_ARCH ?? "x86_64"` for the target architecture, remove the host `process.arch === "x64"` requirement, and replace the PowerShell extraction call with `await run(["unzip", "-qo", foundationArchive, "-d", foundation]);`. Keep the source script's versions, hashes, downloads and resource paths. The build hook stages the runtime in `src-tauri/target/window-chrome`. On an x64 Windows host, the unmodified script can stage the runtime directly.

Set `TAXMATE_WINDOWS_TRUST_CERT` to the public DER certificate. Point the local Tauri config overlay at the absolute paths to Bun (from `command -v bun`) and [sign-windows.ts](../scripts/sign-windows.ts). Pass `%1` as its own argument so Tauri can supply each executable path, including the NSIS uninstaller.

~~~json
{"bundle":{"windows":{"signCommand":{"cmd":"/absolute/path/to/bun","args":["/absolute/path/to/sign-windows.ts","%1"]}}}}
~~~

~~~sh
rustup target add x86_64-pc-windows-msvc
bun run build:desktop-release --ci --target x86_64-pc-windows-msvc --bundles nsis --runner cargo-xwin --config local-windows-signing.json
~~~

Stage the setup executable and its Tauri `.sig`, plus the public DER certificate. Convert the certificate to PEM with `openssl x509 -inform der`. Extract the packaged app, uninstaller, public certificate and Microsoft runtime with 7-Zip. Verify the setup, app and uninstaller using `osslsigncode verify -CAfile <public-pem> -in <exe>`. Compare the embedded certificate byte for byte with the published `.cer` and the Microsoft runtime hash with the hash in `scripts/build-window-chrome.ts`.

The NSIS hook imports the embedded self-signed certificate into the current user's root store during interactive setup. It logs import failures in the installer details and skips the import in passive and silent modes. Windows can still display its own trust or SmartScreen prompts.

## Linux x64 on this Mac

Use the local Colima `taxmate-release` profile with Apple Virtualization and Rosetta and a Docker `linux/amd64` Ubuntu 22.04 guest, or use an available native Linux x64 host. Use the profile's Docker context for these commands. Keep source, dependencies and bundles on the guest filesystem. Copy the export into the container, then retrieve only the packages. Building on a macOS bind mount can fail while copying permissions for GTK resources.

The guest needs stable Rust, Bun, and build dependencies `build-essential ca-certificates curl file libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev patchelf unzip xdg-utils xz-utils`. Use distribution-compatible Bun and Rust; Bun 1.4.0 and Node 22 were used for the first local release. Copy the updater public key contents into a local config overlay under `plugins.updater.pubkey`, with the production endpoint and `requireSignedVersion: true` from `scripts/build-desktop-release.ts`. Leave `bundle.createUpdaterArtifacts` unset or false in the overlay. In the guest, start at the export root.

~~~sh
bun install --frozen-lockfile
cd apps/taxmate
APPIMAGE_EXTRACT_AND_RUN=1 bun run tauri build --ci --target x86_64-unknown-linux-gnu --bundles deb,rpm,appimage --config local-linux-updater.json -- --locked
~~~

If Rosetta rejects the AppImage build helper, confirm the cached `linuxdeploy-plugin-appimage.AppImage` has bytes `41 49 02` at offset 8. Clear just those three bytes on the helper in the disposable guest cache, remove any stale build copy of the helper, then retry bundling on the guest filesystem with `APPIMAGE_EXTRACT_AND_RUN=1`. The final user AppImage must retain its original AppImage marker.

On the Mac, rename the files to their final names before signing. For the AppImage, DEB and RPM each, supply `TAURI_SIGNING_PRIVATE_KEY_PATH` and the updater password to `bun run tauri signer sign --app-version "$version" "$artifact"`. Also run `gpg --local-user "$release_fingerprint" --armor --detach-sign "$artifact"` and verify each `.asc` using `gpg --verify "$artifact.asc" "$artifact"` against that fingerprint. Export the OpenPGP public key with `gpg --armor --export "$release_fingerprint"`. Verify x86_64 and version using package metadata for DEB and RPM and `file` and bundle contents for the AppImage.

## Android

Use JDK 21 and the Android SDK under `~/Library/Android/sdk` on this Mac. The known local setup is SDK 36, build-tools 36.0.0, and NDK 30.0.14904198. Set `JAVA_HOME`, `ANDROID_HOME`, and `NDK_HOME` from the actual installations, set `ANDROID_NDK_ROOT="$NDK_HOME"`, and set `TARGET_RANLIB="$NDK_HOME/toolchains/llvm/prebuilt/darwin-x86_64/bin/llvm-ranlib"`. Install Rust targets `aarch64-linux-android`, `armv7-linux-androideabi`, `i686-linux-android`, and `x86_64-linux-android`.

~~~sh
bun run tauri android init --ci --skip-targets-install  # when src-tauri/gen/android is absent
bun run tauri android build --ci --apk --aab
~~~

Find the unsigned APK under `src-tauri/gen/android/app/build/outputs/apk/universal/release` and the AAB under `outputs/bundle/universalRelease`. Use the SDK build-tools and JDK binaries, and export `TAXMATE_ANDROID_KEYSTORE_PASSWORD` only in the active signing shell.

~~~sh
"$build_tools/zipalign" -f -P 16 4 "$unsigned_apk" "$aligned_apk"
"$build_tools/apksigner" sign --ks "$keystore" --ks-key-alias taxmate-ph-release \
  --ks-pass env:TAXMATE_ANDROID_KEYSTORE_PASSWORD --v4-signing-enabled false \
  --out "$assets/TaxMate-PH-android.apk" "$aligned_apk"
"$JAVA_HOME/bin/jarsigner" -keystore "$keystore" -storetype PKCS12 \
  -storepass:env TAXMATE_ANDROID_KEYSTORE_PASSWORD -digestalg SHA-256 -sigalg SHA256withRSA \
  -signedjar "$assets/TaxMate-PH-$version-android.aab" "$unsigned_aab" taxmate-ph-release
~~~

Check `zipalign -c -P 16 4`, `apksigner verify --verbose --print-certs`, `jarsigner -verify`, and the AAB signer with `keytool -printcert -jarfile`. Compare both signer digests with the previous official APK or the pinned local alias's public certificate and confirm the same key was used for the earlier GitHub release. Use `aapt dump badging` to confirm `ph.taxmate.desktop`, the new version, and a strictly higher version code. Verify all four ABI directories and `libtaxmate_ph_lib.so` in both packages. Use the GitHub APK channel for this release.

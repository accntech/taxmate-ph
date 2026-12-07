# Publishing app updates

TaxMate PH checks for updates when it starts and every four hours while it is
open. The notification bell shows when a desktop update is ready to install or
an Android APK is available. Desktop builds download and verify the package in
the background and install it when the user selects **Restart to update**.

## Windows, macOS, and Linux

1. Use the signing key from the previous updater-enabled release. For the
   first updater-enabled release, generate a key with `bun run tauri signer generate`
   and back up the private key securely.
2. On each target build host, set `TAURI_UPDATER_PUBLIC_KEY` to the text of the
   public key and `TAURI_SIGNING_PRIVATE_KEY` to the private key or its file path.
   Set `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key has a password. Run
   `bun run build:desktop-release`. You can append Tauri build flags such as
   `--target aarch64-apple-darwin`. For macOS, include the `app` bundle if you
   specify `--bundles` so Tauri can produce the updater archive.
   Keep the existing platform signing and packaging setup. Tauri's updater
   signatures are separate from Windows Authenticode and macOS code signing.
3. Publish the signed update packages and `latest.json` together on a
   stable GitHub release tagged `taxmate-ph-v<version>`. Set `version` in the manifest
   to the built app version. Each entry under `platforms` needs the artifact's
   version-specific HTTPS release URL and the contents of its `.sig` file.
   Keep the standalone Tauri `.sig` files as local build inputs. Publish the
   Linux OpenPGP `.asc` signatures and public key for manual verification.
   Build and publish every architecture you distribute.

Users whose installed build has no updater configuration need to install the
first updater-enabled release manually. Their app can then pick up later releases.

| Installer | Example manifest key | Signed artifact |
| --- | --- | --- |
| Windows NSIS | `windows-x86_64-nsis` | `*-setup.exe` |
| macOS app bundle | `darwin-aarch64-app`, `darwin-x86_64-app` | `*.app.tar.gz` |
| Linux AppImage | `linux-x86_64-appimage` | `*.AppImage` |
| Linux Debian package | `linux-x86_64-deb` | `*.deb` |
| Linux RPM | `linux-x86_64-rpm` | `*.rpm` |

For Linux packages, use the installer-specific keys so each installation finds
the matching package. If a package has no generated `.sig`, sign it with
`bun run tauri signer sign --app-version <version> <artifact>`. For this manual
signing command, use `TAURI_SIGNING_PRIVATE_KEY_PATH` to supply a key file path. See the
[Tauri updater guide](https://v2.tauri.app/plugin/updater/) for the complete
manifest format.

## Android APK channel

The Android platform config enables the APK channel for release builds. Use
your Android release signing setup with `bun run tauri android build --apk`.
Keep the same application ID and signing certificate, and ensure the Android
version code is higher than in the previous release.

Publish the signed universal APK as `TaxMate-PH-android.apk` on the stable
GitHub release tagged `taxmate-ph-v<version>`. TaxMate shows **Download APK**
when that asset is present on a newer stable release. Android prompts the user
to install it and checks the package signature.

For Google Play builds, pass an overlay with `--config` to let Google Play
manage updates.

```json
{
  "plugins": { "taxmate-android-updates": false }
}
```

## Verify before publishing

Install an older updater-enabled build on each supported platform and point
desktop test builds at a staging HTTPS manifest. Verify that the bell signals
the newer version and that existing saved records are available after updating.
On Android, use two versions signed with the same certificate and verify the APK
installs over the older version. For the notification and retry behavior, run
`bun run test:browser tests/browser/app-updates.spec.ts`.

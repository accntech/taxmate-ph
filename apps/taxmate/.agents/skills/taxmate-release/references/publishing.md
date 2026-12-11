# Publish a verified TaxMate PH release

Publish the 16 assets below. Stage them and the six Tauri `.sig` files in a directory dedicated to the release SHA. Rename or copy each bundle and its signature together without changing the signed bytes. Keep release notes and verification logs outside that directory.

| Target | Asset and sidecars |
| --- | --- |
| Windows x64 | `TaxMate-PH-<version>-windows-x64-setup.exe` and `TaxMate-PH-Windows.cer` |
| macOS arm64 and Intel | Stapled `TaxMate-PH-<version>-macos-{arm64,intel}.dmg` and matching `.app.tar.gz` archives containing the stapled apps |
| Linux x64 | `TaxMate-PH-<version>-linux-x64.{AppImage,deb,rpm}`, an `.asc` per package, and `TaxMate-PH-Linux-signing-key.asc` |
| Android | `TaxMate-PH-android.apk` and `TaxMate-PH-<version>-android.aab` |
| Desktop updater | `latest.json` |

Generate `latest.json` using [release-assets.ts](../scripts/release-assets.ts). It verifies each local `.sig` using `minisign`, checks the authenticated version, and embeds the signatures alongside the exact platform keys and version-specific URLs. Set `asset_tool` to the script's absolute path and use the public Tauri updater key from the local-builds reference.

~~~sh
bun "$asset_tool" "$version" "$assets" manifest "$updater_public_key" --notes "$update_summary"
bun "$asset_tool" "$version" "$assets" list
~~~

Before publishing, require both macOS submissions to be `Accepted`, both disk image and app tickets to validate, and all [macOS Gatekeeper checks](local-builds.md#staple-and-verify) to pass. Use the verification steps in [Publishing app updates](../../../../docs/app-updates.md). Test updating from the previous signed release on the available target machines or emulators. Record any missing runtime coverage alongside the package checks.

Write GitHub notes from the changes between the previous stable tag and the release SHA. Include what changed, which files to download, and the applicable signing details. Identify the Windows installer as self-signed and explain that interactive setup attempts to add the signing certificate to the current user's root store. Windows can still display its own trust or SmartScreen prompts. Describe the verified macOS builds as Developer ID signed and Apple-notarized. List the Linux detached signatures and the Android APK for direct installs.

Use the authenticated GitHub repo `accntech/taxmate-ph` and the locally verified signed tag. Create a draft only if it does not already exist. `--verify-tag` checks the remote tag's existence. Use the signature check below to verify GitHub's status.

~~~sh
repo=accntech/taxmate-ph
gh release create "$tag" --repo "$repo" --verify-tag --draft \
  --title "TaxMate PH $version" --notes-file "$release_notes"
~~~

Feed the output of the helper's `list` command into `gh release upload "$tag" --repo "$repo"` as an array of individually quoted arguments or upload one file per call. Upload only those files. For interrupted uploads, compare existing assets by name, state, size and digest, then upload missing files. Stop if a same-name asset differs and resolve it explicitly. If GitHub retains an empty failed-upload placeholder, remove that placeholder from the release draft and retry it. Treat a published release with matching tag and assets as already complete.

Fetch the release's numeric ID. On draft and published releases the authenticated releases listing can be used to find the exact tag, for example:

~~~sh
release_id="$(gh api "repos/$repo/releases" --paginate --slurp |
  jq -er --arg tag "$tag" '[.[][] | select(.tag_name == $tag)] | if length == 1 then .[0].id else error("Expected one release for the tag") end')"
gh api "repos/$repo/releases/$release_id/assets" --paginate --slurp | jq 'add' > "$receipt"
bun "$asset_tool" "$version" "$assets" verify "$receipt"
~~~

## Verify the tag on GitHub

Immediately before publishing, run this check against the signed tag object and release SHA. Use the tagger email from [Local keys](local-builds.md#local-keys).

~~~sh
repo=accntech/taxmate-ph
tag_object=$(git rev-parse --verify "refs/tags/$tag") || exit 1
remote_ref=$(gh api "repos/$repo/git/ref/tags/$tag") || exit 1
printf '%s\n' "$remote_ref" | jq -e --arg oid "$tag_object" \
  '.object.type == "tag" and .object.sha == $oid' || exit 1
tag_record=$(gh api "repos/$repo/git/tags/$tag_object") || exit 1
printf '%s\n' "$tag_record" | jq '{tag, tagger_email: .tagger.email, commit: .object.sha,
  verified: .verification.verified, reason: .verification.reason}'
printf '%s\n' "$tag_record" | jq -e --arg tag "$tag" --arg sha "$release_sha" \
  --arg email "$release_tagger_email" '
  .tag == $tag and .object.type == "commit" and .object.sha == $sha
  and .tagger.email == $email
  and .verification.verified == true and .verification.reason == "valid"
' || exit 1
~~~

If the check fails, keep any existing draft and report GitHub's verification reason or API error. For `unknown_key`, `bad_email`, or `unverified_email`, check the tagger identity and public-key registration on `@cpa-coder`, then retry verification on the same tag object. Preserve the published tag ref while resolving a verification failure.

Check whether a newer stable release appeared while the build was running. Publish as latest when the checks pass and the user requested publication.

~~~sh
gh release edit "$tag" --repo "$repo" --draft=false --prerelease=false --latest
gh release view "$tag" --repo "$repo" --json tagName,isDraft,isPrerelease,url
gh api "repos/$repo/releases/latest" --jq .tag_name
curl -fsSL "https://github.com/$repo/releases/latest/download/latest.json" -o "$live_manifest"
cmp "$assets/latest.json" "$live_manifest"
~~~

Check that GitHub lists the version as latest and serves the same manifest. If publication succeeds and a follow-up check fails, diagnose the live state before retrying. Report the current state if a check is still blocked.

---
name: taxmate-release
description: Release TaxMate PH from this repository. Bump its version, push a signed Git tag, build and sign platform artifacts, notarize macOS builds, and publish on GitHub.
---

# Release TaxMate PH

Invoke with `$taxmate-release 0.1.2` or `$taxmate-release patch`. Use an exact version or the requested patch, minor, or major increment. For a new release with no version or increment specified, propose the next patch in the commit approval. For a retry, use the named existing version, verify its commit and tag, and resume at the first incomplete stage. Follow narrower requests such as build-only or draft-only.

For distribution, follow [Publishing app updates](../../../docs/app-updates.md). Use [Local builds and platform signing](references/local-builds.md) for this Mac. Use [GitHub publishing](references/publishing.md) after assembling the signed artifacts. Run builds locally by default.

Run app commands and resolve app-relative paths from `apps/taxmate`. Run Git commands from the monorepo root. The publishing instructions apply when `origin` is the existing TaxMate PH release repository.

## Bump and push main

1. Check the worktree and index, refresh `origin/main` and tags, and verify the remote is `accntech/taxmate-ph`. Use a clean `main` based on `origin/main`. If main needs a fast-forward, update it with `git merge --ff-only origin/main`. If another branch or unrelated local edits are present, preserve them and resolve the release source before changing version files. Check the newest published stable version and the proposed local and remote Git tag and GitHub release. Pick a strictly newer stable `X.Y.Z` for a new release. Preflight signing identities and required tools using the local-builds reference before committing the bump.
2. From `apps/taxmate`, update `version` in `package.json` and `src-tauri/tauri.conf.json`, `[package].version` in `src-tauri/Cargo.toml`, and the `taxmate-ph` package version in `src-tauri/Cargo.lock`. The previous bump, `63d460d7`, shows the four-field pattern. Keep the Android application ID and signing identity, and verify the built Android version code increases. Run `cargo metadata --locked --format-version 1 --manifest-path src-tauri/Cargo.toml > /dev/null`, `bun run check`, and the updater browser spec with `bun run test:browser tests/browser/app-updates.spec.ts`. Stage the four version files and inspect the staged diff.
3. Show the four-file grouping, the exact proposed `chore(release): bump version to X.Y.Z` subject, and the check results. Wait for explicit approval before `git commit`, as required by AGENTS.md. If any check fails, surface it and resolve it before committing. If the bump is already committed, verify it and skip creating a duplicate.
4. Set `release_sha=$(git rev-parse HEAD)` after the approved commit, and set `tag=taxmate-ph-v$version`. Fetch `origin/main` again and confirm the exact release SHA is a fast-forward of it. Inspect the full messages of the outgoing commits with `git log "origin/main..$release_sha" --format='%H%n%B'`. If a message contains `WIP` or `work in progress` case-insensitively, show the matching commits and obtain explicit approval before pushing. Use `git push origin "${release_sha}:refs/heads/main"`. Verify main on GitHub points at the release SHA. If the push is rejected, preserve the commit and diagnose the rejection. Use a new release SHA only after rechecking its contents and rerunning the relevant checks.

## Tag and build the exact commit

1. Create and verify an annotated OpenPGP tag `taxmate-ph-vX.Y.Z` for the release SHA. Use the [release key and tagger identity](references/local-builds.md#local-keys). Confirm the local signature uses the expected fingerprint, the tagger email matches, and the peeled commit equals the release SHA. Push just the tag ref and compare the remote tag object and peeled commit with the local values.

   ~~~sh
   GIT_COMMITTER_NAME="$release_tagger_name" GIT_COMMITTER_EMAIL="$release_tagger_email" \
     git -c gpg.format=openpgp -c user.signingkey="$release_fingerprint"'!' \
     tag -s "$tag" "$release_sha" -m "TaxMate PH $version" || exit 1
   git tag -v "$tag" || exit 1
   test "$(git for-each-ref --format='%(taggeremail:trim)' "refs/tags/$tag")" = "$release_tagger_email" || exit 1
   test "$(git rev-parse "refs/tags/${tag}^{commit}")" = "$release_sha" || exit 1
   git push origin "refs/tags/${tag}:refs/tags/$tag" || exit 1
   git ls-remote --tags origin "refs/tags/$tag" "refs/tags/${tag}^{}"
   ~~~

   If the tag already exists, compare the signed tag object, signer, tagger email, and peeled SHA with the intended release. Fetch the existing tag if needed and reuse it only if it matches. A tag collision or published release with different contents needs user direction. Check [GitHub tag verification](references/publishing.md#verify-the-tag-on-github) after pushing to catch identity problems early.
2. Use separate `git archive` trees of the release SHA under ignored `output/` paths. This keeps platform build changes and generated Android files out of `main`. Assemble the five targets in a dedicated asset directory for that version and SHA. Before staging macOS assets for publication, complete [Developer ID signing, notarization, and Gatekeeper verification for both architectures](references/local-builds.md#macos-arm64-and-intel).
3. Follow the publishing reference to generate the updater manifest from verified artifact signatures, write release notes from the previous release diff, upload and verify every asset on a GitHub draft, and require GitHub to report the exact tag as Verified before publishing as latest when requested. Report the release link, version, tag and SHA, local and GitHub tag verification, platform signing results, macOS notarization and Gatekeeper results for each architecture, and any install or update checks that could not run.

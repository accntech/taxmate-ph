# Local device pairing and sync verification

Use two native TaxMate installations and synthetic eBIRForms data. Record the build, OS versions, adapters, connection method and outcomes. Use a Wi-Fi or Ethernet IPv4 subnet that allows peer connections for the LAN checks.

The sharing scope is eligible taxpayer profiles, draft and unfiled final returns, archive and deletion markers, filing status and history, payment receipts, corrections, validated portable filing XML, manual TIN Library entries and supported VAT Relief listings. Form 1601-EQ supports field-level merging. Other eligible forms use whole-copy review. Alphalist data remains local because the current shared workspace cannot establish per-account ownership. Sync preserves filing evidence when a working copy is archived or removed. Suite workspace accounts, passwords, pairing keys, dispatcher settings and machine paths stay on their originating device.

## Nearby devices and matching codes

1. Open **Settings → Data & storage → Sync devices** on both devices. Allow local-network access when prompted. Choose **Make discoverable** on A. Check that B lists A under the temporary label on A’s screen and that A does not list itself. Repeat with A and B swapped.
2. On B, choose **Pair** beside the label. Compare all six digits, including leading zeros. Confirm on only one device and verify it waits. Confirm on the other and verify both become connected. Cancel on a mismatch.
3. Close and reopen the dialog after connecting. Save a synthetic draft and verify the peer automatically receives it. Disconnect on either device. Verify the other leaves the connected state after the transport detects loss.
4. Restart both apps. Make A discoverable again. Verify its temporary label changed. On B, choose **Connect** under **Paired devices** and select A’s current label if prompted. Both devices show the sharing scope and require **Accept connection**. Neither displays a new comparison code.
5. Disconnect and choose **Forget** on B. A’s saved connection fails. Pair again and verify both screens require a fresh comparison.

## Android emulator and the development desktop app

The Android emulator runs on a virtual subnet. Use **Nearby devices** with the desktop as the discoverable device. The emulator route does not extend LAN QR or Bluetooth.

1. From `apps/taxmate`, launch the desktop with `TAXMATE_EMULATOR_SYNC=1 bun run tauri dev`. Start the Android emulator, then run `bun run tauri android dev --no-watch -c '{"build":{"beforeDevCommand":""}}'` in another terminal to share the existing dev server. If ADB restarted, restore the webview connection with `adb -s emulator-5554 reverse tcp:1420 tcp:1420` using the active emulator serial.
2. Open **Settings → Data & storage → Sync devices** on both. Choose **Make discoverable** on the desktop. On Android, select **Pair** beside the matching temporary label. Verify the six digits on both screens before approving. Use synthetic records for transfer checks.
3. For a saved device, make the desktop discoverable again, choose **Connect** on Android and accept on both screens. To test cancellation, stop discovery and verify the label disappears within a few seconds.

Only debug builds include this route. While discoverable, the opted-in desktop binds UDP and TCP port 41421 on IPv4 loopback. The emulator queries the host alias `10.0.2.2` for the temporary label. The connection uses the normal pairing handshake and approvals. Real devices continue to use the normal local network checks.

## Direct QR and Bluetooth

- Keep both devices on the same IPv4 subnet and block multicast while allowing direct peer connections. Choose **Show LAN QR** on A and **Scan QR code** on B. Verify the same code comparison and both approvals are required. Repeat with **Choose QR image** and an image containing the complete invitation. Try an expired, edited or previously consumed invitation and verify it cannot authorize a connection.
- On a desktop with Bluetooth enabled, choose **Show Bluetooth QR**. On Android, turn off Wi-Fi and cellular data while keeping Bluetooth enabled, then scan the desktop QR. Grant camera and nearby-device access when prompted. Verify connectivity, both approvals and bidirectional sync. Retry after a radio interruption with a fresh Bluetooth QR.
- Deny camera permission and import an invitation image instead. Deny local-network permission and test that the Bluetooth flow remains available. Deny Android nearby-device permission and verify the error explains what to grant before retrying.
- Record time to discover, time to pair and time to deliver one representative draft and a batch of 100 drafts over each transport. Verify hashes and visible data on both ends. Bluetooth throughput depends on negotiated packet size and radio conditions. Inspect the network during Bluetooth testing to confirm records travel via Bluetooth when Wi-Fi and cellular data are off.

## Record and conflict checks

- Seed separately created returns for the same taxpayer, branch, form revision and period. First verify **Keep both**. Then use an independent fixture and verify **Merge drafts** displays both saved values for differences before producing one logical draft.
- Start with one common Form 1601-EQ draft. Save ₱100 surcharge on A and ₱50 interest on B while disconnected. Reconnect and verify automatic merge, ₱150 penalties and no review prompt. Different edits to the same value require side-by-side review. Confirming that value preserves other compatible edits.
- Delete a shared draft on A while editing it offline on B. Reconnect and verify the deletion and edited version are both visible and the draft is held from filing during review. Exercise **Keep edited draft**, **Confirm deletion** and **Review later**, including equivalent and opposed offline decisions. Verify archived and deleted working copies retain existing filing history.
- Save an eligible unfiled final return. Verify its status on the peer. Mark a shared return filed, verify the matching history and portable XML where present, and confirm the stale original cannot be sent once the filing is known. Do not send a test return to BIR. Use local fixtures or the test transport.
- Open an editor and type without saving as a peer update arrives. Preserve the unsaved input and detect the newer saved version at the next write. Verify suite accounts and local credentials stay unchanged.

- With the two copies visible, disconnect both devices. Merge on A and edit the surviving source on B. Verify both inputs remain available for review on reconnect. Repeat after B has received the merge and verify subsequent edits and deletion never recreate the absorbed copy.
- Add and edit a manual TIN entry and a VAT Relief owner with a listing. Reopen the destination workspace and check the linked entries. Exercise concurrent edits and deletion, and check that the Alphalist workspace is unchanged.
- Use synthetic attempts to test an uncertain outcome followed by a verified not-filed review. Only the matching attempt should release its hold. A merged-away duplicate should never block the current survivor.

## Failure and recovery checks

- Cancel on either device, close the dialog while waiting, or let the pairing comparison expire. Verify no usable trust or record exchange from one-sided approval. An unused discoverable session and QR invitation expire after two minutes.
- Select an unrelated device as a saved peer’s destination. A key mismatch ends reconnect and requires an explicit pairing attempt.
- Switch networks while connected. After the session ends, rejoin the eligible network and reopen discovery. Verify an unchanged repeat sync transfers zero record payloads, and a save during the initial exchange reaches the peer.
- Restore a TaxMate backup on a test installation. Verify the previous pairing cannot reconnect. The separate encrypted pairing store is excluded from the portable backup. Check that a known deletion does not quietly reappear as an editable draft.
- If LAN discovery returns no peers, check firewall, multicast support, network isolation and local-network permissions. QR can bypass blocked multicast when direct peer connections work. IPv6-only networks and routed LAN connections are outside this implementation.
- For a shared return with the other device disconnected or still syncing, verify **Cancel** in the filing warning produces no attempt. **Send anyway** then uses normal filing checks. Preserve independent filing attempts for review if both devices sent while disconnected.

## Automated coverage and physical verification

From `apps/taxmate`, run `cargo test --manifest-path src-tauri/Cargo.toml --lib device_sync`, `bun run check` and `bun run test:browser tests/browser/device-sync.spec.ts`. Rust tests exercise the encrypted protocol over loopback. Browser tests simulate native command results. Android Rust cross-check, Kotlin compilation and manifest merge help verify platform integration.

The physical two-device checks remain pending. They cover multicast and Bluetooth delivery, throughput, camera behavior, platform permission dialogs and manufacturer-specific Bluetooth behavior. Record the combinations actually checked before claiming support.

## Implementation notes

- An approved foreground connection uses Noise XX over local IPv4 TCP or Bluetooth. The handshake binds the sharing scope and protocol revision. The desktop Bluetooth role connects to an Android peripheral. Bluetooth reconnection needs a new QR invitation.
- The SQLite journal stores immutable revisions, including old values and deletion markers. A paired device that accepts the scope can receive that history. Disconnecting or forgetting the device does not erase delivered records. Backups retain revision history and pending reviews.
- Both devices compare revision identifiers, request missing records, and acknowledge durable writes. Changing a draft sends a new revision, not a sequence of keystrokes. The first edit after merging two drafts includes the recalculated merged base. This distinguishes a later edit from one made without seeing the merge.
- The editor runtime recalculates merged 1601-EQ drafts. Currency formatting differences such as 1,000.00 and 1000 compare equally. A blank and a zero remain distinct. Incompatible or unsupported merge inputs require copy-level review.
- A portable filing XML artifact must pass validation and the 3 MiB size limit. Some history records therefore carry only metadata. Sync cannot verify a disconnected peer’s latest filing state. Both devices can proceed independently after the warning.
- The current automated transport checks use two temporary SQLite stores and an encrypted loopback connection. They exercise live commits, replay, offline decisions, duplicate merges, filing holds and restore invalidation. Use synthetic data until physical verification and the privacy review are complete.

# Local device pairing and sync verification

Use synthetic eBIRForms data and two native TaxMate installations, plus a third installation for the relay checks. Record the build, OS versions, adapters, connection method and outcomes. Use a Wi-Fi or Ethernet IPv4 subnet that allows peer connections for the LAN checks.

The sharing scope is eligible taxpayer profiles, their filing checklists, draft and unfiled final returns, archive and deletion markers, filing status and history, review outcomes and evidence references, payment receipts, corrections, validated portable filing XML, manual TIN Library entries and supported VAT Relief listings. Form 1601-EQ supports field-level merging. Other eligible forms use whole-copy review. Alphalist data remains local because the current shared workspace cannot establish per-account ownership. Sync preserves filing evidence when a working copy is archived or removed. Suite workspace accounts, passwords, pairing keys, dispatcher settings and machine paths stay on their originating device.

## Sync devices

1. Open **Settings → Data & storage → Sync devices**. A device with saved peers opens to the paired list. Check that **Connect** is available, **Forget device** is in the row menu and **Sync activity** starts collapsed. Reviews and pending changes should be visible in the summary. Expand it to check counts and resolve a review.
2. Choose **Add device** if the paired list is shown. For a first pairing this step opens directly. Check **What syncs** before starting. On a narrow screen, check that the QR code, camera and nearby discovery each use the dialog content on their own.
3. Choose **Find nearby devices** on both devices. Allow local-network access when prompted. Choose **Make discoverable** on A. Check that B lists A under the temporary label on A’s screen and that A does not list itself.
4. On B, choose **Select** beside the matching label. Compare all six digits, including leading zeros. Cancel on a mismatch. A should have no approval button yet. Choose **Request sync** on B, then **Accept and sync** on A. Check that B saves A automatically and both connect. Repeat with A and B swapped.
5. Close the dialog after connecting. Save a synthetic draft and verify the peer automatically receives it. Disconnect on either device. Check that sync stops and the devices remain paired.
6. Restart both apps. On A, choose **Connect** beside B, then **Make discoverable**. Only B should be able to reconnect through this option. Verify its temporary label changed. On B, choose **Connect** and select A’s current label if prompted. Both sides should verify their saved keys and connect without a comparison or approval prompt.
7. Disconnect and choose **Forget device** on B. A’s saved connection should fail. A fresh pairing requires verification again.

## Three connected devices

1. Connect A to C. On C, choose **Add device** and pair B, or choose **Connect** for a saved B. Complete one pairing request at a time. Verify C shows A and B as separate connected rows. Cancel a new request and close the dialog. Both established connections should remain active.
2. Leave A and B unpaired with each other. Edit a profile on A and verify it reaches C and then B. Repeat from B. Save on C and verify both peers receive the change. Check that the counters settle and the same revisions do not circulate again.
3. Disconnect A from the network. Verify C shows A reconnecting and B connected. Save on B, check C, then restore A’s network within two minutes and check that A catches up. Repeat with **Stop reconnecting** or **Disconnect** on A’s row. B should stay connected and keep syncing.
4. Edit one profile differently on all three devices while offline. Reconnect both peers to C. Resolve the first pair of conflicting edits and check that the third edit remains available for review. Resolve the second decision and verify all three copies converge.
5. With an already shared return, verify the filing warning remains available while one trusted device is disconnected or catching up. Cancel the warning without sending. Check that an unrelated connection error does not make a completed review appear to fail.
6. Repeat with LAN and Bluetooth together. On hardware that supports multiple Bluetooth links, connect two separate desktops to an Android device. Verify that a duplicate invitation for one peripheral cannot end the existing link. Check independent recovery and teardown on each device.
7. Connect A and B directly as well, so every device has two peers. Disconnect all three, save a different name on each for the same synthetic profile, then save the same final name on all three. Restore all three links. Verify that sync activity settles with no pending changes or reviews. Restart and reconnect, then edit the profile once on A. B and C should receive that edit and all counters should stop changing again.

Use the updated build on all three devices for the triangle check. TaxMate combines matching values in a consistent order based on the original edits. It keeps older sync history so later edits and saved review decisions can still refer to it.

## Android emulator and the development desktop app

The Android emulator runs on a virtual subnet. Use **Nearby devices** with the desktop as the discoverable device. The emulator route does not extend LAN QR or Bluetooth.

1. From `apps/taxmate`, launch the desktop with `TAXMATE_EMULATOR_SYNC=1 bun run tauri dev`. Start the Android emulator, then run `bun run tauri android dev --no-watch -c '{"build":{"beforeDevCommand":""}}'` in another terminal to share the existing dev server. If ADB restarted, restore the webview connection with `adb -s emulator-5554 reverse tcp:1420 tcp:1420` using the active emulator serial.
2. Open **Settings → Data & storage → Sync devices** on both. Choose **Add device** if shown, then **Find nearby devices** on both. Make the desktop discoverable. On Android, select the matching temporary label, verify the digits and choose **Request sync**. Accept on the desktop. Use synthetic records for transfer checks.
3. For a saved device, choose **Connect → Make discoverable** on the desktop. Choose **Connect** on Android and verify both resume without a prompt. To test cancellation, stop discovery and verify the label disappears within a few seconds.

Only debug builds include this route. While discoverable, the opted-in desktop binds UDP and TCP port 41421 on IPv4 loopback. The emulator queries the host alias `10.0.2.2` for the temporary label. Recovery uses the same TCP endpoint without advertising the label again. Real devices continue to use the normal local network checks.

## Direct QR and Bluetooth

- Keep both devices on the same IPv4 subnet and block multicast while allowing direct peer connections. Choose **Show QR code** on A and **Scan QR code** on B. Verify that B shows the code and waits. Compare it with A, choose **Accept and sync** on A and check that both save the pairing automatically. Repeat with **Other QR options → Choose QR image** and an image containing the complete invitation. Try an expired, edited or previously consumed invitation and verify it cannot authorize a connection.
- On a desktop with Bluetooth enabled, choose **Other QR options → Show Bluetooth QR**. On Android, turn off Wi-Fi and cellular data while keeping Bluetooth enabled, then scan the desktop QR. Grant camera and nearby-device access when prompted. Verify that only the desktop needs to accept. Test bidirectional sync and automatic recovery after a brief radio interruption.
- Deny camera permission and import an invitation image instead. Deny local-network permission and test that the Bluetooth flow remains available. Deny Android nearby-device permission and verify the error explains what to grant before retrying.
- Record time to discover, time to pair and time to deliver one representative draft and a batch of 100 drafts over each transport. Verify hashes and visible data on both ends. Bluetooth throughput depends on negotiated packet size and radio conditions. Inspect the network during Bluetooth testing to confirm records travel via Bluetooth when Wi-Fi and cellular data are off.

## Idle and live sync checks

- After both updated devices show **Synced**, leave them connected for a minute. Verify that the transfer worker exchanges only small encrypted connection checks. Neither device should exchange record inventories, advance its last sync time, or increase its record counts while idle.
- Save a change on each side in turn, then save different records on both devices at once. Check delivery in both directions without reopening the dialog. A save with no record changes should leave the peer idle. Disconnect while idle from each side and check that neither device starts automatic recovery.
- Close the dialog and leave the app visible. Verify that no `device_sync_records` summary requests run while idle, including across a heartbeat. Change a checklist on the peer and check that reminders update without overwriting a local edit. Resolve a conflict offline and verify that the pending count updates.
- Connect to an older build with the same sharing scope. Verify that both sides still exchange changes through the original polling loop.

## Record and conflict checks

- Use builds with the same sharing scope on both devices. Version 5 adds filing reviews. Update both devices before pairing or reconnecting. Save a deadline before connecting, then verify the matching taxpayer and branch on the peer. Change the date with the other device’s checklist open. Record a submission and verify that the reminder and deadline disappear. Clear the submission to bring them back. Concurrent offline checklist edits require choosing one complete copy.

- Seed separately created returns for the same taxpayer, branch, form revision and period. First verify **Keep both**. Then use an independent fixture and verify **Merge drafts** displays both saved values for differences before producing one logical draft.
- Start with one common Form 1601-EQ draft. Save ₱100 surcharge on A and ₱50 interest on B while disconnected. Reconnect and verify automatic merge, ₱150 penalties and no review prompt. Different edits to the same value require side-by-side review. Confirming that value preserves other compatible edits.
- Delete a shared draft on A while editing it offline on B. Reconnect and verify the deletion and edited version are both visible and the draft is held from filing during review. Exercise **Keep edited draft**, **Confirm deletion** and **Review later**, including equivalent and opposed offline decisions. Verify archived and deleted working copies retain existing filing history.
- Save an eligible unfiled final return. Verify its status on the peer. Mark a shared return filed, verify the matching history and portable XML where present, and confirm the stale original cannot be sent once the filing is known. Do not send a test return to BIR. Use local fixtures or the test transport.
- Using the test transport, sync an uncertain attempt. In **Sync activity**, open **Review** for the matching taxpayer, form and period. Check each attempt against the synthetic records. **Review later** must leave the warning and the submission block in place. A pending send can only be reviewed on its original device after the send stops.
- Choose **Not filed** and enter a reference. Verify that **Save review** clears both warnings after sync without sending a return or deleting history. Repeat with **Filed** and confirm a duplicate original stays blocked. A recorded upload cannot be marked **Not filed**. If new attempts arrive while the dialog is open, verify that saving the old review fails and the new attempts remain visible when reopened.
- Open an editor and type without saving as a peer update arrives. Preserve the unsaved input and detect the newer saved version at the next write. Verify suite accounts and local credentials stay unchanged.

- With the two copies visible, disconnect both devices. Merge on A and edit the surviving source on B. Verify both inputs remain available for review on reconnect. Repeat after B has received the merge and verify subsequent edits and deletion never recreate the absorbed copy.
- Add and edit a manual TIN entry and a VAT Relief owner with a listing. Reopen the destination workspace and check the linked entries. Exercise concurrent edits and deletion, and check that the Alphalist workspace is unchanged.
- Use synthetic attempts to test an uncertain outcome followed by a verified not-filed review. Only the matching attempt should release its hold. A merged-away duplicate should never block the current survivor.

## Failure and recovery checks

- Cancel on either device, close the dialog while waiting, or let the pairing comparison expire. Verify that an unanswered request cannot save the pairing or exchange records. An unused discoverable session and QR invitation expire after two minutes.
- Select an unrelated device as a saved peer’s destination. A key mismatch ends reconnect and requires an explicit pairing attempt.
- Interrupt the connection twice while both apps remain open. Rejoin the original network with the same recipient address within two minutes. Verify automatic recovery without public discovery or a prompt, including with the dialog closed. Check that a save during the outage reaches the peer and that an unchanged repeat sync transfers zero record payloads.
- During recovery choose **Stop reconnecting**. Verify that the device stays disconnected. Repeat with a timeout, a new address and an app restart. Use **Connect** with fresh discovery after the old route expires.
- Restore a TaxMate backup on a test installation. Verify the previous pairing cannot reconnect. The separate encrypted pairing store is excluded from the portable backup. Check that a known deletion does not quietly reappear as an editable draft.
- If LAN discovery returns no peers, check firewall, multicast support, network isolation and local-network permissions. QR can bypass blocked multicast when direct peer connections work. IPv6-only networks and routed LAN connections are outside this implementation.
- For a shared return with the other device disconnected or still syncing, verify **Cancel** in the filing warning produces no attempt. **Send anyway** then uses normal filing checks. Preserve independent filing attempts for review if both devices sent while disconnected.

## Automated coverage and physical verification

From `apps/taxmate`, run `cargo test --manifest-path src-tauri/Cargo.toml --lib device_sync`, `bun run check` and `bun run test:browser tests/browser/device-sync.spec.ts`. Rust tests exercise the encrypted protocol over loopback. Browser tests simulate native command results. Android Rust cross-check, Kotlin compilation and manifest merge help verify platform integration.

The physical two-device and three-device checks remain pending. They cover multicast and Bluetooth delivery, throughput, camera behavior, platform permission dialogs and manufacturer-specific Bluetooth behavior. Record the combinations actually checked before claiming support.

## Implementation notes

- Each authenticated device key has at most one live or recovering session. Only the pending request owns the code comparison. Closing the dialog cancels that request and keeps approved sessions running.
- The local journal includes revisions received from other devices. With A and B connected to C, a commit on either link wakes the other worker. Revisions retain their immutable IDs across hops. Review labels beginning with “Via” name the immediate sender. Pairing can share previously received history even when the original device is offline.
- **Synced** means every live link has caught up and no merge jobs are pending. The sent and received counts sum across current links. Local delivery receipts track each peer independently. A reconnect verifies the journal from the beginning and requests missing bodies only. Forgetting a device removes its receipt. Backup and restore clear all receipts.

- An approved foreground connection uses Noise XX over local IPv4 TCP or Bluetooth. The handshake binds the sharing scope and protocol revision. The desktop Bluetooth role connects to an Android peripheral. During recovery the original initiator retries with a capped delay. The receiver uses its previous TCP address or the Bluetooth service from the active session. Only the previously verified peer can resume. Recovery ends after two minutes. A new Bluetooth session requires a fresh invitation.
- Connect and reconnect start a full catch-up. Updated peers advertise support for wake messages in their encrypted manifests. Once caught up, the worker waits for a local journal or dirty-marker commit, a peer wake, or a session interruption. It checks for new revisions after the SQLite writer releases its lock. The LAN connection uses a 15-second heartbeat. The Bluetooth stream uses a 4-second heartbeat because Android queues data until the desktop reads it, so a save can wait for the next exchange. Heartbeats carry no record inventory. Peers without wake support retain the 900 ms polling loop.
- The main window reads the sync summary on startup and when it becomes visible again. Local commits, review decisions, progress and connection changes send a payload-free `taxmate-sync-changed` event. The UI combines events that arrive during a refresh into one follow-up read. A failed merge calculation retries with increasing delays while work remains pending.
- The pairing dialog subscribes to `taxmate-pairing-changed` before opening discovery. Check that an idle device list makes no periodic `device_sync` status requests. Peer additions, updates, removal, expiry, network changes affecting the list, and pairing transitions trigger a fresh snapshot. Returning to the foreground also refreshes the dialog. Repeated mDNS announcements renew the peer lifetime without waking the UI.
- While advertising or displaying a QR invitation, the seconds count down locally. The native monitor still accepts connections and enforces expiry while the webview is suspended. Only the debug Android emulator sends periodic UDP discovery queries to its desktop host.
- The SQLite journal stores immutable revisions, including old values and deletion markers. A paired device that accepts the scope can receive that history. Disconnecting or forgetting the device does not erase delivered records. Backups retain revision history and pending reviews.
- Both devices compare revision identifiers, request missing records, and acknowledge durable writes. Changing a draft sends a new revision, not a sequence of keystrokes. The first edit after merging two drafts includes the recalculated merged base. This distinguishes a later edit from one made without seeing the merge.
- The editor runtime recalculates merged 1601-EQ drafts. Currency formatting differences such as 1,000.00 and 1000 compare equally. A blank and a zero remain distinct. Incompatible or unsupported merge inputs require copy-level review.
- A portable filing XML artifact must pass validation and the 3 MiB size limit. Some history records therefore carry only metadata. Sync cannot verify a disconnected peer’s latest filing state. Both devices can proceed independently after the warning.
- The automated transport checks include three temporary SQLite stores with two simultaneous encrypted loopback connections. They exercise live commits, replay, offline decisions, duplicate merges, filing holds and restore invalidation. Use synthetic data until physical verification and the privacy review are complete.

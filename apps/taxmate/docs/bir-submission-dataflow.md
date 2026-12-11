# BIR return submission dataflow

TaxMate saves working returns and prepared revisions as structured records in
SQLite. **Download XML** creates a file at the chosen destination. **Send to BIR**
uses the legacy SFTP path with a revision-specific installer payload and filename.
Live BIR acceptance and Windows ANSI byte parity remain unverified.
[Serializer coverage tests](../src/tests/lib/legacy/submission-payload.test.ts),
[installer references](bir-source-register.md).

The dispatcher client version defaults to `7.9.6.0`. Users can select another
version under **Settings → Dispatcher settings**. BIR RMC 104-2026 allows
continued use of `7.9.6.0` for returns outside the enhancements and corrections
listed for `7.9.6.2`. Acceptance of TaxMate uploads with either dispatcher
version remains unverified for those affected returns.
[BIR RMC 104-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20104-2026%20Digest.pdf)

| Revisions | Submission scope |
| --- | --- |
| 1704, 1706, 1707 and 1707-A | Compatible original and amended returns, with the date, transaction or property identifiers, and schedule fields required by each installed revision. |
| 1800 and 1801 | Both catalog revisions of each form, within their applicable periods and installed schedule capacity. |
| 2000 and 2000-OT | Both catalog revisions of each form. The June 2006 Form 2000 supports Section A constructive affixture for DS125. |
| 2200-A, 2200-AN, 2200-C, 2200-M, 2200-P, 2200-S and 2200-T | Revisions that have a production route and an installer-format encoder. For older rates, locations, product subcategories and payment methods, the encoder checks representability before handing off to the transport. |

The July 1999 Form 1706 sender uses the property's Item 14A RDO and the title
number in the installer filename. TaxMate reserves the next amendment filename
locally and stops before transport when it cannot represent Item 30E or match
the installer computation. [BIR eBIRForms catalog](https://www.bir.gov.ph/ebirforms)

The January 2018 Form 2000 encoder uses constructive affixture. It stops before
transport when the installer would calculate a different amount or could not
represent a documented tax term. The January 2018 Form 2000-OT encoder applies
the same compatibility check to shares and property computations.
[BIR RMC 48-2024 and Annexes](https://www.bir.gov.ph/2024-Revenue-Memorandum-Circulars)
· [BIR RMC 33-2021](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2033-2021%20%281%29.pdf)

The January 2020 Form 2200-A, January 2018 Form 2200-AN, January 2018 Form
2200-M, and January 2020 Form 2200-P remain preparation-only. The verified
7.9.6.2 installer has no production SFTP folder for those revision keys.
[Native production route checks](../src-tauri/src/submission.rs)

## Save, prepare, download, and submit

| Action or outcome | What TaxMate stores or does |
| --- | --- |
| **Save draft** | Save structured form values in SQLite. |
| **Prepare locally** | Validate and save a prepared revision in SQLite. A download from that revision uses its frozen values after an edit or restart. |
| **Download XML** | Generate XML for the requested working or prepared revision. For a filed return, retrieve exact captured bytes when the artifact can be attributed to that filing. |
| **Send to BIR** | Validate the installer payload, run the native filing guard, and transactionally reserve an attempt and its amendment number. A recorded upload blocks another send of the same payload or another original for that filing identity. Encrypt the installer payload and send it from memory. |
| **Uploaded** | Commit the filing snapshot, XML evidence, transport outcome, and the matching working revision status together. Keep a newer working revision if the original changed. |
| **Delivery uncertain** | Preserve the reservation and block another send for the filing until review resolves the outcome. A failure to save the local outcome after transport also leaves the attempt unresolved. |
| **BIR acknowledgment** | Record evidence separately from an SFTP transfer. The applicable BIR channel determines acknowledgment. [RMC 141-2022](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20141-2022%20%281%29.pdf) |

The app imports legacy history and artifacts from `submitted-returns/`,
`pending-filing-capture/`, `confirmed-filing-capture/`, `savefile/`, and
`IAF_RDO_Copy/`. Those paths are migration inputs. SQLite holds submission
diagnostics, and the saved dispatcher and return-copy passwords are encrypted
with a key protected by the OS.

## Filing after a restore

When a user restores a backup, TaxMate preserves available filing evidence and
amendment reservations from the receiving installation before applying the
archive. It merges recorded 1601-C payment corrections and removals from both
histories. If both copies contain different corrections to the same receipt,
TaxMate stops the restore and keeps the receiving database. Every successful
restore creates a review marker. The native send command checks
the current filing identity and requires independently reviewed evidence where
the restored history may be older than the last activity. New drafts are
subject to the same check. The review records the reference and any known
amendment number. Sending requires a separate action.

A new installation has no visibility into later filings on a different
device. Review current records from the applicable filing channel or the
latest submitting installation before sending. TaxMate blocks the send while
the evidence is missing or conflicts with an existing filing. Restore and
review do not initiate an upload. The local guard covers competing commands
using the same data store. Separate installations need a submitting-device
handover or a shared filing authority.

If the dispatcher requires eFPS or disallows SFTP, use the applicable BIR
channel. [BIR eServices](https://www.bir.gov.ph/eServices) ·
[BIR software certification guidance](https://bir-cdn.bir.gov.ph/local/pdf/RMO%20NO.%208-2019.pdf)

## Implementation references

| Responsibility | Code |
| --- | --- |
| Form and output | [Return workspace](../src/lib/ebirforms/ebirforms-workspace.svelte.ts), [installer payload encoders](../src/lib/legacy/submission-payload.ts), [Tauri request and receipt types](../src/lib/tauri/submission.ts) |
| Native submission and restore | [Native submission workflow](../src-tauri/src/submission.rs), [credential storage](../src-tauri/src/submission-passwords.rs), [submitted-return history](../src-tauri/src/return_history.rs), [restore review](../src-tauri/src/submission-restoration.rs), [encrypted backup and restore](../src-tauri/src/app-data-backup.rs) |
| Local records and PDF | [Working-return storage](../src-tauri/src/working_returns.rs), [return report](../src/lib/printing/return-report.ts), [TaxMate implementation guide](verification/taxmate-implementation-guide.md#verify-locally) |

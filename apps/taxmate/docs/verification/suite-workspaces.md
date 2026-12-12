# Alphalist, VAT Relief and shared records

## Integration scope

The sources are the user-supplied `../alphalist` and `../vat-relief` projects.
Their calculation, validation, DAT/CSV/DBF, workbook and PDF implementations
provided the basis for `src/lib/alphalist` and `src/lib/vat-relief`. Alphalist
can restore source backups. VAT Relief imports CSV entries from the listing.

| Route | Purpose |
| --- | --- |
| `/alphalist` | Nine form families and sixteen schedules, withholding entries, compensation calculations, DAT/CSV/XLSX exports, certificates and backup tools |
| `/vat-relief` | Sales, purchases, imports and services listings, VAT calculations, CSV import, DAT export, listing print and archives |
| `/tin-library` | Independent shared directory, search, manual corrections, DBF/JSON import and JSON export |
| `/ebirforms/taxpayers` | Canonical taxpayer profiles used by all three modules |

## Generated ZIP files

On desktop, generate a filing from Alphalist or a quarter from VAT Relief.
Rename the ZIP in the save dialog. After the write completes, **Show in folder**
should select that file in the system file manager. **Not now** should leave
the file saved and return focus to **Generate**. Canceling the picker or a
failed write should never offer to open the folder. Browser downloads and
mobile saves keep the save confirmation without a desktop folder action.

## Ownership and compatibility

`src/lib/tauri/profile-store.ts` remains the canonical taxpayer store. The
adapters in `src/lib/profiles/linked-taxpayers.ts` project those profiles into
each source application's shape. Filings and listing month keys retain the
canonical taxpayer ID. An imported source ID is matched by TIN and branch and
remapped; current canonical details win over stale backup details. Module edits
preserve profile fields such as email and the separate second address line.

Saved branchless VAT taxpayer records must match a unique TIN. Five significant
branch digits remain visible. Legacy Alphalist DAT output rejects branches it cannot represent in its
four-digit field instead of truncating them. A taxpayer's identity is corrected
through Shared taxpayers, not by silently reassigning a filing in a module.

Deleting a shared profile does not delete existing module filings or recreate
the canonical profile on the next ordinary save. Historical owner snapshots
remain available for those records. Incomplete unused shared profiles do not
prevent an unrelated module record from being saved; a profile used by a module
must satisfy that module's required fields.

`src/lib/profiles/tin-library.ts` combines shared taxpayers, saved Alphalist
agents/recipients/entries, VAT owners/listing counterparties, and manual directory
entries. It deduplicates by nine-digit TIN plus normalized five-digit branch.
Rows without a TIN, such as foreign counterparties, are not invented as TIN
entries. Manual directory corrections take precedence for future selections;
historical transaction values and canonical taxpayer profiles are unchanged.
Alphalist and VAT entry forms read the same directory. The directory has its own
route and is not nested under either module.

Alphalist backup actions replace Alphalist records and preserve existing
canonical taxpayer details and manual directory edits. TIN Library import
merges entries by TIN and branch after validating the entire input.

## Persistence and desktop integration

`src/lib/tauri/suite-workspaces.ts` owns the typed module persistence boundary.
Browser development uses `taxmate.alphalist.v1`, `taxmate.vat-relief.v1`,
`taxmate.tin-library.v1` and `taxmate.taxpayer-profiles.v1` localStorage keys.
Native builds store taxpayer profiles, the current and previous Alphalist
workspace, local Alphalist accounts, VAT Relief, and manual TIN Library entries
in the shared `returns.sqlite3` database. Older workspace JSON from the
app-data directory and eligible WebView profiles can still be imported. The
app retains the original import sources and records malformed or conflicting
entries in the database with source details and digests. Native workspace files
over 32 MiB are streamed into SQLite for recovery. If a source exceeds SQLite's
maximum row size, its original file stays in the app-data directory and must be
backed up separately. Profiles saved only
in the old `profile/*.xml` files require an intermediate release that imports
them into SQLite. Appearance and sidebar settings stay local to the WebView.

Alphalist synchronizes filed returns and reviews remittances using structured
filing history in SQLite. New filings capture eligible SAWT rows with the filing
snapshot. Evidence available only in archived return XML is skipped during
Alphalist sync and review.

Settings can create a passphrase-protected backup or restore one into a native
installation. The backup is built from a consistent SQLite snapshot and
includes encrypted submission credentials. Restore preserves available newer
filing evidence on the target before replacing workspace records.

Native commands are namespaced to avoid collisions. Source-local account and
validator tools are retained under Alphalist. File dialogs grant access to
chosen files; there is no broad filesystem path scope. Import and persistence
size limits are 32 MiB. The existing SvelteKit static SPA, Vite/StyleX pipeline
and Tauri application entry point are retained. No iframe or separately running
source application is required.

## Design references and intentional departures

References: [DESIGN.md](../../DESIGN.md), the
[implementation guide](taxmate-implementation-guide.md), the production
Taxpayers and Tax Returns routes, and the June 2013 Form 1701 baseline.

The integration reuses the suite navigation and shell, public `Page`, `Button`,
`ButtonLink`, `Input`, `Label`, `Dialog`, and the eBIRForms `RecordTable` for the
standalone directory. The source workspaces use scoped CSS mapped to TaxMate's
theme tokens and horizontal module navigation instead of a second app sidebar.
They support narrow screens and light/dark appearance. Save guards block
navigation and conflicting actions while a write is pending; imports and
destructive replacements retain confirmation steps.

Intentional departures: the source schedule entry dialogs and grouped controls
remain in this port rather than being rebuilt as eBIRForms Sheets. VAT's source
DOM renderer is mounted with an explicit lifecycle and aborted event listeners
on route teardown; its JavaScript remains under `@ts-nocheck`, with behavioral
tests. Source calculations and template mappings are retained rather than
being recast as new tax rules.

## QAP certificates and linked drafts

For periods from January 2018, saving a QAP D1 record, including a worksheet
import, updates editable drafts for the same withholding agent and branch.
Generate a 2307 from the payee menu or use **Sync drafts** to link earlier
records. QAP saves precede draft sync and PDF download. Either later step can
be retried without saving another payee. No return is submitted by this action.

After a successful Form 2307 or 2316 export, the shared eBIRForms PDF dialog offers **Open PDF**
and **Not now**. Desktop saves register the selected file with the existing
one-use viewer command. Browser downloads preview the same bytes in a new tab.
Cancellation, a failed write and direct file delivery skip the prompt.

- [Form 2307, January 2018](https://www.bir.gov.ph/bir-forms?tab=Certificates),
  Part III, reports income by payment month and withholding for the quarter.
  Only populated lines and the corresponding total show zeros for unused months.
- [Form 0619-E, January 2018](https://efps.bir.gov.ph/efps-war/EFPSWeb_war/forms2018Version/0619E/0619e_01.xhtml),
  items 1–4 and 14, receives the month's actual withholding. The first two months
  of each calendar quarter use this form under
  [RMC 73-2018](https://bir-cdn.bir.gov.ph/local/pdf/RMC%2073-2018.pdf#page=1).
- [Form 1601-EQ, January 2018](https://bir-cdn.bir.gov.ph/local/pdf/1601-EQ%20Jan%202018%20Annex%20A.pdf#page=1),
  Part II, items 13–19, uses active QAP payments from all three months grouped
  by ATC and rate. The form calculator determines withholding. Conflicting
  rates, rounding differences and more than six lines require review.
  Items 20–21 retain the existing payment confirmation workflow per
  [eFPS steps 5–6](https://efps.bir.gov.ph/efps-war/EFPSWeb_war/help/proc1601eq.html).

The working copy tracks the last QAP inputs separately from its printable
fields. Updates preserve manual rows and stop on overlapping manual amounts.
Removing the last linked record clears the QAP amounts and keeps the draft.
Filed periods require confirmation to create a separate amended draft.
Existing period and finalization checks still apply.

## Source assets and provenance

TaxMate uses the source's BIR certificate and return PDFs with their form
artwork intact.
The source's stated public certificate references include the September 2021
Form 2316, January 2018 Forms 2306 and 2307, and July 1999 Form 2304.
The package's MIT declaration covers its application source. Template
redistribution rights remain unverified.
TaxMate generates XLSX exports from the current worksheet definitions.
No personal taxpayer data, source build output, installer or source application
workspace is included.

## Verification

Checks use synthetic records. The integration tests cover shared identity and
branch matching, incomplete profiles, deleted-profile snapshots, preservation
of eBIR-only fields, directory deduplication and overrides, import validation,
save/reload, source backup remapping, DAT export and cross-module directory
selection. Source calculation, DAT, workbook and PDF tests run
under TaxMate's Vitest configuration.

Browser references and outputs:

- `suite-linked-records.spec.ts`: linked taxpayers, source backup restore and
  directory selections at 390px and 1440px; light/dark screenshots are written
  under `test-results` by the test runner.
- `alphalist-workspace.spec.ts`: normal create/edit/save/reload/export flow.
  Includes a real BIR return PDF download and verifies the dialog closes after
  export. Vite prebundles PDF/workbook dependencies to avoid a development-only
  editor reload when an export dependency is first requested.
- `alphalist-entry-layout.spec.ts`: all sixteen schedules and compensation totals.
- `alphalist-sawt-dat.spec.ts`: SAWT output.
- Existing breadcrumbs, record workflow, explicit save and `verify:1701`
  checks guard eBIRForms behavior.

Run `bun run check`, `bun run test:run` and the browser specs listed above to
verify the current checkout. The desktop linked-record spec also checks the
VAT print view for visible totals and hidden application navigation.

Verification limits: live Tauri file-dialog, printing and installed BIR validator
flows have not been exercised in this integration. Source compatibility tests
are not a claim of official BIR acceptance. No new filing rule or PDF field
mapping has been independently certified by this source port.

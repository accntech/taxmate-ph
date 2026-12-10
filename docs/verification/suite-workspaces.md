# Alphalist, VAT Relief and shared records

## Integration scope

The sources are the user-supplied `../alphalist` and `../vat-relief` projects.
Their calculation, validation, DAT/CSV/DBF, workbook and PDF implementations
provided the basis for `src/lib/alphalist` and `src/lib/vat-relief`. Alphalist
can restore source backups. VAT Relief imports CSV entries from the listing.

| Route | Purpose |
| --- | --- |
| `/alphalist` | Nine form families and sixteen schedules, withholding entries, compensation calculations, DAT/CSV/XLSX exports, certificates, archived workbooks and backup tools |
| `/vat-relief` | Sales, purchases, imports and services listings, VAT calculations, CSV import, DAT export, listing print and archives |
| `/tin-library` | Independent shared directory, search, manual corrections, DBF/JSON import and JSON export |
| `/ebirforms/taxpayers` | Canonical taxpayer profiles used by all three modules |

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
entries in the database with source details and digests. Profiles saved only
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

## Source assets and provenance

Alphalist's package declares MIT for its application source. The supplied source
contains BIR certificate/return PDFs and five historical Excel templates; the
integration carries them without changing the form artwork. The source's stated
public certificate references include BIR September 2021 Form 2316, January
2018 Forms 2306/2307, and July 1999 Form 2304. The Excel templates are the
source's macro-free derivatives of its archived templates. Government/template
redistribution rights are not separately established by this integration, and
the package's MIT declaration is not represented as a grant for those assets.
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
- `alphalist-archived-exports.spec.ts`: five workbooks, drawings/formulas and
  historical 1604-CF DAT/workbook output.
- `alphalist-sawt-dat.spec.ts`: SAWT output.
- Existing breadcrumbs, record workflow, explicit save and `verify:1701`
  checks guard eBIRForms behavior.

Production build, Svelte checking (zero errors/warnings), native compilation and
two native Alphalist storage tests have passed. The complete Vitest run passed
all 2,032 tests in 141 files with `bun run test:run --maxWorkers=2`.
The pre-existing XML fixture was restored to its tracked LF bytes after the
Windows checkout had converted it to CRLF; its content was not changed.
`verify:1701` passed, including twelve browser checks
and 320px/390px joint-filer references. The combined archived export, schedule,
explicit-save and linked-record run passed all 23 browser tests. Final suite
verification also passed five focused SAWT, normal Alphalist and linked-record
browser checks after the branch/incomplete-profile fixes. The desktop-width
linked-record check verifies and captures VAT print media: totals remain visible
and TaxMate navigation is excluded. The print container uses CSS screen/print
visibility rather than the global HTML `hidden` rule, which otherwise suppresses
the report even when printing.

After the final export-dependency configuration change, the six combined
archived-workbook, Alphalist PDF/DAT workflow and linked-record browser tests
also passed (including the cold initial workbook export).

Verification limits: live Tauri file-dialog, printing and installed BIR validator
flows have not been exercised in this integration. Source compatibility tests
are not a claim of official BIR acceptance. No new filing rule or PDF field
mapping has been independently certified by this source port.

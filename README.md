<p align="center">
  <img src="src-tauri/icons/icon.png" alt="TaxMate PH app logo" width="112" />
</p>

<h1 align="center">TaxMate PH</h1>

<p align="center">A desktop workspace for preparing and submitting Philippine BIR returns.</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#app-tour">App tour</a> ·
  <a href="#supported-bir-forms">Supported forms</a> ·
  <a href="#pdfs-and-filing">PDFs and filing</a> ·
  <a href="#ai-agent-integration">AI agent integration</a> ·
  <a href="#run-from-source">Run from source</a>
</p>

Manage taxpayer profiles, reuse details across returns, and keep draft and final
copies by reporting period. Prepare 79 revisions of payment, withholding,
income tax, VAT, percentage tax, transfer tax, documentary stamp tax, and
excise tax forms. Eligible returns can use the legacy eBIRForms submission workflow.

![Form 1601-EQ editor showing taxpayer details, an ATC line item, and calculated tax withheld](.github/assets/return-editor.png)

*Form 1601-EQ with fictional sample data.*

## Features

| Feature | What you can do |
| --- | --- |
| Taxpayer profiles | Keep TIN, branch, RDO, address, contact, and classification details on your device. Reuse them when creating returns. |
| Form preparation | Choose from legacy and revised forms. Work through form-specific fields and schedules, select alphanumeric tax codes (ATCs), and review calculated totals, credits, remittances, or balances. |
| Validation and saved returns | Review highlighted entries, save drafts, and mark validated copies final locally. Find returns by period and status, and archive or restore working records. Enter penalty amounts manually where applicable. |
| Direct BIR submission | Send eligible, validated returns using the experimental legacy eBIRForms dispatcher and encrypted SFTP upload. Choose **Prepare locally** to save XML copies on your device. |
| PDF export | Generate BIR-layout PDFs using bundled form artwork. Exports preserve form proportions and use the paper size selected in Settings. |
| Return history | Review local drafts, finalized records, and any prior upload records. |
| Workspace preferences | Choose an eBIRForms, Teal, or Catppuccin palette, set light, dark, or system appearance, and save a default paper size. |
| AI agent integration | Connect a local MCP client to navigate the app, edit return fields, and save drafts through the desktop UI. |

## App tour

The screenshots use fictional sample records.

### Workspace home

Open eBIRForms to prepare returns or VAT Relief to prepare taxpayer listings.
The suite also includes Alphalist.

![TaxMate PH home showing return preparation and planned workspaces](.github/assets/workspaces.webp)

### Taxpayers and profiles

Find taxpayers by name or TIN. Create or edit a profile, then review its
registration, personal, or spouse details where applicable before opening the
taxpayer’s returns.

![Taxpayer list with sample profiles, search, filters, and profile actions](.github/assets/taxpayers.png)

![Taxpayer profile showing registration and personal details and actions to edit the profile or manage forms](.github/assets/taxpayer-profile.webp)

### Tax Returns and form chooser

Review a taxpayer’s saved returns, reporting periods, amounts due, and status.
Open an existing return or choose **Create return** to search the catalog by
form number, title, or category. The return’s action menu includes submission,
PDF export, and finalization.

![Saved returns with quarterly periods, draft and final status, and amounts due](.github/assets/saved-returns.png)

![Create a tax return dialog showing individual income tax form versions matching a search for 1701](.github/assets/form-chooser.png)

### Return editor

Start with taxpayer details filled in from the selected profile. Withholding
editors show ATC line items and remittance totals. Individual income tax editors
provide form-specific sections for income, deductions, credits, and
calculations. VAT and percentage tax editors provide schedules for sales,
purchases, credits, payments, or stock transactions, depending on the form.

![Form 1701A income tax editor showing an income schedule and calculated amounts for a sample sole proprietor](.github/assets/income-tax-editor.webp)

### Settings

Set the app’s appearance and default paper size. In **eBIRForms submission**,
choose a submission method, configure the dispatcher, save the two submission
passwords in the device credential store, and review the submission log.

![Settings page showing theme previews, appearance modes, and the default paper size](.github/assets/settings.webp)

## Supported BIR forms

The catalog includes 79 revisions. Confirm the revision and filing channel for
your return period in the [BIR forms directory](https://www.bir.gov.ph/bir-forms).

### Payment and monthly remittance forms

| Form | Purpose | Available revisions |
| --- | --- | --- |
| 0605 | Payment form | September 2003 |
| 0619-E | Monthly remittance of creditable income taxes withheld — expanded | January 2018 |
| 0619-F | Monthly remittance of final income taxes withheld | January 2018 |
| 1600 | Monthly remittance of VAT and other percentage taxes withheld | September 2005 |
| 1600-PT | Monthly remittance of other percentage taxes withheld | January 2018 |
| 1600-VT | Monthly remittance of VAT withheld | January 2018 |
| 1600-WP | Remittance of percentage tax on winnings and prizes | January 2010 |
| 1601-C | Monthly remittance of income taxes withheld on compensation | July 2008 and January 2018 |
| 1601-E | Monthly remittance of creditable income taxes withheld — expanded | September 2007 |
| 1601-F | Monthly remittance of final income taxes withheld | September 2005 |
| 1602 | Monthly remittance of final income taxes withheld on interest paid | August 2001 |

### Quarterly remittance forms

| Form | Purpose | Available revisions |
| --- | --- | --- |
| 1601-EQ | Quarterly remittance of creditable income taxes withheld — expanded | January 2018 |
| 1601-FQ | Quarterly remittance of final income taxes withheld | January 2018 |
| 1602-Q | Quarterly remittance of final income taxes withheld on interest paid | January 2018 |
| 1603 | Quarterly remittance of final income taxes withheld on fringe benefits | November 2004 |
| 1603-Q | Quarterly remittance of final income taxes withheld on fringe benefits | January 2018 |

### Annual information and real property forms

| Form | Purpose | Available revisions |
| --- | --- | --- |
| 1604-C | Annual information return of income taxes withheld on compensation | January 2018 |
| 1604-CF | Annual information return of income taxes withheld on compensation and final withholding taxes | July 2008 |
| 1604-E | Annual information return of creditable income taxes withheld — expanded | July 1999 and January 2018 |
| 1604-F | Annual information return of income payments subjected to final withholding taxes | January 2018 |
| 1606 | Withholding tax remittance for onerous transfer of real property | July 1999 |

### Individual income tax

| Form | Available revisions |
| --- | --- |
| 1700 | June 2013 and January 2018 |
| 1701 | June 2013 and January 2018 |
| 1701A | January 2018 |
| 1701-MS | August 2024 |
| 1701Q | July 2008 and January 2018 |

### Corporate income tax

| Form | Available revisions |
| --- | --- |
| 1702-EX | June 2013, January 2018, and January 2018 (ENCS) v2 |
| 1702-MX | June 2013, January 2018, and January 2018 CREATE |
| 1702-RT | June 2013, January 2018, and January 2018 CREATE |
| 1702-Q | July 2008, July 2008 CREATE, and January 2018 (ENCS) |

### VAT and percentage tax

| Form | Purpose | Available revisions |
| --- | --- | --- |
| 2550M | Monthly VAT declaration | February 2007 (ENCS) |
| 2550Q | Quarterly VAT return | February 2007 (ENCS) and April 2024 (ENCS) |
| 2551M | Monthly percentage tax return | September 2005 |
| 2551Q | Quarterly percentage tax return | February 2002 and January 2018 |
| 2552 | Percentage tax return for transactions involving shares of stock | July 1999 and January 2018 (ENCS) |
| 2553 | Percentage tax return for tax payable under special laws | July 1999 |

### Capital gains, transfer, documentary stamp, and excise tax

These revisions support draft preparation, validation, and local PDF export using the corresponding eBIRForms 7.9.6.2 print templates.

| Form | Purpose | Available revisions |
| --- | --- | --- |
| 1704 | Improperly accumulated earnings tax | June 2003 |
| 1706 | Capital gains on real property | July 1999 |
| 1707 | Capital gains on unlisted shares | July 1999, January 2018, and April 2021 |
| 1707-A | Annual capital gains on unlisted shares | June 2001 and April 2021 |
| 1800 | Donor's tax | July 1999 and January 2018 |
| 1801 | Estate tax | July 2003 and January 2018 |
| 2000 | Documentary stamp tax | June 2006 and January 2018 |
| 2000-OT | Documentary stamp tax on one-time transactions | June 2006 and January 2018 |
| 2200-A | Excise tax on alcohol products | April 2014 and January 2020 |
| 2200-AN | Excise tax on automobiles and non-essential goods | October 2002 and January 2018 |
| 2200-C | Excise tax on cosmetic procedures | January 2018 |
| 2200-M | Excise tax on mineral products | October 2002 and January 2018 |
| 2200-P | Excise tax on petroleum products | September 2005 and January 2020 |
| 2200-S | Excise tax on sweetened beverages | January 2018 |
| 2200-T | Excise tax on tobacco products | April 2014 and January 2020 |

## PDFs and filing

Choose **Print PDF** to save a review copy. In **Settings**, you can set the
paper size to A4, Letter, Long (8½ × 13 inches), or Legal (8½ × 14 inches).

For eligible returns, submit from TaxMate by following these steps.

1. In **Settings → eBIRForms submission**, select **Send to BIR** and save the
   **Dispatcher secret password** and **Return copy password**.
2. In **Tax Returns**, open the draft or final return’s action menu and choose
   **Submit to BIR**. TaxMate validates the return before preparing the encrypted
   upload.
3. Review the upload result and keep the BIR acknowledgment with your records.

To save XML copies on your device, select **Prepare locally** in Settings and
choose **Prepare locally** from the return’s action menu. If the dispatcher
requires eFPS, use the applicable filing channel.
[BIR eServices](https://www.bir.gov.ph/eServices)

For either Form 2552 revision, TaxMate shows **Print for manual filing** in
**Tax Returns** when the return date is July 1, 2025 or later. The January 2018
revision also uses this action if a transaction in the selected schedule is
dated July 1, 2025 or later. TaxMate validates the return before exporting a
filing copy without a draft watermark.

| Status | What it records |
| --- | --- |
| Draft | A saved working copy you can reopen and edit. |
| Final | A return that passed TaxMate validation and was marked final locally. |
| Submitted | TaxMate recorded a completed SFTP upload. Use the BIR acknowledgment to confirm filing. |

Offline tests cover the catalog's submission encoders. The payment, withholding,
and income tax encoders use the eBIRForms v7.9.6.0 installer as a reference.
The VAT and percentage tax encoders use v7.9.6.2. Live BIR acceptance and
Windows ANSI byte parity remain unverified.
[Return preparation and filing status](docs/bir-submission-dataflow.md)

## Additional workspaces

- **VAT Relief** prepares taxpayer listings for sales, purchases, importations,
  and nonresident services, with CSV import and DAT export.
- **Alphalist** will cover withholding-tax alphalists, including validation and
  related submission files.

## AI agent integration

TaxMate PH hosts a local Model Context Protocol (MCP) server inside the
desktop app on Windows, macOS, and Linux. An agent can inspect the active
screen, navigate to a taxpayer’s returns, edit fields, and verify saved
drafts.

### Connect an AI agent

In TaxMate, open **Settings → Agent bridge**, enable the bridge, and click
**Copy setup prompt**. Paste the prompt into your AI agent. Use **Copy access
token** separately when your client asks for the credential.

> Connect to the TaxMate MCP server at http://127.0.0.1:42171/mcp using
> Streamable HTTP and Bearer token authentication. If you need me to register
> the server, tell me which settings to open. Guide me to enter my TaxMate
> access token in your credential settings. Once connected, call
> taxmate_ui_query with the text "Settings" and tell me whether TaxMate responded.

The connection requires a local MCP client that supports Streamable HTTP and
bearer authentication. Keep TaxMate open while using the tools. Turn off
**Enable agent bridge** to stop access. A cloud-hosted agent needs a local
connector to reach TaxMate on your device.

### Use an existing stdio registration

Existing stdio registrations can continue to use `scripts/taxmate-ui-mcp.mjs`
with Node.js and the same **Enable agent bridge** setting. On macOS and Linux,
the adapter uses `~/.codex/taxmate-ui/agent.sock` by default. On Windows, it
reads connection settings from the running app’s local data directory.

### Use the tools

Use `taxmate_ui_query` to discover controls on the active screen. An empty
`text` value lists controls and any current status or validation messages.
When the result includes `nextOffset`, pass it as `offset` with the same query
text to retrieve more results. Pass a returned target and action to
`taxmate_ui_act`. Use `press` for buttons and links, `set_value` for editable
fields, `select` for native selects, and `key` where the control lists specific
shortcuts. Supply `args.value` for `set_value` and `select`, or `args.key` for
`key`. Query again after actions that change the screen.

With a sample taxpayer’s **Tax Returns** open, try this prompt in your agent:

> Open the most recently updated Form 0605 draft. Set Basic tax to 500.00,
> report the Total amount payable, then save and reopen the draft to verify
> the amount.

On **Tax Returns**, search for a form code and **Draft** to find that
taxpayer's working copies in last-updated order, including drafts outside the
current table page and filters. For Form 0605, **Basic tax** is editable and
**Total amount payable** shows the calculated result. Use **Save draft** and
query the saved return again to verify persistence.

For **Delete all drafts**, use `press` on **Tax Returns** to preview the
taxpayer and draft count. Ask the user to approve that deletion in the agent
conversation. Query **Confirm draft deletion** and use `confirm` with the
preview's `args.confirmationId` and the user's decision in `args.approved`.
Set `approved` to `true` only after explicit approval. TaxMate uses the
confirmation once and rechecks taxpayer ownership and draft status before
deleting.

When a control reports `requiresUserConsent` with an empty action list,
complete the action directly in TaxMate. The bridge can open a dialog for review.
Changing the bridge setting, using native file pickers, and operating external
application windows also require direct interaction.

For development on any platform, run `bun run tauri dev` and enable the bridge
in **Settings**. On macOS and Linux, `bun run tauri:agent` can also start the
bridge before the setting has been saved. A saved Off setting takes precedence.

## Run from source

TaxMate PH uses SvelteKit and Tauri. With Bun, Rust, and the platform’s Tauri
prerequisites installed, run the following from the repository root.

```sh
bun install
bun run tauri dev
```

Use `bun run dev` for a browser preview of the interface. PDF export
requires the desktop app and a Chromium-compatible browser.
See the [PDF renderer setup](src-tauri/binaries/README.md).

**Print PDF** uses the bundled artwork in [`static/forms`](static/forms)
and asks where to save the PDF.

```sh
bun run check
bun run test:run
```

For the full browser suite, install Playwright Chromium. The PDF tests also
need Poppler (`pdfinfo`, `pdftoppm`, and `pdftotext`) on your `PATH`.
The PDF inspection library is installed with the Bun development dependencies.

```sh
bunx playwright install chromium
bun run test:browser
```

Set `EBIRFORMS_CAPTURE_TEST_PDFS=1` to capture extra print previews in the
Playwright output directory. PDF tests also place their rendered PDFs and
diagnostics there.

### Release checks

See [Publishing app updates](docs/app-updates.md) for signed desktop updates
and the Android APK channel.

Record the public BIR source and applicable revision for each shipped form in the
[BIR source register](docs/bir-source-register.md).
Verify redistribution rights for bundled artwork, fonts, and other dependencies.
The bundled font terms cover [Arimo](static/licenses/arimo.txt),
[Inter](static/licenses/inter.txt), and [Source Serif 4](static/licenses/source-serif-4.txt).
Review the public source history, built installers, screenshots, and fixtures for
package-derived material and real taxpayer data before release.

# BIR source register

Source review dated 29 November 2026. This register covers RDO identifiers,
selected payment, withholding, and income-tax revisions, and the additional
preparation revisions from the 7.9.6.2 picker. See the [submission dataflow](bir-submission-dataflow.md) for
transport behavior and filing evidence.

A revision listing identifies the edition, a printed return documents fields
and schedules, and an issuance can establish a rule and its effective period.
Record each verified mapping against the exact TaxMate revision and field or
rule, the authority and page or item, the applicable tax period, and the
synthetic test that exercises it. Track artwork redistribution rights and
filing eligibility separately.

## Revenue district identifiers

The regional-office tables on pages 1–4 of RAO 6-2025 identify 124 districts. Of these, 122 fit the three-character representation used by TaxMate's profile and form validation. Numeric codes are left-padded with zeroes. RAO 1-2026 and RAO 2-2026 rename districts while retaining their codes. RAO 5-2026 changes revenue-region abbreviations. [RAO 6-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RAO%20No.%206-2025.pdf), [RAO 1-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RAO%20No.%201-2026.pdf), [RAO 2-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RAO%20No.%202-2026.pdf), [2026 RAO register](https://www.bir.gov.ph/2026-Revenue-Administrative-Orders?label=2026&type=PAGE).

Two Davao districts have four-character codes, 113A and 113B. TaxMate's three-character taxpayer and spouse profile inputs cannot represent them. Confirm form-specific handling before enabling entry and export. Substituting 113 would discard the district distinction. [RAO 6-2025, page 4](https://bir-cdn.bir.gov.ph/BIR/pdf/RAO%20No.%206-2025.pdf), [RMC 117-2026 Annex 2, page 11](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20117-2026%20ANNEX%202-compressed.pdf).

TaxMate accepts 138 identifiers in total. Its validator combines the 122 representable regional codes with 16 previously accepted identifiers retained for compatibility with saved returns and profiles. These are 43A, 43B, 113, 116 through 127, and 132. Their current use requires separate authority covering those offices or periods. The regional list alone cannot settle the status of offices outside regional supervision. [TaxMate RDO validation](../src/lib/profiles/rdo-codes.ts).

## Payment and withholding

| Scope | Public evidence | Open verification |
| --- | --- | --- |
| 0605, September 2003 | The [BIR eBIRForms catalogue](https://www.bir.gov.ph/ebirforms) identifies the revision. The [public payment form](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2061-2022%20Annex%20D.pdf) identifies its edition as July 1999. [RMC 104-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20104-2026%20Digest.pdf) adds tax type MA and ATCs MC350 and MC351. The TaxMate editor, validator and filing serializer use the matching 7.9.6.2 catalog entries. | Verify the remaining field mappings against the September 2003 form. |
| 1601-EQ, January 2018 | Page 1, Part II, items 19–30 of the [public return](https://bir-cdn.bir.gov.ph/local/pdf/1601-EQ%20Jan%202018%20Annex%20A.pdf) give row arithmetic, offsets and penalties. The [eFPS guide](https://efps.bir.gov.ph/efps-war/efpsJobaids.xhtml) indexes published instructions. | Map each TaxMate total, rounding decision and conditional requirement to the printed item and applicable regulation. |
| Expanded withholding codes | [RMO 46-2025 digest](https://bir-cdn.bir.gov.ph/BIR/pdf/RMO%20No.%2046-2025%20Digest.pdf) identifies six codes for top withholding agents paying manufacturers or direct importers of specified vehicles and parts, pharmaceuticals, or fuels, WI/WC 840, 850 and 860. [RMC 36-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2036-2026.pdf) identifies the software rollout. | Verify each code, income payment, individual/corporate treatment, rate, exceptions and effective period against the underlying regulations. A package rollout date does not establish when a tax rate takes effect. |

The outstanding tables and rules are [0605 tax types](../src/lib/forms/form-0605/tax-types.ts), [withholding definitions](../src/lib/forms/withholding/withholding-definitions.ts), [withholding rules](../src/lib/forms/withholding/withholding-rules.ts), [the shared ATC picker](../src/lib/forms/shared/editor/atc-picker.ts) and [1601-EQ ATCs](../src/lib/forms/withholding/form-1601-eq/form-1601-eq-atcs.ts). Each supported withholding revision needs its own printed return, schedules and applicable issuances.

## Individual income tax

The [BIR revision index](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2055-2021%20Annex%20A.pdf) identifies several historical editions. The eight revisions in [individual-income field metadata](../src/lib/forms/individual-income/printing/templates/fields.json) still require a field-by-field comparison. Taxpayer and spouse ownership, attachment rows and carryovers should be checked against the edition that produced the saved return. Rate periods may change within the lifetime of a printed revision.

| Printed revision | Source and scope |
| --- | --- |
| 1700, June 2013 | [RMC 26-2014](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC_26-2014.pdf) and the revision index identify the edition. Exact page and item verification remains open. |
| 1700, January 2018 | [Public form](https://bir-cdn.bir.gov.ph/local/pdf/1700%20Jan%202018%20ENCS%20v6.pdf), including Part I taxpayer type and registration. |
| 1701, June 2013 | [Public form](https://bir-cdn.bir.gov.ph/BIR/pdf/82202BIR%20Form%201701.pdf), including taxpayer and spouse columns and supporting schedules. The [TaxMate baseline](verification/1701-baseline.md) documents editor behavior and regression checks. |
| 1701, January 2018 | [Public form](https://bir-cdn.bir.gov.ph/local/pdf/1701%20Jan%202018%20final%20with%20rates.pdf) and [mandatory attachment](https://bir-cdn.bir.gov.ph/local/pdf/1701%20Attachment%20Jan%202018%20ENCSv3.pdf) for activity schedules. |
| 1701A, January 2018 | [Public form](https://bir-cdn.bir.gov.ph/local/pdf/1701A%20Jan%202018%20v5%20with%20rates.pdf), including deduction and rate options. |
| 1701-MS, August 2024 | [Public form](https://bir-cdn.bir.gov.ph/BIR/pdf/1701-MS%20August%202024%20Fillable_01.pdf) and [guide](https://bir-cdn.bir.gov.ph/BIR/pdf/1701-MS%20Guide%20August%202024%20ENCS_Final.pdf) for eligible micro and small taxpayers. |
| 1701Q, July 2008 | [Historical guide](https://efps.bir.gov.ph/efps-war/EFPSWeb_war/help/help1701q_v2.html) and revision index. Confirm item mapping for the historical layout. |
| 1701Q, January 2018 | [Public form](https://bir-cdn.bir.gov.ph/local/pdf/1701Q%20Jan%202018%20final%20rev2_copy.pdf) and [RMC 32-2018](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No%2032-2018.pdf) for quarterly income and credits. |

## Corporate income tax

| Revision or variant | Public evidence | Open verification |
| --- | --- | --- |
| 1702-EX, MX and RT, June 2013 | The [BIR revision index](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2055-2021%20Annex%20A.pdf) lists all three editions. | Obtain the applicable original public pages and schedules and map their fields individually. |
| 1702-EX, January 2018 (`1702EXv2018`) | Matching public return and schedules still to be identified. | Verify item definitions for this [TaxMate edition](../src/lib/forms/corporate-income/exempt/index.ts). |
| 1702-EX, January 2018 ENCS v2 (`1702EXv2018C`) | The [BIR revision index](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2055-2021%20Annex%20A.pdf) identifies January 2018 V2 and RMC 134-2019. | Verify item definitions and schedules against the V2 return. |
| 1702-MX, January 2018 | [Form](https://bir-cdn.bir.gov.ph/local/pdf/1702-MX%20Jan%202018%20ENCS%20Final%20with%20OSDv2.pdf) and [Part V attachments](https://bir-cdn.bir.gov.ph/local/pdf/1702-MX%20Attachment%20Jan%202018%20ENCS%20Final4.pdf). | Verify each regime's activity schedules, selectable ATCs and period-specific rate rules. |
| 1702-RT, January 2018 | [Form, page 2, Part IV, items 27–56](https://bir-cdn.bir.gov.ph/local/pdf/1702-RT%20Jan%202018%20ENCS%20Final%20v3.pdf) gives deductions, tax, credits, totals and rounding. | Independently reproduce the arithmetic, including the alternate deduction method, and check applicable rate periods. |
| CREATE-era annual variants | [RMC 50-2021](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2050-2021.pdf) identifies the C variants for affected fiscal year filers. | Verify each variant's schedule and transitional rates for the relevant fiscal period. |
| 1702Q, July 2008, January 2018 and C variant | The [revision index](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2055-2021%20Annex%20A.pdf) identifies editions. The [January 2018 form, page 2](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%203-2020%20Annex%20A%20-%201702Q%202018.pdf) gives the quarterly schedules. | Source the lists for both editions and the C variant, inspect the 2008 return, and check the correction to 1702Qv2018C in [RMC 104-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20104-2026%20Digest.pdf). |

Files awaiting independent reconstruction include the page metadata in [exempt](../src/lib/forms/corporate-income/exempt/), [mixed](../src/lib/forms/corporate-income/mixed/) and [regular](../src/lib/forms/corporate-income/regular/), the regular-return arithmetic JSON files, and the [quarterly ATC tables](../src/lib/forms/corporate-income/quarterly/).

## Additional preparation revisions from eBIRForms 7.9.6.2

The local package's active picker and individual revision resources establish the edition and section structure. TaxMate renders these local preparation PDFs from the matching eBIRForms 7.9.6.2 print HTML and images. Continuation sheets clone the original schedule tables, including separate heading and subtotal tables where present. Paired tables share the same set of records on each page. TaxMate measures the rows against the selected paper size and keeps the final record with its totals. The affected stock and annual returns use the package's last-slot OTHERS convention and print the detail of that subtotal on the attachment.

The continuation mappings record the source HTA selectors for [capital](../src/lib/forms/business-tax/packaged-data/packaged-capital-schedules.json), [transfer and documentary stamp](../src/lib/forms/business-tax/packaged-data/packaged-transfer-schedules.json), and [excise](../src/lib/forms/business-tax/packaged-data/packaged-excise-schedules.json) schedules. The [schedule importer](../scripts/import-packaged-schedule-html.ts) extracts those tables and literal row markup from the matching source script. TaxMate fills the marked cells in the imported HTML. Saved details without a corresponding source column appear immediately below their own record.

The print layouts retain the fixed ATC labels on Form 1706 and the stock returns, and the printed local and imported rate legends on January 2018 Form 2200-M. Excise schedule headers repeat the name, TIN, and branch code from the return profile where the source provides those fields. The [template importer](../scripts/import-packaged-tax-templates.ts) marks fixed labels separately from taxpayer values.

Schedule 1 rows on Form 2200-A, 2200-AN, 2200-P, 2200-S, and 2200-T use the corresponding revision's printed cells when the saved entry fits their product, date, rate, and columns. Where a row needs a continuation, the PDF identifies the attachment. The packaged schedule total or the return's tax computation remains the grand total, and the attachment totals only its own rows. The [April 2014 alcohol instructions](https://bir-cdn.bir.gov.ph/local/pdf/job_aid_how_to_fill_up_2200-A_v2014.pdf) and [April 2014 tobacco form](https://efps.bir.gov.ph/efps-war/EFPSWeb_war/formsNewVersion/2200T/tobacco.html) describe the form and schedule columns.

The July 1999 Form 1707, April 2021 Form 1707-A, legacy Form 1800, both Form 1801 editions, January 2020 Form 2200-A, both Form 2200-AN editions, September 2005 Form 2200-P, and January 2020 Form 2200-T start populated continuation schedules on separate sheets. This follows the attachment boundaries verified against the packaged HTML in Chromium. The April 2021 Form 1707-A attachment uses the source table's 900 px layout width before scaling to the selected paper, allowing issuer names to wrap in full.

The July 1999 packaged Form 1706 and 1707 print regions go directly from the declaration to machine validation. TaxMate restores the Part III grid between them using the published [Form 1706, items 39–42](https://lawphil.net/administ/bir/frms/income/1706.pdf) and [Form 1707, items 30–33](https://lawphil.net/administ/bir/frms/income/1707.pdf). The January 2018 and April 2021 Form 1707 print their packaged payment grids, including when blank. All four revisions use the existing saved payment fields.

Both importers verify their original HTAs byte-for-byte against the supplied 7.9.6.2 executable. The print template importer also verifies collected images. Generated HTML records the original template hash and excludes executable script and application controls. The [artwork register](../src/lib/printing/legacy-print-artwork-paths.json) records the packaged image path. Legacy Forms 1707-A, 2200-A, 2200-S and 2200-T use packaged full-page artwork where the original print path does. TaxMate clears the source's example field overlays, then prints actual return values. TaxMate retains the complete page artwork for these forms, including payment grids when the saved payment fields are empty. The supplied release notes provide provenance and contain no artwork redistribution grant.

For local regeneration, install the Bun dependencies and make libxml2's `xmllint` available on `PATH`. Run the following commands from the repository root using the extracted 7.9.6.2 files and their matching executable. To regenerate into a separate directory, pass its path as the third argument and copy the existing schedule mapping JSON files and artwork register into the corresponding paths there first.

```sh
bun scripts/import-packaged-schedule-html.ts EXTRACTED_DIRECTORY BIRForms.exe
bun scripts/import-packaged-tax-templates.ts EXTRACTED_DIRECTORY BIRForms.exe
```

On January 2018 Form 2200-S, saved payment details for Part IV items 27–30 print over the matching cells of the original page 1 artwork. Supplemental payment details carry saved values that have no cell or exceed the available space, including a bank name saved for item 29. [Published Form 2200-S](https://bir-cdn.bir.gov.ph/local/pdf/2200-S%20Jan%202018%20rev2.pdf)

June 2003 Form 1704 uses the original `img/jurat/1704_bottom_new.jpg` for Part III, items 35–38. The packaged print action shows that image between the community tax certificate and machine validation areas. TaxMate prints the same artwork on page 1. [BIR eBIRForms revision list](https://www.bir.gov.ph/ebirforms)

| Forms | Rule and evidence | Regression coverage |
| --- | --- | --- |
| 1704 | Historical IAET computation and CREATE cutoff. [RR 5-2021, section 6](https://bir-cdn.bir.gov.ph/local/pdf/RR%20NO.%205%20-%202021.pdf) | [Capital forms](../src/tests/lib/forms/capital-forms.test.ts) |
| 1706, 1707, 1707-A | The older 1706 and 1707 forms identify the real-property and share-transfer computations. April 2021 forms retain separate transaction and annual schedules. For the applicable January 2018 foreign-corporation bracket, apply the lower rate on the first ₱100,000 and the higher rate on the excess. [1706, July 1999](https://lawphil.net/administ/bir/frms/income/1706.pdf) · [1707, July 1999](https://lawphil.net/administ/bir/frms/income/1707.pdf) · [BIR income return directory](https://www.bir.gov.ph/bir-forms?datasetCode=3381&idTag=BIR1706&label=1706&tab=Income+Tax+Return&type=TAB+LINK) | [Capital forms](../src/tests/lib/forms/capital-forms.test.ts) |
| 1800, 1801 | Historical graduated tables and post-2017 transfer rates. Revised Form 1801 item 8 requires the decedent's residence on the date of death. [RA 8424, sections 84, 86 and 99](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/3896) · [RR 12-2018](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No%2012-2018.pdf) · [1800, January 2018](https://bir-cdn.bir.gov.ph/local/pdf/1800_Jan%202018%20ENCS_rev_final.pdf) · [1801, January 2018](https://bir-cdn.bir.gov.ph/local/pdf/1801_Jan%202018%20ENCS.pdf) | [Transfer forms](../src/tests/lib/forms/transfer-tax.test.ts) |
| 2000, 2000-OT | Monthly affixture schedules, one-time stock and property bases, statutory fractional units, and revised DS101, DS103 and DS106 rates effective July 1, 2025. Assignments, renewals, and other unlisted computations accept a verified amount. [2000, January 2018](https://bir-cdn.bir.gov.ph/BIR/pdf/BIR%20Form%20No.%202000.pdf) · [2000-OT instructions](https://bir-cdn.bir.gov.ph/local/pdf/2000-OT%20GL%20-%20revised2021.pdf) · [RR 4-2018](https://bir-cdn.bir.gov.ph/local/pdf/Digest%20RR%204-2018.pdf) · [RR 19-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20NO.%2019-2025.pdf) | [Documentary stamp formulas](../src/tests/lib/forms/documentary-stamp.test.ts) · [Populated editor and PDF](../tests/browser/expanded-form-catalog.spec.ts) |
| 2200-A, AN, C, M, P, S and T | Product schedules and tariff bases follow the relevant edition. Revised 2200-M includes domestic and imported components in Schedule 1. Rows outside configured tariff tables require an applicable rate input. [BIR excise return directory](https://www.bir.gov.ph/bir-forms?datasetCode=3381&idTag=BIR2200-A&label=2200-A&tab=Excise+Tax+Return&type=TAB+LINK) · [2200-A proof calculation guide](https://bir-cdn.bir.gov.ph/local/pdf/job_aid_how_to_fill_up_2200-A_v2014.pdf) · [2200-M, January 2018, Schedule 1](https://bir-cdn.bir.gov.ph/local/pdf/2200-M%20Jan%202018%20ENCS%20v2%20final%20version.pdf) · [RR 18-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2018-2025%20Digest.pdf) | [Excise forms](../src/tests/lib/forms/excise-forms.test.ts) |

### Excise location choices

The offline dropdowns use the **Philippine Statistics Authority (PSA), Philippine Standard Geographic Code (PSGC), third quarter 2026**. The [official publication](https://psa.gov.ph/classification/psgc) is dated September 30, 2026. The [PSA terms of use](https://psa.gov.ph/terms-of-use) license its datasets under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The [bundled snapshot](../src/lib/forms/business-tax/excise/excise-psgc-2026-q3.json) extracts names and parent assignments via the [2026-Q3 PSGC API mirror](https://psgc.billyjamesramos.com/api/v1/meta). Its 18 regions, 82 provinces, 149 cities and 1,493 municipalities reconcile with the PSA counts. It excludes population, submunicipalities and barangays, and groups cities and municipalities without a province by region. The packaged eBIRForms 7.9.6.2 controls establish the dependent region, province and city selection pattern. TaxMate stores text in the existing draft fields and accepts an unlisted name for historical locations. [Location rules](../src/tests/lib/forms/excise-location.test.ts) · [Editor and workpaper checks](../tests/browser/excise-location.spec.ts)

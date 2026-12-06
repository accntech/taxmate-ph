# BIR PDF layout and review checklist

## Establish the baseline

1. Identify the exact form revision, physical PDF page, and affected sections. Use the corresponding eBIRForms reference and the closest approved TaxMate page. In a page-by-page review, use the approved page 1 as the frame-width baseline and the approved schedule page as the layout baseline. If eBIRForms puts an attachment on an earlier page, label the corresponding section and its actual page number in the comparison.
2. Export a populated synthetic draft through **Print PDF**. Capture both outputs at comparable scale and record the field, rule, or edge that differs. Keep a copy of already approved TaxMate pages for comparison.
3. Start with the exact revision's template and shared print styles. Scope revision-specific fixes by form code and source page or schedule. Preserve item numbers, saved field IDs, calculations, and the meaning of each column.

## Apply the relevant fixes

| Area | Reusable fix and acceptance check |
| --- | --- |
| **Frame and separators** | Use the packaged frame overlay where painted content can cover a rule. Fit the frame to its contents and check that all four sides are continuous. Use the existing `data-print-section-divider` hook when a divider needs to reach the inner frame edges after scaling. Extend section, declaration, payment, and validation rules where the reference joins them. Verify that each boundary reads as one line. |
| **Matching page width** | Compare the rendered left and right frame edges on each paper size. For a schedule that shares the front page's width, reuse the front-page scale and check the mounted page for overflow. When the height limit forces further shrinking, reclaim unnecessary spacing or fix wrapped or overflowing columns before reducing type size. |
| **Header** | Use the approved header grid across the full frame. Align the form number, title, and barcode with their cells. Center the BIR masthead where the reference calls for it. Check the revision and page caption, the barcode asset and aspect ratio, and the lower rule above the next section. |
| **Amount and input boxes** | Check both the position of the box and the alignment of its value. Give amounts, totals, and tax rates a consistent right edge in each column. Keep short date segments, codes, percentages, and similar fields appropriately compact. Preserve date and description fields beside their own labels where the source places them. |
| **Schedules** | Reuse the approved table's headings, column proportions, band order, and total slots. Use source-column widths when the default sizing heuristics drift. Check that populated values and totals align with their headings. Clip long values only where the field is intended to stay on one line. Preserve pagination and totals when the schedule spans multiple pages. |
| **Payment details** | Use the existing artwork approved for that revision and place it on the correct physical page, including blank drafts when the form includes a fixed payment block. Map bank, reference, date, and amount to the image's actual boxes and printed item numbers. Verify the mapping by row and column because saved ID suffixes can differ from the printed items. Retain the Machine Validation area and a single receiving stamp. Carry values that cannot fit in the artwork into the existing supplemental section. |
| **Typography and spacing** | Match the approved print font family, size, weight, and numeric alignment. Check dense headers, tax rates, and totals directly in the rendered PDF. Adjust spacing around headings, totals, declarations, and payment blocks where needed. Preserve the output's paper fit and legibility. |

## Reuse these print paths

- Use `fitSourceFrames`, `fitPages`, and `connectPrintSectionDividers` for source bounds, print scaling, and divider placement. [Return report](../../../../src/lib/printing/return-report.ts)
- Use the revision's packaged template and shared CSS for frames, header grids, and field layout. [Print templates](../../../../src/lib/forms/business-tax/printing/packaged-print-templates) · [Packaged print styles](../../../../src/lib/forms/business-tax/printing/packaged-tax-print.css)
- Use `alignPackagedSchedule` and the source schedule styles to preserve imported tracks and fit attachments. [Schedule grid](../../../../src/lib/forms/business-tax/printing/packaged-schedule-grid.ts) · [Workpaper styles](../../../../src/lib/forms/business-tax/printing/return-workpaper.css)
- Start at `preparePaymentArtwork` in the packaged print flow. Reuse the image renderers and the existing fallback for unplaced values. Keep method labels in the artwork and reserve the fallback for additional saved details. Check asset provenance before adding artwork. [Packaged print flow](../../../../src/lib/forms/business-tax/printing/packaged-tax-print.ts) · [Payment renderers](../../../../src/lib/forms/business-tax/printing/packaged-image-payment-print.ts) · [Artwork paths](../../../../src/lib/printing/legacy-print-artwork-paths.json)

## Verify and hand off

1. Reproduce the issue in the relevant browser check when feasible. Assert observable output such as frame edges, column widths, field alignment, artwork identity, or populated slot placement. Use the focused checks for the affected revision and cover shared callers when changing a shared renderer. [Packaged PDF readability checks](../../../../tests/browser/packaged-pdf-readability.spec.ts)
2. Render the affected PDF pages on **Legal and Letter**. Inspect the actual borders, page count, and populated values, including schedules and payments when present. Exercise blank and populated optional sections and representative long values for the fields changed. Compare the rendered images of previously approved pages when the change should preserve them.
3. Refresh the affected side-by-side previews and link the updated PDF. Label each reference with its revision and actual page or section. During a page-by-page review, show the current page for approval, then advance as requested. Remove an approved revision from the pending picker after its final page is approved and retain its archived PDF.

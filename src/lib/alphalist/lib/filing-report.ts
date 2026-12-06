import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  displayName,
  filingLabel,
  formFor,
  totals,
  type Entry,
  type Filing,
  type Profile,
} from "./domain";

const formatter = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export async function buildFilingReport(
  filing: Filing,
  agent: Profile,
  records: Entry[],
) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = formFor(filing);
  const allTotals = totals(records);
  const rowsPerPage = 26;
  const pages = Math.max(1, Math.ceil(records.length / rowsPerPage));
  const ink = rgb(0.09, 0.2, 0.17);
  const gray = rgb(0.86, 0.91, 0.88);
  pdf.setTitle(`${form.id} Alphalist filing report`);
  for (let n = 0; n < pages; n++) {
    const page = pdf.addPage([842, 595]);
    function label(
      value: string,
      x: number,
      y: number,
      width: number,
      size = 9,
      options: { strong?: boolean; right?: boolean } = {},
    ) {
      const face = options.strong ? bold : font;
      let line = value.replace(/\s+/g, " ");
      try {
        face.encodeText(line);
      } catch {
        throw new Error(
          "A filing report name contains a character the PDF font does not support. CSV export preserves the full text.",
        );
      }
      if (face.widthOfTextAtSize(line, size) > width) {
        const suffix = "...";
        while (
          line.length &&
          face.widthOfTextAtSize(line + suffix, size) > width
        )
          line = line.slice(0, -1);
        line += suffix;
      }
      const offset = options.right
        ? width - face.widthOfTextAtSize(line, size)
        : 0;
      page.drawText(line, { x: x + offset, y, size, font: face, color: ink });
    }
    label(`${form.id}  ${form.title}`, 32, 548, 777, 18, { strong: true });
    label(
      `${agent.name}   |   TIN ${agent.tin}-${agent.branch}`,
      32,
      528,
      777,
      10,
    );
    label(
      `${filingLabel(filing)}   |   ${filing.amended ? "Amended" : "Original"} filing`,
      32,
      512,
      777,
      10,
    );
    page.drawRectangle({ x: 32, y: 477, width: 778, height: 21, color: gray });
    label("Schedule", 40, 484, 56, 9, { strong: true });
    label("Recipient / employee", 106, 484, 260, 9, { strong: true });
    label("TIN and branch", 379, 484, 104, 9, { strong: true });
    label("ATC", 494, 484, 59, 9, { strong: true });
    label("Recorded income (PHP)", 562, 484, 116, 9, {
      strong: true,
      right: true,
    });
    label("Tax withheld (PHP)", 684, 484, 115, 9, {
      strong: true,
      right: true,
    });
    const batch = records.slice(n * rowsPerPage, (n + 1) * rowsPerPage);
    for (const [index, entry] of batch.entries()) {
      const y = 465 - index * 15;
      const amount = totals([entry]);
      page.drawLine({
        start: { x: 32, y: y - 4 },
        end: { x: 810, y: y - 4 },
        thickness: 0.3,
        color: gray,
      });
      label(entry.schedule, 40, y, 56);
      label(displayName(entry.values), 106, y, 264);
      label(`${entry.values.tin}-${entry.values.branch_code}`, 379, y, 108);
      label(entry.values.atc_code || "", 494, y, 59);
      label(formatter.format(amount.income / 100), 562, y, 116, 9, {
        right: true,
      });
      label(formatter.format(amount.tax / 100), 684, y, 115, 9, {
        right: true,
      });
    }
    label(`Filing totals   |   ${records.length} records`, 40, 68, 495, 10, {
      strong: true,
    });
    label(formatter.format(allTotals.income / 100), 562, 68, 116, 10, {
      strong: true,
      right: true,
    });
    label(formatter.format(allTotals.tax / 100), 684, 68, 115, 10, {
      strong: true,
      right: true,
    });
    label("Alphalist workspace report", 32, 37, 350, 8);
    label(`Page ${n + 1} of ${pages}`, 650, 37, 160, 8, { right: true });
  }
  return pdf.save();
}

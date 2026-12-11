import { expect, it } from "vitest";
import { readWorkbook, writeWorkbook } from "minkexcel";
import { certificateSheetNames, exportCertificateWorksheet, previewCertificateWorksheet } from "#lib/alphalist/lib/certificate-import.ts";
import { forms, type Filing, type Profile } from "#lib/alphalist/lib/domain.ts";
import { readAlphalistWorkbook } from "#lib/alphalist/lib/worksheet-columns.ts";
import { exportWorksheet, previewWorksheet } from "#lib/alphalist/lib/worksheets.ts";

const profile: Profile = {
  id: "payer", name: "Example business", tin: "001234567", branch: "0000", rdo: "039",
  classification: "N", address: "", phone: "", signatory: "", firstName: "", lastName: "", middleName: "",
};

const filingFor = (form: string): Filing => ({
  id: "filing", profileId: profile.id, form, year: 2026, month: form.startsWith("1604") ? 12 : 6,
  amended: false, ...(form === "SAWT" ? { sawtReturn: "1701Q" as const } : {}),
});

async function fillFromGuide(bytes: Uint8Array, dataSheet: string) {
  const book = await readWorkbook(bytes);
  expect(book.worksheets.map(sheet => sheet.name)).toEqual(["Instructions", dataSheet]);
  const guide: string[][] = [];
  book.getWorksheet("Instructions")?.eachRow(row => {
    guide.push([row.getCell(1).text, row.getCell(2).text, row.getCell(3).text]);
  });
  const text = guide.flat().join("\n");
  expect(text).toContain(`Open the ${dataSheet} tab`);
  expect(text).toContain("row 2");
  expect(text).toContain("Pick another");
  const exampleHeader = guide.findIndex(row => row[2] === "Example only");
  expect(exampleHeader).toBeGreaterThan(0);
  const examples = Object.fromEntries(guide.slice(exampleHeader + 1)
    .filter(([column, , example]) => column && example)
    .map(([column, , example]) => [column, example]));
  const sheet = book.getWorksheet(dataSheet)!;
  const headings = Array.from({ length: sheet.columnCount }, (_, index) => sheet.getCell(1, index + 1).text);
  expect(Object.keys(examples).length).toBeGreaterThan(3);
  expect(headings).toEqual(expect.arrayContaining(Object.keys(examples)));
  sheet.getRow(2).values = headings.map(heading => examples[heading] ?? "");
  return { guide, text, bytes: await writeWorkbook(book) };
}

it.each(forms.map(form => ({ id: form.id, schedules: form.schedules })))(
  "shows every $id schedule and gives a working example",
  async ({ id, schedules }) => {
    const filing = filingFor(id);
    const { guide, text, bytes } = await fillFromGuide(await exportWorksheet(filing, []), "Alphalist records");
    for (const schedule of schedules) {
      expect(guide.some(row => row[0] === schedule.id && row[1] === schedule.title)).toBe(true);
    }
    expect(text).toMatch(/importing the same workbook again adds/i);
    expect(previewWorksheet(filing, await readAlphalistWorkbook(bytes)))
      .toMatchObject({ errors: [], entries: [{ schedule: schedules[0].id }] });
  },
);

it.each([
  ['1701Q', 'WI010'],
  ['2550Q', 'WV010'],
  ['2551Q', 'WB030'],
] as const)('uses a %s SAWT example that can be imported', async (sawtReturn, atc) => {
  const filing = { ...filingFor('SAWT'), sawtReturn };
  const { text, bytes } = await fillFromGuide(await exportWorksheet(filing, []), 'Alphalist records');
  expect(text).toContain(`BIR Form ${sawtReturn}`);
  expect(previewWorksheet(filing, await readAlphalistWorkbook(bytes)))
    .toMatchObject({ errors: [], entries: [{ values: { atc_code: atc } }] });
});

it("maps Form 2307 columns to source items and gives a working example", async () => {
  const filing = filingFor("SAWT");
  const { text, bytes } = await fillFromGuide(await exportCertificateWorksheet(filing), "Form 2307 records");
  expect(text).toContain("item 2");
  expect(text).toContain("item 6");
  expect(text).toContain("Part III");
  expect(text).toContain("business tax");
  expect(previewCertificateWorksheet(filing, profile, await readAlphalistWorkbook(bytes, certificateSheetNames), []))
    .toMatchObject({ errors: [], entries: [{ values: { tin: "000111222", actual_amt_wthld: "1000.00" } }] });
});

it("shows where to find the Form 2316 payroll figures and gives a working example", async () => {
  const filing = filingFor("1604C");
  const { text, bytes } = await fillFromGuide(await exportCertificateWorksheet(filing), "Form 2316 and payroll");
  expect(text).toContain("January–November");
  expect(text).toContain("item 25B");
  expect(text).toContain("Enter 0");
  expect(previewCertificateWorksheet(filing, profile, await readAlphalistWorkbook(bytes, certificateSheetNames), []))
    .toMatchObject({ errors: [], entries: [{ values: { tin: "000000123", pres_total_comp: "250000.00" } }] });
});

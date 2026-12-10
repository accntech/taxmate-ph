import { expect, it } from "vitest";
import { read, utils, write } from "xlsx";
import { exportCertificateWorksheet, previewCertificateWorksheet } from "./certificate-import";
import { forms, type Filing, type Profile } from "./domain";
import { exportWorksheet, previewWorksheet } from "./worksheets";

const profile: Profile = {
  id: "payer", name: "Example business", tin: "001234567", branch: "0000", rdo: "039",
  classification: "N", address: "", phone: "", signatory: "", firstName: "", lastName: "", middleName: "",
};

const filingFor = (form: string): Filing => ({
  id: "filing", profileId: profile.id, form, year: 2026, month: form.startsWith("1604") ? 12 : 6,
  amended: false, ...(form === "SAWT" ? { sawtReturn: "1701Q" as const } : {}),
});

function fillFromGuide(bytes: Uint8Array, dataSheet: string) {
  const book = read(bytes);
  expect(book.SheetNames).toEqual(["Instructions", dataSheet]);
  const guide = utils.sheet_to_json<string[]>(book.Sheets.Instructions, { header: 1, defval: "" });
  const text = guide.flat().join("\n");
  expect(text).toContain(`Open the ${dataSheet} tab`);
  expect(text).toContain("row 2");
  expect(text).toContain("Pick another");
  const exampleHeader = guide.findIndex(row => row[2] === "Example only");
  expect(exampleHeader).toBeGreaterThan(0);
  const examples = Object.fromEntries(guide.slice(exampleHeader + 1)
    .filter(([column, , example]) => column && example)
    .map(([column, , example]) => [column, example]));
  const sheet = book.Sheets[dataSheet];
  const [headings] = utils.sheet_to_json<string[]>(sheet, { header: 1, blankrows: false });
  expect(Object.keys(examples).length).toBeGreaterThan(3);
  expect(headings).toEqual(expect.arrayContaining(Object.keys(examples)));
  utils.sheet_add_aoa(sheet, [headings.map(heading => examples[heading] ?? "")], { origin: "A2" });
  return { guide, text, bytes: new Uint8Array(write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer) };
}

it.each(forms.map(form => ({ id: form.id, schedules: form.schedules })))(
  "shows every $id schedule and gives a working example",
  ({ id, schedules }) => {
    const filing = filingFor(id);
    const { guide, text, bytes } = fillFromGuide(exportWorksheet(filing, []), "Alphalist records");
    for (const schedule of schedules) {
      expect(guide.some(row => row[0] === schedule.id && row[1] === schedule.title)).toBe(true);
    }
    expect(text).toMatch(/importing the same workbook again adds/i);
    expect(previewWorksheet(filing, bytes)).toMatchObject({ errors: [], entries: [{ schedule: schedules[0].id }] });
  },
);

it.each([
  ['1701Q', 'WI010'],
  ['2550Q', 'WV010'],
  ['2551Q', 'WB030'],
] as const)('uses a %s SAWT example that can be imported', (sawtReturn, atc) => {
  const filing = { ...filingFor('SAWT'), sawtReturn };
  const { text, bytes } = fillFromGuide(exportWorksheet(filing, []), 'Alphalist records');
  expect(text).toContain(`BIR Form ${sawtReturn}`);
  expect(previewWorksheet(filing, bytes))
    .toMatchObject({ errors: [], entries: [{ values: { atc_code: atc } }] });
});

it("maps Form 2307 columns to source items and gives a working example", () => {
  const filing = filingFor("SAWT");
  const { text, bytes } = fillFromGuide(exportCertificateWorksheet(filing), "Form 2307 records");
  expect(text).toContain("item 2");
  expect(text).toContain("item 6");
  expect(text).toContain("Part III");
  expect(text).toContain("business tax");
  expect(previewCertificateWorksheet(filing, profile, bytes, []))
    .toMatchObject({ errors: [], entries: [{ values: { tin: "000111222", actual_amt_wthld: "1000.00" } }] });
});

it("shows where to find the Form 2316 payroll figures and gives a working example", () => {
  const filing = filingFor("1604C");
  const { text, bytes } = fillFromGuide(exportCertificateWorksheet(filing), "Form 2316 and payroll");
  expect(text).toContain("January–November");
  expect(text).toContain("item 25B");
  expect(text).toContain("Enter 0");
  expect(previewCertificateWorksheet(filing, profile, bytes, []))
    .toMatchObject({ errors: [], entries: [{ values: { tin: "000000123", pres_total_comp: "250000.00" } }] });
});

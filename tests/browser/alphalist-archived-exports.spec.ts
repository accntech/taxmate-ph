import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CFB, read } from "xlsx";
import type { Entry, Filing, Profile, Workspace } from "../../src/lib/alphalist/lib/domain";

const agent: Profile = {
  id: "example-agent", tin: "001234567", branch: "0002", rdo: "039",
  name: "EXAMPLE & SONS", address: "11 SAMPLE WAY", phone: "0212345678",
  classification: "N", signatory: "ANA RIVERA", firstName: "", middleName: "", lastName: "",
};
const savedFiles = ["1604C", "1604F", "1604E", "1601EQ", "1601FQ", "1600VT", "1600PT"];
const filings: Filing[] = savedFiles.map((form) => ({
  id: form, form, profileId: agent.id, year: 2017, month: form.startsWith("1604") ? 12 : 3, amended: false,
}));
const entries: Entry[] = filings.map(({ id }, index) => ({
  id: `row-${id}`, filingId: id,
  schedule: ["1604F"].includes(id) ? "D4" : id === "1604E" ? "D3" : "D1",
  values: {
    tin: "012345678", branch_code: "0000", registered_name: "EXAMPLE SUPPLIER",
    last_name: "RIVERA", first_name: "ANA",
    atc_code: ["1600VT", "1600PT"].includes(id) ? (id === "1600VT" ? "WV010" : "WB030") : id === "1601FQ" ? "WI360" : "WI010",
    tax_rate: "5.00", income_payment: "1000.00", actual_amt_wthld: "50.00",
    nature_income: "Consulting",
    ...(index === 0 ? { gross_comp_income: "240000.00" } : {}),
  },
}));
const workspace: Workspace = { version: 1, profiles: [agent], filings, entries, recipients: [] };

async function openTools(page: Page, info: TestInfo) {
  await page.addInitScript((value) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(value)), workspace);
  await page.goto("/alphalist");
  
  await page.getByRole("button", { name: "Backup & tools", exact: true }).click();
}

async function downloaded(page: Page, buttonName: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: buttonName, exact: true }).click(),
  ]);
  return { bytes: await readFile((await file.path())!), name: file.suggestedFilename() };
}

test("Fills all five archived return workbooks while retaining original drawings and totals", async ({ page }, info) => {
  await openTools(page, info);
  const samples = [
    ["1600", "1600 page 1", "AC50", "AA26"],
    ["1601e", "1601e", "AA51", "Y29"],
    ["1601f", "Sheet1", "AL58", "AJ26"],
    ["1604cf", "FORM", "", ""],
    ["1604e", "Sheet1", "", ""],
  ];
  for (const [code, originalSheet, total, rate] of samples) {
    await page.getByRole("combobox", { name: "Template", exact: true }).selectOption(code);
    if (code === "1601f") await page.getByLabel(/Fill the regular-rate computation/).check();
    const { bytes, name } = await downloaded(page, "Save filled workbook");
    expect(name).toMatch(new RegExp(`^${code.toUpperCase()}-0012345670002-2017`));
    const book = read(bytes);
    expect(book.SheetNames).toContain(originalSheet);
    expect(book.SheetNames.length).toBeGreaterThan(1);
    if (total) {
      expect(book.Sheets[originalSheet][total].f).toMatch(/^SUM\(/);
      expect(book.Sheets[originalSheet][rate].v).toBe(0.05);
    }
    const zip = CFB.read(bytes, { type: "array" });
    const originalDrawing = new TextDecoder().decode(CFB.find(zip, "/xl/drawings/drawing1.xml").content);
    expect(originalDrawing).toContain("EXAMPLE &amp; SONS");
    expect(originalDrawing).toContain(">001</");
    expect(zip.FullPaths.some((path: string) => /vbaProject|externalLinks/i.test(path))).toBe(false);
    if (code === "1604cf") expect(book.SheetNames).toEqual(expect.arrayContaining(["1604C D1", "1604F D4"]));
  }
});

test("Exports a staged historical schedule as a combined 1604-CF DAT and workbook", async ({ page }, info) => {
  await openTools(page, info);
  await page.getByLabel("Historical schedule").selectOption("D6");
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Load schedule CSV" }).click(),
  ]);
  await picker.setFiles({
    name: "schedule-6.csv", mimeType: "text/csv",
    buffer: Buffer.from("schedule,tin,branch_code,last_name,first_name,middle_name,atc_code,fringe_benefit,monetary_value,actual_amt_wthld\r\nD6,123456789,0000,RIVERA,ANA,,WI360,650.00,1000.00,350.00\r\n"),
  });
  await expect(page.getByText("1 records ready for 2017", { exact: false })).toBeVisible();
  const file = await downloaded(page, "Save 1604-CF DAT");
  expect(file.name).toBe("0012345670002123120171604CF.DAT");
  expect(file.bytes.toString()).toBe([
    "H1604CF,001234567,0002,12/31/2017",
    'D6,1604CF,001234567,0002,12/31/2017,1,123456789,0000,"RIVERA","ANA",,WI360,650.00,1000.00,350.00',
    "C6,1604CF,001234567,0002,12/31/2017,650.00,1000.00,350.00",
    "",
  ].join("\r\n"));
  const workbook = await downloaded(page, "Save 1604-CF workbook");
  const sheet = read(workbook.bytes).Sheets["Schedule 6"];
  expect(sheet.A2.v).toBe("123456789");
  expect(sheet.G2.v).toBe(650);
  expect(sheet.I2.v).toBe(350);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!))).toEqual(workspace);
});

import { describe, expect, it } from "vitest";
import { readWorkbook, Workbook, writeWorkbook } from "minkexcel";
import { certificateSheetNames, exportCertificateWorksheet, previewCertificateWorksheet } from "#lib/alphalist/lib/certificate-import.ts";
import { readAlphalistWorkbook } from "#lib/alphalist/lib/worksheet-columns.ts";
import { exportDat, importDat } from "#lib/alphalist/lib/dat.ts";
import { exportWorksheet } from "#lib/alphalist/lib/worksheets.ts";
import type { Entry, Filing, Profile } from "#lib/alphalist/lib/domain.ts";

const profile: Profile = {
  id: "taxpayer", name: "Customer", tin: "001234567", branch: "00000", rdo: "001",
  classification: "N", address: "", signatory: "", phone: "", firstName: "", lastName: "", middleName: "",
};
const sawt: Filing = {
  id: "sawt", profileId: profile.id, form: "SAWT", year: 2025, month: 6, amended: false, sawtReturn: "1701Q",
};
const annual: Filing = {
  id: "annual", profileId: profile.id, form: "1604C", year: 2025, month: 12, amended: false,
};
const credit = {
  payee_tin: "001-234-567", payee_branch_code: "00000", period_from: "2025-04-01", period_to: "2025-06-30",
  payor_tin: "000-111-222", payor_branch_code: "00001", payor_name: "Withholding Agent", atc_code: "WI010",
  income_payment: "20000.00", tax_withheld: "1000.01", nature_income: "Professional fees", tax_rate: "5",
};
const employee = {
  employer_tin: "001-234-567", employer_branch_code: "00000", tax_year: "2025",
  minimum_wage_earner: "N", tin: "000000123", branch_code: "0000",
  last_name: "Dela Cruz", first_name: "Maria", employment_from: "2025-02-01", employment_to: "2025-12-31",
  pres_nontax_13th_month: "30000", pres_total_nontax_comp_income: "30000.00",
  tax_basic_sal: "290000", pres_total_comp: "290000", prev_total_taxable: "10000",
  prev_taxable_basic_salary: "10000", prev_total_nontax_comp_income: "0",
  tax_due: "7500", prev_tax_wthld: "1000", tax_credit_pera: "500", present_withheld_as_adjusted: "6000",
  pres_tax_wthld: "5500", amt_wthld_dec: "500", over_wthld: "0",
};

function workbook(name: string, rows: Record<string, string>[]) {
  const book = new Workbook();
  const sheet = book.addWorksheet(name);
  const headings = [...new Set(rows.flatMap(Object.keys))];
  sheet.addRows([headings, ...rows.map(row => headings.map(heading => row[heading] ?? ""))]);
  return writeWorkbook(book);
}

async function preview(filing: Filing, taxpayer: Profile, bytes: Uint8Array | Promise<Uint8Array>, entries: Entry[]) {
  return previewCertificateWorksheet(filing, taxpayer, await readAlphalistWorkbook(await bytes, certificateSheetNames), entries);
}

async function templateHeadings(filing: Filing, name: string) {
  const sheet = (await readWorkbook(await exportCertificateWorksheet(filing))).getWorksheet(name)!;
  return Array.from({ length: sheet.columnCount }, (_, index) => sheet.getCell(1, index + 1).text);
}

describe("certificate worksheets", () => {
  it("copies 2307 payor and reported credit without using the payee identity or recomputing withholding", async () => {
    const result = await preview(sawt, profile, workbook("Form 2307 records", [credit]), []);
    expect(result?.errors).toEqual([]);
    expect(result?.entries).toMatchObject([{
      filingId: "sawt", schedule: "D1", values: {
        tin: "000111222", branch_code: "0001", registered_name: "Withholding Agent", atc_code: "WI010",
        income_payment: "20000.00", actual_amt_wthld: "1000.01", tax_rate: "5.00",
      },
    }]);
  });

  it("matches duplicate certificate lines one-for-one rather than discarding every repeated line", async () => {
    const bytes = await workbook("Form 2307 records", [credit, credit]);
    const original = await preview(sawt, profile, bytes, []);
    expect(original?.entries).toHaveLength(2);
    const repeated = await preview(sawt, profile, bytes, original?.entries ?? []);
    expect(repeated).toMatchObject({ entries: [], willSkipDuplicate: 2 });
  });

  it("fills a missing SAWT rate only when the dated reference rate agrees with the Form 2307 amounts", async () => {
    const matching = { ...credit, tax_rate: "", tax_withheld: "1000.00" };
    const different = { ...credit, tax_rate: "", tax_withheld: "900.00" };
    const result = await preview(sawt, profile, workbook("Form 2307 records", [matching, different]), []);
    expect(result?.entries).toHaveLength(1);
    expect(result?.entries[0]?.values.tax_rate).toBe("5.00");
    expect(result?.errors).toMatchObject([{ rowNumber: 3, message: expect.stringMatching(/rate/i) }]);
  });

  it("allows multiple source occurrences but rejects details that could duplicate an incomplete linked SAWT row", async () => {
    const linked = {
      id: "linked", filingId: sawt.id, schedule: "D1",
      values: { registered_name: "Withholding Agent", income_payment: "20000", actual_amt_wthld: "1000.01" },
      sawtSource: { formCode: "2550Q", sourceId: "saved-return", key: "linked", values: {} },
    };
    const result = await preview(sawt, profile, workbook("Form 2307 records", [credit]), [linked]);
    expect(result?.errors[0]?.message).toMatch(/review.*existing/i);
    expect(result?.entries).toEqual([]);
  });

  it("rejects a different taxpayer, a certificate outside the target quarter and non-income ATCs", async () => {
    const rows = [
      { ...credit, payee_tin: "555555555" },
      { ...credit, period_from: "2025-01-01", period_to: "2025-03-31" },
      { ...credit, atc_code: "WV010" },
      { ...credit, atc_code: "WC180" },
    ];
    const result = await preview(sawt, profile, workbook("Form 2307 records", rows), []);
    expect(result?.errors.map(error => error.rowNumber)).toEqual([2, 3, 4, 5]);
    expect(result?.entries).toEqual([]);
  });

  it("preserves a five-digit zero-prefixed source branch when comparing the selected taxpayer", async () => {
    const same = { ...credit, payee_branch_code: "00001" };
    const wrong = { ...credit, payee_branch_code: "00000" };
    const result = await preview(sawt, { ...profile, branch: "00001" },
      workbook("Form 2307 records", [same, wrong]), []);
    expect(result?.entries).toHaveLength(1);
    expect(result?.errors).toMatchObject([{ rowNumber: 3 }]);
  });

  it("combines 2316 and payroll amounts while retaining the original January through November withholding in the DAT", async () => {
    const result = await preview(annual, profile, workbook("Form 2316 and payroll", [employee]), []);
    expect(result?.errors).toEqual([]);
    expect(result?.entries[0]).toMatchObject({
      filingId: "annual", schedule: "D1", values: {
        tin: "000000123", pres_total_comp: "290000.00", pres_nontax_gross_comp_income: "320000.00",
        net_taxable_comp_income: "300000.00", prev_tax_wthld: "1000.00", actual_amt_wthld: "7500.00",
      },
    });
    if (!result) throw new Error("No certificate preview.");
    const duplicate = await preview(annual, profile, workbook("Form 2316 and payroll", [employee]), result.entries);
    expect(duplicate).toMatchObject({ errors: [], entries: [], willSkipDuplicate: 1 });
    const datProfile = { ...profile, branch: "0000" };
    const published = exportDat(annual, datProfile, result.entries);
    const roundTrip = importDat(annual, datProfile, published);
    expect(roundTrip[0]?.values).toMatchObject({
      pres_tax_wthld: "5500.00", amt_wthld_dec: "500.00", over_wthld: "0.00", actual_amt_wthld: "7500.00",
    });
  });

  it("rejects 2316-only adjusted withholding and previous compensation without the required payroll details", async () => {
    const rows = [
      { ...employee, pres_tax_wthld: "", amt_wthld_dec: "", over_wthld: "" },
      { ...employee, prev_taxable_basic_salary: "" },
    ];
    const result = await preview(annual, profile, workbook("Form 2316 and payroll", rows), []);
    expect(result?.errors).toMatchObject([{ rowNumber: 2 }, { rowNumber: 3 }]);
    expect(result?.entries).toEqual([]);
  });

  it("rejects a certificate sheet intended for a different filing", async () => {
    await expect(preview(annual, profile, workbook("Form 2307 records", [credit]), []))
      .rejects.toThrow(/does not match the selected filing/);
  });

  it("uses the applicable employee schedule and refuses to append a conflicting employee", async () => {
    const mwe = {
      ...employee, minimum_wage_earner: "Y", tax_basic_sal: "", pres_total_comp: "0",
      nontax_basic_sal: "120000", pres_total_nontax_comp_income: "150000", prev_total_taxable: "0",
      prev_taxable_basic_salary: "", tax_due: "0", prev_tax_wthld: "0", tax_credit_pera: "0",
      present_withheld_as_adjusted: "0", pres_tax_wthld: "0", amt_wthld_dec: "0", over_wthld: "0",
    };
    const bytes = await workbook("Form 2316 and payroll", [mwe]);
    const first = await preview(annual, profile, bytes, []);
    expect(first?.entries[0]?.schedule).toBe("D2");
    const conflict = await preview(annual, profile, bytes, [
      { id: "saved", filingId: annual.id, schedule: "D1", values: { tin: "000000123", branch_code: "0000" } },
    ]);
    expect(conflict?.errors[0]?.message).toMatch(/review.*existing/i);
  });

  it("recognizes the generated templates and leaves regular workbooks to their existing importer", async () => {
    expect(await preview(sawt, profile, exportCertificateWorksheet(sawt), []))
      .toMatchObject({ totalRows: 0, entries: [] });
    expect(await preview(annual, profile, exportCertificateWorksheet(annual), []))
      .toMatchObject({ totalRows: 0, entries: [] });
    expect(await preview(sawt, profile, exportWorksheet(sawt, []), [])).toBeUndefined();
  });

  it("imports readable Form 2307 headings and rejects duplicate aliases", async () => {
    const headings = await templateHeadings(sawt, "Form 2307 records");
    expect(headings.slice(0, 7)).toEqual([
      "Payee TIN", "Payee branch code", "Period from", "Period to", "Payor TIN", "Payor branch code", "Payor name",
    ]);
    const [payeeTin, payeeBranch, from, to, payorTin, payorBranch, payorName, atc, income, tax, nature, rate] = headings;
    const row = {
      [payeeTin]: credit.payee_tin, [payeeBranch]: credit.payee_branch_code,
      [from]: credit.period_from, [to]: credit.period_to, [payorTin]: credit.payor_tin,
      [payorBranch]: credit.payor_branch_code, [payorName]: credit.payor_name, [atc]: credit.atc_code,
      [income]: credit.income_payment, [tax]: credit.tax_withheld, [nature]: credit.nature_income, [rate]: credit.tax_rate,
    };
    expect(await preview(sawt, profile, workbook("Form 2307 records", [row]), []))
      .toMatchObject({ errors: [], entries: [{ values: { tin: "000111222", actual_amt_wthld: "1000.01" } }] });
    const duplicate: Record<string, string> = { ...row, payor_tin: credit.payor_tin };
    delete duplicate[nature];
    await expect(preview(sawt, profile, workbook("Form 2307 records", [duplicate]), []))
      .rejects.toThrow(/column names/);
  });

  it("uses readable Form 2316 and payroll template headings", async () => {
    const headings = await templateHeadings(annual, "Form 2316 and payroll");
    expect(headings).toEqual(expect.arrayContaining([
      "Present employer TIN", "Employee TIN", "Present employer tax withheld before adjustment", "Overwithheld tax refunded",
    ]));
    expect(new Set(headings).size).toBe(headings.length);
    expect(headings.every(heading => !heading.includes("_"))).toBe(true);
  });
});

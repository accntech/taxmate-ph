/// <reference types="node" />
import { readFile, writeFile } from "node:fs/promises";
import { Document } from "mupdf";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { readWorkbook, Workbook, writeWorkbook } from "minkexcel";
import { buildCertificate, compensationCertificate } from "#lib/alphalist/lib/certificate-pdf.ts";
import {
  importLegacyDetails,
  importLegacyProfiles,
  importLegacyRecipients,
} from "#lib/alphalist/lib/legacy-dbf.ts";
import { qapFor2307 } from "#lib/alphalist/lib/certificate-options.ts";
import { recipientCertificate } from "#lib/alphalist/lib/filing-zip.ts";
import { filingDetails } from "#lib/alphalist/lib/filed-returns.ts";
import { calculateCompensationTotals } from "#lib/alphalist/lib/payroll.ts";
import { exportWorksheet, importWorksheet } from "#lib/alphalist/lib/worksheets.ts";
import { filingFieldKeys, forms, type Entry, type Filing, type Profile } from "#lib/alphalist/lib/domain.ts";

const employer: Profile = {
  id: "agent",
  name: "EXAMPLE COMPANY INC",
  tin: "012345678",
  branch: "0001",
  rdo: "039",
  classification: "N",
  firstName: "",
  lastName: "",
  middleName: "",
  phone: "",
  address: "Quezon City",
  signatory: "Ada Reyes",
};
const compensation: Filing = {
  id: "annual",
  profileId: employer.id,
  year: 2025,
  month: 12,
  form: "1604C",
  amended: false,
};
const withholding: Filing = {
  ...compensation,
  id: "quarter",
  form: "1601EQ",
  month: 3,
};
const mockEntry = (
  filing: Filing,
  schedule: string,
  values: Entry["values"],
): Entry => ({
  id: "employee",
  filingId: filing.id,
  schedule,
  values: {
    tin: "023456789",
    branch_code: "0002",
    first_name: "Julia",
    last_name: "Santos",
    ...values,
  },
});

function dbf(
  columns: [string, string, number][],
  records: Record<string, string>[],
  deleted: number[] = [],
) {
  const headerLength = 32 + 32 * columns.length + 1;
  const rowLength = 1 + columns.reduce((length, field) => length + field[2], 0);
  const bytes = Buffer.alloc(headerLength + rowLength * records.length, 0);
  bytes[0] = 0x30;
  bytes[29] = 0x03;
  bytes.writeUInt32LE(records.length, 4);
  bytes.writeUInt16LE(headerLength, 8);
  bytes.writeUInt16LE(rowLength, 10);
  bytes[headerLength - 1] = 0x0d;
  for (const [index, [name, type, width]] of columns.entries()) {
    const start = 32 + 32 * index;
    bytes.write(name, start, 11, "ascii");
    bytes.write(type, start + 11, 1, "ascii");
    bytes[start + 16] = width;
  }
  for (const [index, record] of records.entries()) {
    let offset = headerLength + index * rowLength;
    bytes[offset++] = deleted.includes(index) ? 0x2a : 0x20;
    for (const [name, , width] of columns) {
      bytes.write(
        (record[name] ?? "").padEnd(width, " "),
        offset,
        width,
        "latin1",
      );
      offset += width;
    }
  }
  return bytes;
}

describe("Certificates and payroll", () => {
  it("reuses the matching monthly QAP for 2307 without crossing agents or reporting periods", () => {
    const amended = { ...withholding, id: "amended", amended: true };
    const filings = [withholding, amended];
    expect(qapFor2307([withholding], employer.id, "03/2025")).toBe(withholding);
    expect(qapFor2307(filings, employer.id, "03/2025")).toBe(amended);
    expect(qapFor2307(filings, employer.id, "02/2025")).toEqual({ ...withholding, id: "", month: 2 });
    expect(qapFor2307(filings, "another", "03/2025")).toEqual({ ...withholding, id: "", profileId: "another" });
    expect(qapFor2307(filings, employer.id, "03/2026")).toEqual({ ...withholding, id: "", year: 2026 });
    expect(qapFor2307(filings, employer.id, "13/2025")).toBeUndefined();
    expect(qapFor2307(filings, employer.id, "01/2101")).toBeUndefined();
  });

  it.each([["2304", 15], ["2306", 18], ["2316", 40]] as const)(
    "renders default amount cells on Form %s", async (kind, expectedZeros) => {
      const filing = kind === "2316" ? compensation : kind === "2306"
        ? { ...withholding, form: "1601FQ" } : withholding;
      const schedule = kind === "2304" ? "D2" : "D1";
      const entry = mockEntry(filing, schedule, kind === "2316" ? {} : {
        atc_code: kind === "2304" ? "II110" : "WI010",
        income_payment: "1234.56", actual_amt_wthld: "10.25",
      });
      const source = await readFile(new URL(`../../../lib/alphalist/lib/certificate-templates/${kind}.pdf`, import.meta.url));
      const bytes = await buildCertificate(source, kind, filing, employer, entry);
      const text = Document.openDocument(bytes, "application/pdf").loadPage(0).toStructuredText("").asText();
      if (kind !== "2304" && kind !== "2316") expect(text).toContain("1,234.56");
      const zeros = kind === "2304" ? text.match(/^0\n00$/gm) : text.match(/(?<![\d,])0\.00\b/g);
      if (process.env.TAXMATE_PDF_EVIDENCE) await writeFile(`${process.env.TAXMATE_PDF_EVIDENCE}/certificate-${kind}.pdf`, bytes);
      expect(zeros?.length ?? 0).toBe(expectedZeros);
    }
  );

  it.each([
    ["1601EQ", "WI010", 3, [376, 512]],
    ["1600VT", "WV010", 2, [545, 681]],
  ] as const)("prints amounts only on the applicable 2307 detail and total rows for %s", async (form, atc, month, rows) => {
    const filing = { ...withholding, form, month };
    const entry = mockEntry(filing, "D1", {
      atc_code: atc, income_payment: "1234.56", actual_amt_wthld: "10.25",
    });
    const source = await readFile(new URL("../../../lib/alphalist/lib/certificate-templates/2307.pdf", import.meta.url));
    const bytes = await buildCertificate(source, "2307", filing, employer, entry);
    const page = Document.openDocument(bytes, "application/pdf").loadPage(0).toStructuredText("");
    const baselines: number[] = [];
    page.walk({
      onChar(char, [x, y]) {
        if (char === "." && x > 220 && y > 370 && y < 690) baselines.push(Math.round(y));
      },
    });
    expect(baselines).toEqual(rows.flatMap(y => Array(5).fill(y)));
    expect(page.asText().match(/(?<![\d,])0\.00\b/g)).toHaveLength(4);
    expect(page.asText().match(/1,234\.56/g)).toHaveLength(4);
    expect(page.asText().match(/10\.25/g)).toHaveLength(2);
    if (process.env.TAXMATE_PDF_EVIDENCE) {
      const name = form === "1601EQ" ? "certificate-2307" : "certificate-2307-business";
      await writeFile(`${process.env.TAXMATE_PDF_EVIDENCE}/${name}.pdf`, bytes);
    }
  });

  it("calculates both 2316 schedules and applies the December adjustment once", async () => {
    for (const schedule of ["D1", "D2"]) {
      const entry = mockEntry(compensation, schedule, {
        employment_from: "2025-02-01",
        employment_to: "2025-12-31",
        tax_basic_sal: schedule === "D1" ? "10000.00" : "0.00",
        nontax_basic_sal: schedule === "D1" ? "0.00" : "8000.00",
        pres_nontax_13th_month: "500.50",
        prev_taxable_salaries: "2000.00",
        tax_due: "600.00",
        pres_tax_wthld: "300.00",
        amt_wthld_dec: "150.00",
        over_wthld: "40.00",
        prev_tax_wthld: "75.00",
        tax_credit_pera: "5.00",
      });
      Object.assign(
        entry.values,
        calculateCompensationTotals(entry.values, schedule),
      );
      const amounts = compensationCertificate(compensation, entry);
      expect(amounts.presentWithheld).toBe(41000);
      expect(
        amounts.previousWithheld + amounts.presentWithheld + amounts.credit,
      ).toBe(49000);
      expect(amounts.nonTaxable).toBe(schedule === "D1" ? 50050 : 850050);
      const template = await readFile(
        new URL("../../../lib/alphalist/lib/certificate-templates/2316.pdf", import.meta.url),
      );
      const result = await buildCertificate(
        template,
        "2316",
        compensation,
        employer,
        entry,
        {
          certificate_address: "Quezon City",
          certificate_birth_date: "1990-02-15",
        },
      );
      const pdf = await PDFDocument.load(result);
      expect(pdf.getPageCount()).toBe(1);
      expect(
        pdf.getForm().getTextField("Employee Registered Address").getText(),
      ).toBe("Quezon City");
      expect(
        pdf.getForm().getTextField("Employee Birth Date MMDDYYYY").getText(),
      ).toBe("02151990");
      expect(
        pdf.getForm().getRadioGroup("Present Employer Type").getSelected(),
      ).toBeUndefined();
    }
  });

  it("rejects contradictory employee totals before producing a certificate", () => {
    const entry = mockEntry(compensation, "D1", {
      tax_basic_sal: "22000.00",
      pres_total_comp: "23000.00",
    });
    expect(() => compensationCertificate(compensation, entry)).toThrow(
      /saved compensation totals disagree/i,
    );
  });

  it("uses the 1604C taxable components when summarizing Form 2316", () => {
    const historical = { ...compensation, year: 2017 };
    const entry = mockEntry(historical, "D2", {
      tax_basic_sal: "900",
      pres_taxable_salaries: "200000",
      exmpn_amt: "100000",
    });
    Object.assign(entry.values, calculateCompensationTotals(entry.values, "D2", historical.year));
    expect(compensationCertificate(historical, entry)).toMatchObject({
      present: 20_000_000, due: 1_450_000,
    });
  });
});

describe("Legacy migration and Excel worksheets", () => {
  const details: [string, string, number][] = [
    ["form_type", "C", 6],
    ["employer_t", "C", 9],
    ["employer_b", "C", 4],
    ["retrn_peri", "D", 8],
    ["schedule_n", "C", 4],
    ["tin", "C", 9],
    ["branch_cod", "C", 4],
    ["last_name", "C", 30],
    ["atc_code", "C", 5],
    ["income_pay", "N", 14],
    ["actual_amt", "N", 14],
    ["tax_rate", "N", 6],
  ];
  const legacy = {
    form_type: "1601EQ",
    employer_t: employer.tin,
    employer_b: "001",
    retrn_peri: "20250331",
    schedule_n: "D1",
    tin: "023456789",
    branch_cod: "002",
    last_name: "Muñoz",
    atc_code: "WI010",
    income_pay: "10000.12",
    tax_rate: "5.00",
    actual_amt: "500.01",
  };

  it("imports only active DBF rows for the same taxpayer, branch, form and return month", () => {
    const table = dbf(
      details,
      [
        legacy,
        { ...legacy, employer_b: "0002" },
        { ...legacy, retrn_peri: "20250430" },
        legacy,
      ],
      [3],
    );
    const records = importLegacyDetails(withholding, employer, table);
    expect(records).toHaveLength(1);
    expect(records[0].values).toMatchObject({
      last_name: "Muñoz",
      branch_code: "0002",
      income_payment: "10000.12",
      actual_amt_wthld: "500.01",
    });
    expect(() =>
      importLegacyDetails(
        withholding,
        employer,
        table.subarray(0, table.length - 1),
      ),
    ).toThrow(/incomplete/i);
  });

  it("imports directory records while retaining existing taxpayer and branch combinations", () => {
    const fields: [string, string, number][] = [
      ["tin", "C", 9],
      ["branch_cod", "C", 4],
      ["tpclsf", "C", 1],
      ["registered", "C", 50],
      ["last_name", "C", 25],
      ["first_name", "C", 25],
      ["middle_nam", "C", 25],
    ];
    const row = {
      tin: "023456789",
      branch_cod: "002",
      tpclsf: "I",
      first_name: "Julia",
      last_name: "Muñoz",
      birth_date: "19900215",
      rdo_code: "039",
      address1: "Quezon City",
    };
    const agents = dbf(
      [...fields, ["rdo_code", "C", 3]],
      [row, { ...row, tin: employer.tin, branch_cod: employer.branch }],
    );
    expect(importLegacyProfiles(agents, [employer])).toMatchObject([
      { name: "Muñoz, Julia", tin: "023456789", branch: "0002" },
    ]);
    const people = dbf(
      [...fields, ["birth_date", "D", 8], ["address1", "C", 30]],
      [row, row],
    );
    const imported = importLegacyRecipients(people, []);
    expect(importLegacyRecipients(people, imported)).toEqual([]);
    expect(imported).toMatchObject([
      {
        values: {
          certificate_birth_date: "1990-02-15",
          certificate_address: "Quezon City",
        },
      },
    ]);
  });

  it("round-trips an Excel worksheet with leading zeroes, centavos and accented names", async () => {
    const entry = importLegacyDetails(
      withholding,
      employer,
      dbf(details, [legacy]),
    )[0];
    const sheet = await exportWorksheet(withholding, [entry]);
    const [saved] = await importWorksheet(withholding, sheet);
    expect(saved.schedule).toBe(entry.schedule);
    expect(saved.values).toMatchObject(entry.values);

    const legacyBook = new Workbook();
    const legacySheet = legacyBook.addWorksheet("Alphalist records");
    legacySheet.addRows([["schedule", ...Object.keys(entry.values)], [entry.schedule, ...Object.values(entry.values)]]);
    const [legacyEntry] = await importWorksheet(withholding, await writeWorkbook(legacyBook));
    expect(legacyEntry?.values).toMatchObject(entry.values);

    const duplicateBook = new Workbook();
    duplicateBook.addWorksheet("Alphalist records").addRow(["Schedule", "TIN", "tin"]);
    await expect(importWorksheet(withholding, await writeWorkbook(duplicateBook))).rejects.toThrow(/template/);
  });

  it.each(forms.map(({ id }) => id))("uses readable headings in the %s template", async (form) => {
    const filing = { ...withholding, form };
    const bytes = await exportWorksheet(filing, []);
    const workbook = await readWorkbook(bytes, { preservePresentation: true });
    const sheet = workbook.getWorksheet("Alphalist records")!;
    const headings = Array.from({ length: sheet.columnCount }, (_, index) => sheet.getCell(1, index + 1).text);
    expect(headings.slice(0, 3)).toEqual(["Schedule", "TIN", "Branch code"]);
    expect(new Set(headings).size).toBe(headings.length);
    expect(headings).toHaveLength(filingFieldKeys(filing).length + 1);
    expect(headings.every(heading => !heading.includes("_"))).toBe(true);
    if (form === "1604C") {
      expect(headings).toContain("Present employer · Taxable basic salary");
      expect(headings).toContain("Overwithheld tax refunded");
    }
    expect(sheet.getCell("B251").numFmt).toBe("@");
    expect(await importWorksheet(filing, bytes)).toEqual([]);
  });
});

it("renders the individual withholding agent and template metadata on a named recipient certificate", async () => {
  const source = await readFile(new URL("../../../lib/alphalist/lib/certificate-templates/2304.pdf", import.meta.url));
  const agent = { ...employer, classification: "I" as const, lastName: "Payor", firstName: "Alicia" };
  const entry = mockEntry(withholding, "D2", { atc_code: "II110", income_payment: "1234.56" });
  const recipient = { id: "recipient", values: { ...entry.values, certificate_address: "Ortigas" } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => source }));
  try {
    const result = await recipientCertificate(withholding, agent, { recipients: [recipient] }, "2304", entry);
    expect(result.name).toBe("2304-2025-012345678-023456789-0002.pdf");
    const text = Document.openDocument(result.content, "application/pdf").loadPage(0).toStructuredText("").asText();
    expect(text).toContain("Payor");
    expect(text).toContain("Alicia");
    const form = (await PDFDocument.load(result.content)).getForm();
    expect(form.getTextField("Payee Registered Address").getText()).toBe("Ortigas");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("imports Excel 97–2003 SAWT data and rejects a cached formula in its original cell", async () => {
  const filing = { ...withholding, form: "SAWT", sawtReturn: "2551Q" } satisfies Filing;
  const cells = await readFile(new URL("../../../../tests/browser/fixtures/sawt.xls", import.meta.url));
  const formula = await readFile(new URL("../../../../tests/browser/fixtures/sawt-formula.xls", import.meta.url));
  const [entry] = await importWorksheet(filing, cells);
  expect(entry.values).toMatchObject({ tin: "999002222", branch_code: "0005", actual_amt_wthld: "200.00" });
  await expect(importWorksheet(filing, formula)).rejects.toThrow(/Cell H2 has a formula or error/);
});

it("reports row issues by worksheet row and resolves fiscal quarter ends in filed returns", async () => {
  const invalid = mockEntry(withholding, "D1", { tin: "invalid" });
  await expect(importWorksheet(withholding, await exportWorksheet(withholding, [invalid]))).rejects.toThrow(/Worksheet row 2:/);
  expect(filingDetails({ formCode: "1601EQ", returnPeriod: "2025Q1 (FY 6-2025)", amended: false }, employer.id))
    .toMatchObject({ year: 2024, month: 9, profileId: employer.id });
});

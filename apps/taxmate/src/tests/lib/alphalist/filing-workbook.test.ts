import { expect, it } from "vitest";
import { readWorkbook } from "minkexcel";
import { type Entry, type Filing, type Profile } from "#lib/alphalist/lib/domain.ts";
import { buildFilingWorkbooks } from "#lib/alphalist/lib/filing-workbook.ts";

const profile: Profile = {
  id: "agent",
  name: "SAMPLE TAXPAYER",
  tin: "009001111",
  branch: "0004",
  rdo: "039",
  classification: "N",
  firstName: "",
  lastName: "",
  middleName: "",
  address: "",
  signatory: "",
  phone: "",
};
const base: Filing = {
  id: "f",
  form: "SAWT",
  sawtReturn: "1702Q",
  profileId: "agent",
  month: 8,
  year: 2026,
  amended: false,
};
function entry(id: string, schedule: string, values: Record<string, string>): Entry {
  return {
    id,
    schedule,
    filingId: "f",
    values: { tin: "001002333", branch_code: "0005", registered_name: "SAMPLE CORPORATION", ...values },
  };
}
async function open(bytes: Uint8Array) {
  const sheet = (await readWorkbook(bytes, { preservePresentation: true })).worksheets[0];
  const rows = Array.from({ length: sheet.rowCount }, (_, index) =>
    sheet.getRow(index + 1).values.slice(1).map(value =>
      value !== null && typeof value === "object" && "formula" in value ? value.result : value));
  return { sheet, rows };
}

it("retains all six SAWT entries and correctly totals their payments and withholding", async () => {
  const records = [22050, 21168, 17640, 10584, 21168, 592175].map((amount, index) =>
    entry(String(index), "D1", {
      atc_code: "WC157",
      tax_rate: "2",
      income_payment: String(amount),
      actual_amt_wthld: (amount * 0.02).toFixed(2),
    }),
  );
  const [file] = await buildFilingWorkbooks(base, profile, [{ filing: base, records }], "2026-08");
  const { sheet, rows } = await open(file.bytes);
  expect(rows[0][0]).toContain("1702Q");
  expect(rows.flat()).toEqual(
    expect.arrayContaining(["SUMMARY ALPHALIST OF WITHHOLDING TAXES (SAWT)", "END OF REPORT"]),
  );
  expect(rows.filter((r) => r.includes("001-002-333-0005"))).toHaveLength(6);
  const totalIndex = rows.findIndex((r) => String(r[0]).startsWith("Grand Total"));
  expect(rows[totalIndex]).toEqual(expect.arrayContaining([684785, 13695.7]));
  const total = sheet.getCell(totalIndex + 1, rows[totalIndex].indexOf(684785) + 1);
  expect(total.value).toMatchObject({ formula: /^SUM\(/, result: 684785 });
  expect(total.numFmt).toContain("0.00");
});

it("places amounts in the correct quarter months and reconciles across missing months", async () => {
  const filing = { ...base, form: "1601EQ", month: 9, sawtReturn: undefined };
  const first = entry("july", "D1", {
    atc_code: "WC158",
    tax_rate: "1",
    income_payment: "100.10",
    actual_amt_wthld: "1.00",
  });
  const last = entry("september", "D1", {
    atc_code: "WC158",
    tax_rate: "2",
    income_payment: "200.50",
    actual_amt_wthld: "4.01",
  });
  const [file] = await buildFilingWorkbooks(
    filing,
    profile,
    [
      { filing: { ...filing, month: 7 }, records: [first] },
      { filing, records: [last] },
    ],
    "2026-Q3",
  );
  const { sheet, rows } = await open(file.bytes);
  const total = rows.find((r) => String(r[0]).startsWith("Grand Total"));
  expect(total).toBeDefined();
  expect(total?.slice(6)).toEqual([100.1, undefined, 1, 0, undefined, 0, 200.5, undefined, 4.01, 300.6, 5.01]);
  expect(sheet.getCell("P13").value).toMatchObject({ formula: "SUM(G13,J13,M13)", result: 100.1 });
  expect(sheet.getCell("Q14").value).toMatchObject({ formula: "SUM(I14,L14,O14)", result: 4.01 });
});

it("generates distinct final withholding, fringe benefit, and exempt annual reports", async () => {
  const filing = { ...base, form: "1604F", month: 12, sawtReturn: undefined };
  const records = [
    entry("r1", "D4", { income_payment: "12500", tax_rate: "20", actual_amt_wthld: "2500" }),
    entry("r2", "D5", { fringe_benefit: "6500", monetary_value: "10000", actual_amt_wthld: "3500" }),
    entry("r3", "D6", { income_payment: "3200", tax_rate: "0", actual_amt_wthld: "0" }),
  ];
  const files = await buildFilingWorkbooks(filing, profile, [{ filing, records }], "2026");
  expect(new Set(files.map((f) => f.name)).size).toBe(3);
  const totals = await Promise.all(files.map(async ({ bytes }) =>
    (await open(bytes))
      .rows.find((r) => String(r[0]).startsWith("Grand Total"))
      ?.filter((v) => typeof v === "number"),
  ));
  expect(totals).toEqual([[12500, 2500], [6500, 10000, 3500], [3200]]);
});

it("reports the present and previous employer breakdowns and adjusted annual withholding", async () => {
  const filing = { ...base, form: "1604C", month: 12, sawtReturn: undefined };
  const record = entry("r1", "D1", {
    last_name: "DOE",
    first_name: "ANA",
    nationality: "FILIPINO",
    employment_status: "R",
    tax_basic_sal: "90000",
    pres_nontax_gross_comp_income: "92500",
    pres_nontax_salaries: "500",
    nontax_basic_sal: "2000",
    prev_nontax_gross_comp_income: "28800",
    gross_comp_income: "110000",
    actual_amt_wthld: "37.45",
  });
  const [file] = await buildFilingWorkbooks(filing, profile, [{ filing, records: [record] }], "2026");
  const { rows } = await open(file.bytes);
  expect(rows.flat()).toEqual(
    expect.arrayContaining(["PRESENT EMPLOYER", "PREVIOUS EMPLOYER", "YEAR-END ADJUSTMENT"]),
  );
  const total = rows.find((r) => String(r[0]).startsWith("Grand Total"));
  expect(total).toEqual(expect.arrayContaining([92500, 2500, 90000, 28800, 110000, 37.45]));
});

it("uses the eight numbered 1604E Schedule 3 report columns", async () => {
  const filing = { ...base, form: "1604E", month: 12, sawtReturn: undefined };
  const record = entry("r1", "D3", {
    atc_code: "WC158",
    income_payment: "820",
    tax_rate: "1",
    actual_amt_wthld: "8.20",
  });
  const [file] = await buildFilingWorkbooks(filing, profile, [{ filing, records: [record] }], "2026");
  const { rows } = await open(file.bytes);
  expect(rows[10]).toHaveLength(8);
  expect(rows[11]).toEqual(["(1)", "(2)", "(3)", "(4)", "(5)", "(6)", "(7)", "(8)"]);
});

it("prints the QAP reference numbers without assigning a number to nature of payment", async () => {
  const filing = { ...base, form: "1601EQ", month: 9, sawtReturn: undefined };
  const record = entry("r1", "D1", {
    atc_code: "WC158",
    income_payment: "820",
    tax_rate: "1",
    actual_amt_wthld: "8.20",
  });
  const [file] = await buildFilingWorkbooks(filing, profile, [{ filing, records: [record] }], "2026-Q3");
  const { sheet, rows } = await open(file.bytes);
  expect(rows[1][0]).toContain("PAYEES WHOSE INCOME PAYMENTS ARE EXEMPT");
  expect(rows[11][4]).toBe("(5)");
  expect(rows[11][5]).toBeUndefined();
  expect(rows[11][16]).toBe("(16)");
  expect(sheet.getCell("F13").text).toMatch(/top withholding agents/i);
  expect(sheet.getRow(13).height ?? 0).toBeGreaterThan(25);
});

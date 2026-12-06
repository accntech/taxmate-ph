import { expect, it } from "vitest";
import { parseCsv, type Entry, type Filing, type Profile } from "./domain";
import {
  exportLegacyCfDat, legacyCfCsvTemplate, legacyCfFromSaved, legacyCfSchedules,
  readLegacyCfCsv, readLegacyCfDbf, type LegacyCfRecord,
} from "./legacy-cf";

const profile: Profile = {
  id: "synthetic-agent", name: "SYNTHETIC EMPLOYER", tin: "123456700",
  branch: "0004", rdo: "039", classification: "N", address: "", signatory: "",
  phone: "", firstName: "", lastName: "", middleName: "",
};

const payee = {
  tin: "123456701", branch_code: "0000", last_name: "RIVERA", first_name: "ANA",
  atc_code: "WI360", status_code: "A", registered_name: "", tax_rate: "35",
  income_payment: "1000", fringe_benefit: "650", monetary_value: "1000",
  actual_amt_wthld: "350", employment_from: "2017-01-02", employment_to: "2017-11-30",
  gross_comp_income: "20000.25", subs_filing: "N", region_num: "NCR", factor_used: "313",
};

it("matches the seven legacy detail layouts and their independently counted control columns", () => {
  const expected = [
    ["D5", "C5", 17, 7],
    ["D6", "C6", 15, 8],
    ["D7.1", "C7.1", 33, 23],
    ["D7.2", "C7.2", 24, 17],
    ["D7.3", "C7.3", 31, 23],
    ["D7.4", "C7.4", 41, 34],
    ["D7.5", "C7.5", 55, 44],
  ];
  const records = legacyCfSchedules.map((schedule) => ({ schedule, values: payee })).reverse();
  const { filename, text } = exportLegacyCfDat(profile, { year: 2017 }, records);
  expect(filename).toBe("1234567000004123120171604CF.DAT");
  expect(text.startsWith("H1604CF,123456700,0004,12/31/2017\r\n")).toBe(true);
  expect(text.replaceAll("\r\n", "")).not.toContain("\n");
  const rows = parseCsv(text);
  expect(rows.slice(1).map((row) => [row[0], row.length])).toEqual(
    expected.flatMap(([detail, control, width, totalWidth]) => [[detail, width], [control, totalWidth]]),
  );
  expect(rows[1]).toEqual([
    "D5", "1604CF", "123456700", "0004", "12/31/2017", "1", "123456701", "0000",
    "", "RIVERA", "ANA", "", "A", "WI360", "1000.00", "35.00", "350.00",
  ]);
  expect(rows[2].slice(5)).toEqual(["1000.00", "350.00"]);
  expect(rows[4].slice(5)).toEqual(["650.00", "1000.00", "350.00"]);
  expect(rows[5].slice(11, 14)).toEqual(["01/02/2017", "11/30/2017", "20000.25"]);
  expect(rows[13].slice(11, 13)).toEqual(["NCR", "0.00"]);
  expect(rows[13][32]).toBe("313");
});

it("keeps each control equal to its own details after importing multiple rows", () => {
  const first = "D6,123456701,0000,RIVERA,ANA,,WI360,650.10,1000.22,350.35";
  const second = "D6,123456702,0001,RIVERA,BEA,,WI360,700.89,1100.88,385.77";
  const input = legacyCfCsvTemplate("D6") + first + "\r\n" + second + "\r\n";
  const records = readLegacyCfCsv("D6", input);
  const { text } = exportLegacyCfDat(profile, { year: 2019 }, records);
  const [, row1, row2, control] = parseCsv(text);
  expect(row1[5]).toBe("1");
  expect(row2[5]).toBe("2");
  expect(control.slice(5)).toEqual(["1350.99", "2101.10", "736.12"]);
  expect(() => readLegacyCfCsv("D5", input)).toThrow(/template for schedule 5/);
  expect(() => readLegacyCfCsv("D6", input.replace("650.10", "-650.10"))).toThrow(/CSV row 2/);
});

it("can include the original data-entry header suffix and keeps employee classifications explicit", () => {
  const record: LegacyCfRecord = { schedule: "D6", values: payee };
  const options = { year: 2017, amended: true, sheets: 2, header: "data-entry" as const };
  expect(parseCsv(exportLegacyCfDat(profile, options, [record]).text)[0]).toEqual(
    ["H1604CF", "123456700", "0004", "12/31/2017", "Y", "2", "039"],
  );
  const filing: Filing = { id: "legacy", profileId: profile.id, form: "1604C", year: 2017, month: 12, amended: false };
  const entry: Entry = {
    id: "payroll", filingId: filing.id, schedule: "D1",
    values: { ...payee, pres_nontax_gross_comp_income: "62500", pres_total_nontax_comp_income: "32000",
      pres_total_comp: "30500", tax_basic_sal: "30500", pres_nontax_salaries: "30000", nontax_basic_sal: "1000" },
  };
  expect(() => legacyCfFromSaved(filing, [entry])).toThrow(/historical employee schedule/);
  const [mapped] = legacyCfFromSaved(filing, [entry], { payroll: "D7.3" });
  expect(mapped.schedule).toBe("D7.3");
  expect(mapped.values).toMatchObject({
    gross_comp_income: "62500.00", pres_nontax_salaries: "31000.00",
    total_taxable_comp_income: "30500.00", pres_taxable_basic_salary: "30500",
  });
  const modern = { ...entry, values: { ...entry.values, tax_credit_pera: "1.00" } };
  expect(() => legacyCfFromSaved(filing, [modern], { payroll: "D7.3" })).toThrow(/no PERA tax credit field/);
});

it("imports an archived DBF only for its actual withholding agent, branch and annual period", () => {
  const fields = [
    ["form_type", 6, "1604CF"], ["employer_t", 9, profile.tin], ["employer_b", 3, "004"],
    ["retrn_peri", 8, "20171231"], ["schedule_n", 4, "D6"], ["tin", 9, payee.tin],
    ["branch_cod", 3, "000"], ["last_name", 30, payee.last_name], ["first_name", 30, payee.first_name],
    ["middle_nam", 30, ""], ["atc_code", 5, payee.atc_code], ["fringe_ben", 14, "650.00"],
    ["monetary_v", 14, "1000.00"], ["actual_amt", 14, "350.00"],
  ] as const;
  const headerSize = 33 + fields.length * 32;
  const recordSize = 1 + fields.reduce((size, [, width]) => size + width, 0);
  const bytes = new Uint8Array(headerSize + recordSize);
  const view = new DataView(bytes.buffer);
  const encoder = new TextEncoder();
  bytes[0] = 0x03;
  view.setUint32(4, 1, true);
  view.setUint16(8, headerSize, true);
  view.setUint16(10, recordSize, true);
  let offset = headerSize + 1;
  fields.forEach(([name, width, value], i) => {
    const descriptor = 32 * (i + 1);
    bytes.set(encoder.encode(name), descriptor);
    bytes[descriptor + 11] = name === "retrn_peri" ? 68 : 67;
    bytes[descriptor + 16] = width;
    bytes.set(encoder.encode(value.padEnd(width)), offset);
    offset += width;
  });
  bytes[headerSize - 1] = 0x0d;
  bytes[headerSize] = 0x20;
  const [record] = readLegacyCfDbf(profile, 2017, bytes);
  expect(record.schedule).toBe("D6");
  expect(record.values).toMatchObject({ branch_code: "0000", fringe_benefit: "650.00" });
  expect(() => readLegacyCfDbf(profile, 2019, bytes)).toThrow(/No 1604-CF DBF records/);
  expect(() => readLegacyCfDbf({ ...profile, branch: "0005" }, 2017, bytes)).toThrow(/No 1604-CF DBF records/);
});

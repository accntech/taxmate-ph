import { describe, it, expect } from "vitest";
import {
  cents,
  calculatedTax,
  emptyWorkspace,
  parseWorkspace,
  exportCsv,
  importCsv,
  issues,
  forms,
  type Profile,
  type Filing,
  type Entry,
} from "#lib/alphalist/lib/domain.ts";
import { exportDat, importDat } from "#lib/alphalist/lib/dat.ts";
const profile: Profile = {
  id: "p1",
  name: "TEST COMPANY",
  tin: "999001111",
  branch: "0000",
  rdo: "039",
  classification: "N",
  address: "",
  phone: "",
  signatory: "",
  firstName: "",
  lastName: "",
  middleName: "",
};
const filing: Filing = {
  id: "f1",
  profileId: "p1",
  form: "1601EQ",
  year: 2026,
  month: 3,
  amended: false,
};
const entry: Entry = {
  id: "e1",
  filingId: "f1",
  schedule: "D1",
  values: {
    tin: "999002222",
    branch_code: "0000",
    registered_name: "TEST SERVICES",
    atc_code: "WI010",
    tax_rate: "2",
    income_payment: "10000",
    actual_amt_wthld: "200",
  },
};
describe("decimal amounts and original form fields", () => {
  it("calculates using integer units, including half-cent rounding", () => {
    expect(cents("0.29")).toBe(29);
    expect(calculatedTax("10000", "2")).toBe("200.00");
    expect(calculatedTax("0.25", "2")).toBe("0.01");
    expect(calculatedTax("999999999999.99", "100")).toBe("999999999999.99");
  });
  it("rejects unsafe, malformed and negative financial values", () => {
    for (const v of [
      "-1",
      "NaN",
      "Infinity",
      "1e3",
      "1.001",
      "1,000",
      "1000000000000",
    ])
      expect(() => cents(v)).toThrow();
  });
  it("rejects malformed TIN and required source fields", () => {
    expect(issues(entry, filing)).toEqual([]);
    expect(
      issues(
        {
          ...entry,
          values: {
            ...entry.values,
            tin: "123",
            atc_code: "",
            income_payment: "0",
          },
        },
        filing,
      ),
    ).toHaveLength(3);
  });
  it("contains the inspected employee and payee schedules", () => {
    expect(forms.flatMap((f) => f.schedules)).toHaveLength(16);
    expect(
      forms
        .find((f) => f.id === "1604C")!
        .schedules[0].fields.some((f) => f.key === "employment_from"),
    ).toBe(true);
  });
});
describe("1601EQ file interoperability", () => {
  const expected =
    'HQAP,H1601EQ,999001111,0000,"TEST COMPANY",03/2026,039\r\nD1,1601EQ,1,999002222,0000,"TEST SERVICES",,,,03/2026,WI010,2.00,10000.00,200.00\r\nC1,1601EQ,999001111,0000,03/2026,10000.00,200.00\r\n';
  it("matches the observed HQAP, D1 and C1 field ordering", () => {
    expect(exportDat(filing, profile, [entry])).toBe(expected);
  });
  it("imports the fixture and round trips both schedules", () => {
    const exempt = {
      ...entry,
      id: "e2",
      schedule: "D2",
      values: { ...entry.values, atc_code: "WI020", income_payment: "42.50" },
    };
    const text = exportDat(filing, profile, [entry, exempt]);
    const imported = importDat(filing, profile, text);
    expect(imported).toHaveLength(2);
    expect(exportDat(filing, profile, imported)).toBe(text);
  });
  it("rejects mismatched totals, profile, sequences and unsupported forms", () => {
    expect(() =>
      importDat(
        filing,
        profile,
        expected.replace("10000.00,200.00\r\n", "10000.00,201.00\r\n"),
      ),
    ).toThrow();
    expect(() =>
      importDat({ ...filing, month: 6 }, profile, expected),
    ).toThrow();
    expect(() =>
      importDat(
        filing,
        profile,
        expected.replace("D1,1601EQ,1", "D1,1601EQ,2"),
      ),
    ).toThrow();
    expect(() =>
      exportDat({ ...filing, form: "1604C" }, profile, [entry]),
    ).toThrow();
  });
});
describe("portable data", () => {
  it("round trips commas, quotes and formula-like CSV names safely", () => {
    const e = {
      ...entry,
      values: { ...entry.values, registered_name: '=TEST, "INC"' },
    };
    const text = exportCsv(filing, [e]);
    expect(text).toContain("'=TEST");
    expect(importCsv(filing, text)[0].values.registered_name).toBe(
      e.values.registered_name,
    );
  });
  it("rejects unknown columns and wrong row widths", () => {
    expect(() => importCsv(filing, "schedule,bad\r\nD1,x")).toThrow();
    expect(() => importCsv(filing, "schedule,tin\r\nD1")).toThrow();
  });
  it("rejects corrupt, future-version and orphaned backups without returning a replacement", () => {
    expect(() => parseWorkspace("{")).toThrow();
    expect(() =>
      parseWorkspace(JSON.stringify({ ...emptyWorkspace(), version: 99 })),
    ).toThrow();
    expect(() =>
      parseWorkspace(
        JSON.stringify({ ...emptyWorkspace(), filings: [filing] }),
      ),
    ).toThrow();
    const w = {
      ...emptyWorkspace(),
      profiles: [profile],
      filings: [filing],
      entries: [entry],
    };
    expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
    expect(() =>
      parseWorkspace(JSON.stringify({ ...w, entries: [entry, entry] })),
    ).toThrow();
  });
});

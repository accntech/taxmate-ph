import { describe, expect, it } from "vitest";
import { datFilename, exportDat, importDat } from "#lib/alphalist/lib/dat.ts";
import { calculateCompensationTotals } from "#lib/alphalist/lib/payroll.ts";
import {
  forms,
  parseCsv,
  type Entry,
  type Filing,
  type Profile,
} from "#lib/alphalist/lib/domain.ts";

const profile: Profile = {
  id: "agent",
  tin: "999001111",
  branch: "0004",
  rdo: "039",
  name: "TEST COMPANY",
  classification: "N",
  firstName: "",
  lastName: "",
  middleName: "",
  address: "",
  phone: "",
  signatory: "",
};
const payee = {
  tin: "999002222",
  branch_code: "0005",
  registered_name: "TEST SERVICES",
  last_name: "EXAMPLE",
  first_name: "ANA",
  middle_name: "B",
  atc_code: "WF010",
  status_code: "E",
  tax_rate: "5.00",
  income_payment: "100.10",
  actual_amt_wthld: "5.01",
  fringe_benefit: "60.30",
  monetary_value: "80.40",
  date_death: "2025-11-17",
  date_wtheld: "2026-01-21",
  nature_income: "TEST PAYMENT",
};
function filing(form: string): Filing {
  return {
    id: "filing",
    profileId: profile.id,
    form,
    year: 2026,
    month: form.startsWith("1604") ? 12 : 3,
    amended: false,
    ...(form === "SAWT" ? { sawtReturn: "2551Q" as const } : {}),
  };
}
function record(
  form: string,
  schedule: string,
  values: Record<string, string> = {},
): Entry {
  const fields = forms
    .find((item) => item.id === form)!
    .schedules.find((item) => item.id === schedule)!.fields;
  const source = { ...payee, ...values } as Record<string, string>;
  return {
    id: schedule,
    filingId: "filing",
    schedule,
    values: Object.fromEntries(
      fields.filter((f) => f.key in source).map((f) => [f.key, source[f.key]]),
    ),
  };
}
const text = (...rows: string[]) => rows.join("\r\n") + "\r\n";

describe("BIR DAT wire layouts", () => {
  it.each(["1600VT", "1600PT"])(
    "uses MAP records and keeps the nature-of-income column for %s",
    (code) => {
      const fixture = text(
        `HMAP,H${code},999001111,0004,"TEST COMPANY",03/2026,039`,
        `DMAP,D${code},1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",03/2026,WF010,"TEST PAYMENT",5.00,100.10,5.01`,
        `CMAP,C${code},999001111,0004,03/2026,100.10,5.01`,
      );
      expect(exportDat(filing(code), profile, [record(code, "D1")])).toBe(
        fixture,
      );
      expect(
        importDat(filing(code), profile, fixture)[0].values.nature_income,
      ).toBe("TEST PAYMENT");
      expect(datFilename(filing(code), profile)).toBe(
        `9990011110004032026${code}.dat`,
      );
    },
  );

  it("uses the quarterly final withholding layout for three distinct schedules", () => {
    const f = filing("1601FQ");
    const fixture = text(
      'HQAP,H1601FQ,999001111,0004,"TEST COMPANY",03/2026,039',
      'D1,1601FQ,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",03/2026,1,WF010,5.00,100.10,5.01',
      "C1,1601FQ,999001111,0004,03/2026,100.10,5.01",
      'D2,1601FQ,999002222,0005,"EXAMPLE","ANA","B",03/2026,1,WF010,60.30,80.40,5.01',
      "C2,1601FQ,999001111,0004,03/2026,60.30,80.40,5.01",
      'D3,1601FQ,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",03/2026,1,E,WF010,100.10',
      "C3,1601FQ,999001111,0004,03/2026,100.10",
    );
    expect(
      exportDat(
        f,
        profile,
        ["D1", "D2", "D3"].map((s) => record(f.form, s)),
      ),
    ).toBe(fixture);
    expect(importDat(f, profile, fixture).map((e) => e.schedule)).toEqual([
      "D1",
      "D2",
      "D3",
    ]);
    expect(() =>
      importDat(
        f,
        profile,
        fixture.replace("60.30,80.40,5.01\r\nD3", "60.30,81.40,5.01\r\nD3"),
      ),
    ).toThrow(/C2/);
  });

  it("uses the 1621 QAP layout with two full dates and no ATC", () => {
    const f = filing("1621");
    const fixture = text(
      'HQAP,H1621,999001111,0004,"TEST COMPANY",03/2026,039',
      'DQAP,D1621,1,999002222,0005,"TEST SERVICES",11/17/2025,01/21/2026,03/2026,5.00,100.10,5.01',
      "CQAP,C1621,999001111,0004,03/2026,100.10,5.01",
    );
    expect(exportDat(f, profile, [record(f.form, "D1")])).toBe(fixture);
    expect(importDat(f, profile, fixture)[0].values.date_wtheld).toBe(
      "2026-01-21",
    );
    const january = { ...f, month: 1 };
    expect(datFilename(january, profile)).toBe("99900111100040120261621.dat");
    const januaryFile = fixture.replaceAll("03/2026", "01/2026");
    expect(
      exportDat(january, profile, importDat(january, profile, januaryFile)),
    ).toBe(januaryFile);
    expect(() =>
      importDat(f, profile, fixture.replace("01/21/2026", "02/31/2026")),
    ).toThrow(/invalid date/);
  });

  it("includes the annual keys and schedule-specific 1604E controls", () => {
    const f = filing("1604E");
    const fixture = text(
      "H1604E,999001111,0004,12/31/2026",
      'D3,1604E,999001111,0004,12/31/2026,1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",WF010,100.10,5.00,5.01',
      "C3,1604E,999001111,0004,12/31/2026,5.01",
      'D4,1604E,999001111,0004,12/31/2026,1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",WF010,100.10',
      "C4,1604E,999001111,0004,12/31/2026,100.10",
    );
    expect(
      exportDat(
        f,
        profile,
        ["D3", "D4"].map((s) => record(f.form, s)),
      ),
    ).toBe(fixture);
    expect(exportDat(f, profile, importDat(f, profile, fixture))).toBe(fixture);
    expect(datFilename(f, profile)).toBe("9990011110004123120261604E.dat");
    expect(() =>
      importDat(
        f,
        profile,
        fixture.replace("D3,1604E,999001111", "D3,1604E,999001112"),
      ),
    ).toThrow(/detail record/);
  });

  it("covers all 1604F schedules and preserves the status and fringe fields", () => {
    const f = filing("1604F");
    const fixture = text(
      "H1604F,999001111,0004,12/31/2026",
      'D4,1604F,999001111,0004,12/31/2026,1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",E,WF010,100.10,5.00,5.01',
      "C4,1604F,999001111,0004,12/31/2026,100.10,5.01",
      'D5,1604F,999001111,0004,12/31/2026,1,999002222,0005,"EXAMPLE","ANA","B",WF010,60.30,80.40,5.01',
      "C5,1604F,999001111,0004,12/31/2026,60.30,80.40,5.01",
      'D6,1604F,999001111,0004,12/31/2026,1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",E,WF010,100.10',
      "C6,1604F,999001111,0004,12/31/2026,100.10",
    );
    expect(
      exportDat(
        f,
        profile,
        ["D4", "D5", "D6"].map((s) => record(f.form, s)),
      ),
    ).toBe(fixture);
    expect(importDat(f, profile, fixture)[1].values.fringe_benefit).toBe(
      "60.30",
    );
  });

  it("writes both 1604C schedules with dates, PERA credit and net minimum wage", () => {
    const f = filing("1604C");
    const records = ["D1", "D2"].map((s) =>
      record(f.form, s, {
        employment_from: "2026-01-02",
        employment_to: "2026-12-31",
        factor_used: "313.00",
        tax_credit_pera: "45.67",
        prev_nontax_gross_comp_income: "20.10",
        prev_nontax_13th_month: "20.10",
        prev_total_nontax_comp_income: "20.10",
        pres_nontax_gross_comp_income: s === "D2" ? "279.56" : "129.31",
        pres_nontax_13th_month: "30.20",
        pres_total_nontax_comp_income: s === "D2" ? "180.45" : "30.20",
        nontax_basic_sal: s === "D2" ? "150.25" : "0.00",
        pres_taxable_salaries: "99.11",
        pres_total_comp: "99.11",
        gross_comp_income: "99.11",
        net_taxable_comp_income: "99.11",
        nationality: "FILIPINO",
        employment_status: "R",
        reason_separation: "NA",
        subs_filing: "Y",
      }),
    );
    const file = exportDat(f, profile, records);
    const [h, d1, c1, d2, c2] = parseCsv(file);
    expect(h).toEqual(["H1604C", "999001111", "0004", "12/31/2026"]);
    expect([d1.length, c1.length, d2.length, c2.length]).toEqual([
      49, 36, 59, 45,
    ]);
    expect(d1.slice(23, 28)).toEqual([
      "01/02/2026",
      "12/31/2026",
      "129.31",
      "0.00",
      "30.20",
    ]);
    expect(d2.slice(26, 33)).toEqual([
      "01/02/2026",
      "12/31/2026",
      "279.56",
      "0.00",
      "0.00",
      "0.00",
      "313",
    ]);
    expect(d1.slice(-5)).toEqual(["FILIPINO", "R", "NA", "Y", "45.67"]);
    expect(d2.slice(-6)).toEqual([...d1.slice(-5), "150.25"]);
    expect(c1.at(-1)).toBe("45.67");
    expect(c2.slice(-2)).toEqual(["45.67", "150.25"]);
    expect(exportDat(f, profile, importDat(f, profile, file))).toBe(file);
    const legacy = file.replace(/,150\.25\r\n/g, "\r\n");
    const importedLegacy = importDat(f, profile, legacy);
    expect(importedLegacy[1].values.nontax_basic_sal).toBeUndefined();
    expect(() => exportDat(f, profile, importedLegacy)).toThrow(
      /net statutory minimum wage/i,
    );
    importedLegacy[1].values.nontax_basic_sal = "150.25";
    expect(exportDat(f, profile, importedLegacy)).toBe(file);
    expect(() =>
      importDat(f, profile, file.replace(/150\.25\r\n$/, "150.26\r\n")),
    ).toThrow(/C2/);
  });

  it("exports historical compensation with deductions applied before tax", () => {
    const f = { ...filing("1604C"), year: 2017 };
    const employee = record(f.form, "D2", {
      nontax_basic_sal: "180000",
      pres_taxable_salaries: "200000",
      exmpn_amt: "100000",
      employment_from: "2017-06-01",
      employment_to: "2017-11-30",
    });
    Object.assign(employee.values, calculateCompensationTotals(employee.values, "D2", f.year));
    const file = exportDat(f, profile, [employee]);
    const [imported] = importDat(f, profile, file);
    expect(imported.values).toMatchObject({
      gross_comp_income: "200000.00", net_taxable_comp_income: "100000.00", tax_due: "14500.00",
    });
    expect(calculateCompensationTotals(imported.values, "D2", f.year).tax_due).toBe("14500.00");
    expect(exportDat(f, profile, [imported])).toBe(file);
  });

  it("uses the selected SAWT return code in all records and the filename", () => {
    const f = filing("SAWT");
    const fixture = text(
      'HSAWT,H2551Q,999001111,0004,"TEST COMPANY","","","",03/2026,039',
      'DSAWT,D2551Q,1,999002222,0005,"TEST SERVICES","EXAMPLE","ANA","B",03/2026,"TEST PAYMENT",WF010,5.00,100.10,5.01',
      "CSAWT,C2551Q,999001111,0004,03/2026,100.10,5.01",
    );
    expect(exportDat(f, profile, [record(f.form, "D1")])).toBe(fixture);
    expect(datFilename(f, profile)).toBe("99900111100040320262551Q.dat");
    expect(importDat(f, profile, fixture)[0].values.nature_income).toBe(
      "TEST PAYMENT",
    );
    expect(() =>
      importDat({ ...f, sawtReturn: "1701Q" }, profile, fixture),
    ).toThrow(/DAT header/);
    expect(() => datFilename({ ...f, sawtReturn: undefined }, profile)).toThrow(
      /Select the SAWT/,
    );
  });
});

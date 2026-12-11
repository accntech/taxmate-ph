import { describe, expect, it } from "vitest";
import { calculateCompensationTotals } from "#lib/alphalist/lib/payroll.ts";

describe("1604-C employee annualization", () => {
  it.each([
    [2010, "72500.00"],
    [2017, "72500.00"],
    [2018, "25000.00"],
    [2022, "25000.00"],
    [2023, "18750.00"],
    [2026, "18750.00"],
  ])("uses the annual brackets for %i on actual partial-year earnings", (year, expected) => {
    const amounts = {
      tax_basic_sal: "275000",
      prev_taxable_basic_salary: "100000",
      employment_from: `${year}-10-01`,
      employment_to: `${year}-12-31`,
    };
    expect(calculateCompensationTotals(amounts, "D1", year).tax_due).toBe(expected);
  });

  it("reconciles certified PERA and both employers' withholding", () => {
    expect(
      calculateCompensationTotals(
        {
          tax_basic_sal: "500000",
          pres_tax_wthld: "20000",
          prev_tax_wthld: "10000",
          tax_credit_pera: "2000",
        },
        "D1",
        2023,
      ),
    ).toMatchObject({
      tax_due: "42500.00",
      amt_wthld_dec: "10500.00",
      over_wthld: "0.00",
      actual_amt_wthld: "42500.00",
    });
    expect(
      calculateCompensationTotals({ tax_basic_sal: "300000", pres_tax_wthld: "11000" }, "D1", 2023),
    ).toMatchObject({
      tax_due: "7500.00",
      amt_wthld_dec: "0.00",
      over_wthld: "3500.00",
      actual_amt_wthld: "7500.00",
    });
  });

  it("separates minimum wage from taxable supplements, and computes wage equivalents", () => {
    expect(
      calculateCompensationTotals(
        {
          nontax_basic_sal: "200000",
          pres_taxable_salaries: "300000",
          tax_basic_sal: "900",
          pres_nontax_basic_smw_day: "500",
          factor_used: "313",
        },
        "D2",
        2023,
      ),
    ).toMatchObject({
      tax_due: "7500.00",
      pres_total_comp: "300000.00",
      pres_nontax_gross_comp_income: "500000.00",
      pres_nontax_basic_smw_month: "13041.67",
      pres_nontax_basic_smw_year: "156500.00",
    });
  });

  it("handles past qualified exemptions, caps premiums, and observes explicit zero exemption", () => {
    const amounts = { tax_basic_sal: "200000", exmpn_code: "ME2", heath_premium: "3200" };
    expect(calculateCompensationTotals(amounts, "D1", 2017)).toMatchObject({
      net_taxable_comp_income: "97600.00",
      tax_due: "14020.00",
    });
    expect(
      calculateCompensationTotals({ ...amounts, exmpn_amt: "0", heath_premium: "" }, "D1", 2017).tax_due,
    ).toBe("37500.00");
    expect(calculateCompensationTotals(amounts, "D1", 2018).net_taxable_comp_income).toBe("200000.00");
  });

  it("retains imported subtotals when detail is absent and recomputes explicitly cleared detail", () => {
    const amounts = { pres_total_comp: "375000", prev_total_taxable: "25000" };
    expect(calculateCompensationTotals(amounts, "D1", 2023).tax_due).toBe("22500.00");
    expect(calculateCompensationTotals({ ...amounts, tax_basic_sal: "" }, "D1", 2023).tax_due).toBe(
      "0.00",
    );
  });

  it("honors a historical reported net when the employee breakdown and exemptions are missing", () => {
    const imported = { gross_comp_income: "300000", net_taxable_comp_income: "200000" };
    expect(calculateCompensationTotals(imported, "D1", 2017)).toMatchObject({
      gross_comp_income: "300000.00",
      net_taxable_comp_income: "200000.00",
      tax_due: "37500.00",
    });
    expect(
      calculateCompensationTotals({ ...imported, exmpn_amt: "50000" }, "D1", 2017)
        .net_taxable_comp_income,
    ).toBe("250000.00");
  });

  it("treats excluded benefits separately from historical family gross income", () => {
    const amounts = { tax_basic_sal: "240000", pres_nontax_13th_month: "30000", heath_premium: "2400" };
    expect(calculateCompensationTotals(amounts, "D1", 2017).net_taxable_comp_income).toBe("187600.00");
    expect(
      calculateCompensationTotals({ ...amounts, tax_basic_sal: "250001" }, "D1", 2017)
        .net_taxable_comp_income,
    ).toBe("200001.00");
  });

  it("retains imported statutory wage equivalents without a daily wage or factor", () => {
    const amounts = { pres_nontax_basic_smw_month: "13041.67", pres_nontax_basic_smw_year: "156500.00" };
    expect(calculateCompensationTotals(amounts, "D2", 2023)).toMatchObject(amounts);
  });

  it.each([
    [2017, "10000", "500.00"],
    [2017, "30000", "2500.00"],
    [2017, "70000", "8500.00"],
    [2017, "140000", "22500.00"],
    [2017, "250000", "50000.00"],
    [2017, "550000", "141000.00"],
    [2018, "250000", "0.00"],
    [2018, "400000", "30000.00"],
    [2018, "800000", "130000.00"],
    [2018, "2000000", "490000.00"],
    [2018, "9000000", "2760000.00"],
    [2023, "250000", "0.00"],
    [2023, "400000", "22500.00"],
    [2023, "800000", "102500.00"],
    [2023, "2000000", "402500.00"],
    [2023, "9000000", "2552500.00"],
  ])("applies the %i annual table on a taxable base of %s", (year, taxable, expected) => {
    expect(calculateCompensationTotals({ net_taxable_comp_income: taxable }, "D1", year).tax_due).toBe(
      expected,
    );
  });

  it("rounds half a centavo up", () => {
    expect(calculateCompensationTotals({ tax_basic_sal: "250000.10" }, "D1", 2023).tax_due).toBe("0.02");
  });
});

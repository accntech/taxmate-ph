import { cents, decimal } from "./domain";

const presentExempt = [
  "nontax_basic_sal",
  "pres_nontax_holiday_pay",
  "pres_nontax_overtime_pay",
  "pres_nontax_night_diff",
  "pres_nontax_hazard_pay",
  "pres_nontax_13th_month",
  "pres_nontax_de_minimis",
  "pres_nontax_sss_gsis_oth_cont",
  "pres_nontax_salaries",
];
const presentTaxable = [
  "tax_basic_sal",
  "pres_taxable_13th_month",
  "pres_taxable_salaries",
];
const previousExempt = [
  "prev_nontax_basic_smw",
  "prev_nontax_holiday_pay",
  "prev_nontax_overtime_pay",
  "prev_nontax_night_diff",
  "prev_nontax_hazard_pay",
  "prev_nontax_13th_month",
  "prev_nontax_de_minimis",
  "prev_nontax_sss_gsis_oth_cont",
  "prev_nontax_salaries",
];
const previousTaxable = [
  "prev_taxable_basic_salary",
  "prev_taxable_13th_month",
  "prev_taxable_salaries",
];

const sum = (amounts: number[]) =>
  amounts.reduce((total, amount) => total + amount, 0);

export function presentCompensation(values: Record<string, string>) {
  const exempt = presentExempt.map((key) => cents(values[key] || "0"));
  const taxable = presentTaxable.map((key) => cents(values[key] || "0"));
  return { exempt, taxable, nonTaxable: sum(exempt), present: sum(taxable) };
}

export function calculateCompensationTotals(
  values: Record<string, string>,
  schedule: string,
) {
  const { nonTaxable, present } = presentCompensation(values);
  const previous = (keys: string[]) =>
    sum(keys.map((key) => cents(values[key] || "0")));
  const previousNonTax = previous(previousExempt);
  const previousTax = previous(
    schedule === "D2" ? previousTaxable.slice(1) : previousTaxable,
  );
  return {
    prev_total_nontax_comp_income: decimal(previousNonTax),
    prev_total_taxable: decimal(previousTax),
    prev_nontax_gross_comp_income: decimal(previousNonTax + previousTax),
    pres_total_nontax_comp_income: decimal(nonTaxable),
    pres_total_comp: decimal(present),
    pres_nontax_gross_comp_income: decimal(nonTaxable + present),
    gross_comp_income: decimal(previousTax + present),
    net_taxable_comp_income: decimal(previousTax + present),
  };
}

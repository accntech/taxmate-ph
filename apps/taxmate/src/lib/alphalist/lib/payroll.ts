import { cents, decimal } from "./domain";
import { annualCompensationTax, compensationTaxSchedule } from "./compensation-rates";
export { compensationTaxSchedule, compensationTaxSchedules } from "./compensation-rates";
export type { CompensationTaxBracket, CompensationTaxSchedule } from "./compensation-rates";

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

export function presentCompensation(values: Record<string, string>, schedule?: string) {
  const exempt = presentExempt.map((key) => cents(values[key] || "0"));
  const taxable = presentTaxable.map((key) =>
    schedule === "D2" && key === "tax_basic_sal" ? 0 : cents(values[key] || "0"));
  return { exempt, taxable, nonTaxable: sum(exempt), present: sum(taxable) };
}

function legacyCompensationTotals(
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

export const compensationComputedKeys: ReadonlySet<string> = new Set([
  "prev_total_nontax_comp_income",
  "prev_total_taxable",
  "prev_nontax_gross_comp_income",
  "pres_total_nontax_comp_income",
  "pres_total_comp",
  "pres_nontax_gross_comp_income",
  "gross_comp_income",
  "net_taxable_comp_income",
  "tax_due",
  "amt_wthld_dec",
  "over_wthld",
  "actual_amt_wthld",
  "pres_nontax_basic_smw_month",
  "pres_nontax_basic_smw_year",
]);

type Amounts = Record<string, string>;

function historicalDeductions(values: Amounts, grossTaxableCents: number) {
  // The current DAT layout stores the resulting net amount but omits the
  // exemption details. Carry forward the reported deduction when editing it.
  if (!["exmpn_amt", "exmpn_code", "heath_premium"].some((key) => key in values) &&
      values.gross_comp_income?.trim() && values.net_taxable_comp_income?.trim()) {
    const net = cents(values.net_taxable_comp_income);
    const reported = cents(values.gross_comp_income) - net;
    // A zero net can only establish a lower bound on the historical deduction.
    return Math.max(net ? 0 : 50_000 * 100, reported);
  }
  const code = (values.exmpn_code ?? "").trim().toUpperCase();
  const dependents = Number(/^(?:ME|S)([1-4])$/.exec(code)?.[1] ?? 0);
  // RR 10-2008 Annex C. An unspecified code assumes the basic personal exemption alone.
  const exemption = values.exmpn_amt?.trim()
    ? cents(values.exmpn_amt)
    : code === "Z"
      ? 0
      : (50_000 + 25_000 * dependents) * 100;
  // Enter only eligible premiums for the family. Gross compensation establishes a lower bound on family income.
  const premium =
    grossTaxableCents <= 250_000 * 100 ? Math.min(cents(values.heath_premium || "0"), 2_400 * 100) : 0;
  return exemption + premium;
}

// A sparse imported employee can have a reported subtotal without individual components.
// Keep that amount until a supporting component is edited (even when explicitly cleared).
function reportedOrSum(values: Amounts, key: string, parts: (number | undefined)[]) {
  if (parts.some((part) => part !== undefined)) {
    return parts.reduce<number>((total, part) => total + (part ?? 0), 0);
  }
  return values[key]?.trim() ? cents(values[key]) : undefined;
}

function wageEquivalents(values: Amounts): Amounts {
  if (!("pres_nontax_basic_smw_day" in values) || !("factor_used" in values)) {
    const equivalents: Amounts = {};
    for (const key of ["pres_nontax_basic_smw_month", "pres_nontax_basic_smw_year"]) {
      if (values[key]?.trim()) equivalents[key] = decimal(cents(values[key]));
    }
    return equivalents;
  }
  const daily = BigInt(cents(values.pres_nontax_basic_smw_day || "0"));
  const factor = BigInt(cents(values.factor_used || "0"));
  const product = daily * factor;
  return {
    pres_nontax_basic_smw_year: decimal(Number((product + 50n) / 100n)),
    pres_nontax_basic_smw_month: decimal(Number((product + 600n) / 1200n)),
  };
}

export function calculateCompensationTotals(values: Amounts, schedule: string, year?: number): Amounts {
  if (year === undefined) return legacyCompensationTotals(values, schedule);
  const rates = compensationTaxSchedule(year);
  if (!rates) throw new Error("Graduated compensation tax rates are available from 2010.");

  const computed: Amounts = {};
  const amount = (key: string) => (key in values ? cents(values[key] || "0") : undefined);
  const subtotal = (key: string, parts: (number | undefined)[]) => {
    const value = reportedOrSum(values, key, parts);
    if (value !== undefined) computed[key] = decimal(value);
    return value;
  };
  const minimumWage = schedule === "D2";
  const presentNonTax = subtotal("pres_total_nontax_comp_income", presentExempt.map(amount));
  const previousNonTax = subtotal("prev_total_nontax_comp_income", previousExempt.map(amount));
  const presentTax = subtotal(
    "pres_total_comp",
    (minimumWage ? presentTaxable.slice(1) : presentTaxable).map(amount),
  );
  const previousTax = subtotal(
    "prev_total_taxable",
    (minimumWage ? previousTaxable.slice(1) : previousTaxable).map(amount),
  );
  subtotal("pres_nontax_gross_comp_income", [presentTax, presentNonTax]);
  subtotal("prev_nontax_gross_comp_income", [previousTax, previousNonTax]);
  const combined = subtotal("gross_comp_income", [presentTax, previousTax]);
  const deductions = year < 2018 ? historicalDeductions(values, combined ?? 0) : 0;
  const net = subtotal("net_taxable_comp_income", [
    combined === undefined ? undefined : Math.max(0, combined - deductions),
  ]);
  const taxDue = net === undefined ? (amount("tax_due") ?? 0) : annualCompensationTax(net, rates);
  computed.tax_due = decimal(taxDue);

  // Revised 1604-C Alphalist (RMC 160-2022 Annex A/B, columns 14–18).
  const withheldKeys = ["pres_tax_wthld", "prev_tax_wthld", "tax_credit_pera"];
  const adjustedKeys = ["amt_wthld_dec", "over_wthld", "actual_amt_wthld"];
  if (
    withheldKeys.some((key) => key in values) ||
    !adjustedKeys.some((key) => values[key]?.trim()) ||
    net !== undefined
  ) {
    const withheld = sum(withheldKeys.map((key) => amount(key) ?? 0));
    computed.amt_wthld_dec = decimal(Math.max(0, taxDue - withheld));
    computed.over_wthld = decimal(Math.max(0, withheld - taxDue));
    computed.actual_amt_wthld = decimal(taxDue);
  } else {
    for (const key of adjustedKeys) if (key in values) computed[key] = values[key];
  }
  if (minimumWage) Object.assign(computed, wageEquivalents(values));
  return computed;
}

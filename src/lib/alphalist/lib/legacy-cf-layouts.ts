// Detail order comes from the retained generator in BIRALPHA74/FORMS/mn1604CF OLD.SCT.
// Technical Annex A-2009 describes the same schedule payloads.
const employee = ["tin", "branch_code", "last_name", "first_name", "middle_name"];
const payee = ["tin", "branch_code", "registered_name", "last_name", "first_name", "middle_name"];
const dates = ["employment_from", "employment_to"];
const presentExempt = [
  "pres_nontax_13th_month",
  "pres_nontax_de_minimis",
  "pres_nontax_sss_gsis_oth_cont",
  "pres_nontax_salaries",
];
const presentTaxable = [
  "pres_taxable_basic_salary",
  "pres_taxable_13th_month",
  "pres_taxable_salaries",
];
const previousExempt = [
  "prev_nontax_13th_month",
  "prev_nontax_de_minimis",
  "prev_nontax_sss_gsis_oth_cont",
  "prev_nontax_salaries",
  "prev_total_nontax_comp_income",
];
const previousTaxable = ["prev_taxable_13th_month", "prev_taxable_salaries", "prev_total_taxable"];
const deductions = ["exmpn_code", "exmpn_amt", "heath_premium", "net_taxable_comp_income", "tax_due"];
const withholding = ["pres_tax_wthld", "amt_wthld_dec", "over_wthld", "actual_amt_wthld"];
const payroll = [
  "gross_comp_income",
  ...presentExempt, "total_nontax_comp_income",
  ...presentTaxable, "total_taxable_comp_income",
  ...deductions, ...withholding, "subs_filing",
];

export const legacyCfLayouts = {
  D5: [
    ...payee, "status_code", "atc_code", "income_payment", "tax_rate", "actual_amt_wthld",
  ],
  D6: [
    ...employee, "atc_code", "fringe_benefit", "monetary_value", "actual_amt_wthld",
  ],
  "D7.1": [...employee, ...dates, ...payroll],
  "D7.2": [
    ...employee, "gross_comp_income", ...presentExempt, "total_nontax_comp_income",
    "pres_taxable_basic_salary", "pres_taxable_salaries", ...deductions,
  ],
  "D7.3": [...employee, ...payroll],
  "D7.4": [
    ...employee, "gross_comp_income", ...previousExempt,
    "prev_taxable_basic_salary", ...previousTaxable,
    ...presentExempt, "pres_total_nontax_comp_income",
    ...presentTaxable, "pres_total_comp", "total_taxable_comp_income",
    ...deductions, "prev_tax_wthld", ...withholding,
  ],
  "D7.5": [
    ...employee, "region_num",
    "prev_nontax_gross_comp_income", "prev_nontax_basic_smw", "prev_nontax_holiday_pay",
    "prev_nontax_overtime_pay", "prev_nontax_night_diff", "prev_nontax_hazard_pay",
    ...previousExempt, ...previousTaxable, ...dates,
    "pres_nontax_gross_comp_income", "pres_nontax_basic_smw_day", "pres_nontax_basic_smw_month",
    "pres_nontax_basic_smw_year", "factor_used", "pres_nontax_holiday_pay",
    "pres_nontax_overtime_pay", "pres_nontax_night_diff", "pres_nontax_hazard_pay",
    ...presentExempt, ...presentTaxable.slice(1), "pres_total_comp", "gross_comp_income",
    ...deductions, "prev_tax_wthld", ...withholding,
  ],
} as const;

export type LegacyCfSchedule = keyof typeof legacyCfLayouts;
export const legacyCfSchedules = Object.keys(legacyCfLayouts) as LegacyCfSchedule[];

const textColumns = new Set([
  ...payee, ...dates, "status_code", "atc_code", "subs_filing", "exmpn_code", "region_num",
]);

export function legacyCfControls(schedule: LegacyCfSchedule) {
  if (schedule === "D5") return ["income_payment", "actual_amt_wthld"];
  return legacyCfLayouts[schedule].filter((name) => !textColumns.has(name) && name !== "factor_used");
}

export const legacyCfTextColumn = (name: string) => textColumns.has(name);

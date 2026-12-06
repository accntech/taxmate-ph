import type { Field } from "./domain";
import type { EntrySection } from "./payment-entry-layout";

// Original sources: sched1de.scx/sct and sched2de.scx/sct, Pageframe1 pages 1–3.
// These definitions affect presentation only; stored keys and export order stay intact.
export function compensationEntrySections(schedule: string, fields: Field[]): EntrySection[] {
  const minimumWage = schedule === "D2";
  const labels: Record<string, string> = {
    region_num: "Region",
    employment_status: "Employment status",
    reason_separation: "Reason for separation",
    factor_used: "Factor used (days per year)",
    nontax_basic_sal: minimumWage ? "Present employer · Net statutory minimum wage" : "Present employer · Non-taxable basic salary",
    tax_basic_sal: "Present employer · Taxable basic salary",
    pres_nontax_gross_comp_income: "Present employer · Gross compensation income",
    prev_nontax_gross_comp_income: "Previous employer · Gross compensation income",
    pres_total_nontax_comp_income: "Present employer · Total non-taxable compensation",
    prev_total_nontax_comp_income: "Previous employer · Total non-taxable compensation",
    pres_total_comp: "Present employer · Total taxable compensation",
    prev_total_taxable: "Previous employer · Total taxable compensation",
    gross_comp_income: "Combined taxable compensation income",
    prev_nontax_basic_smw: minimumWage ? "Previous employer · Statutory minimum wage" : "Previous employer · Non-taxable basic salary",
    prev_taxable_basic_salary: "Previous employer · Taxable basic salary",
    pres_nontax_basic_smw_day: "Present employer · Statutory minimum wage per day",
    pres_nontax_basic_smw_month: "Present employer · Statutory minimum wage per month",
    pres_nontax_basic_smw_year: "Present employer · Statutory minimum wage per year",
    over_wthld: "Overwithheld tax refunded",
    tax_credit_pera: "PERA tax credit",
    exmpn_amt: "Exemption amount",
    exmpn_code: "Exemption code",
  };
  for (const [prefix, employer] of [["pres", "Present employer"], ["prev", "Previous employer"]]) {
    for (const [suffix, label] of Object.entries({
      nontax_13th_month: "Non-taxable 13th month & other benefits",
      nontax_de_minimis: "De minimis benefits",
      nontax_sss_gsis_oth_cont: "SSS, GSIS, Pag-IBIG & union dues",
      nontax_salaries: "Other non-taxable salaries & compensation",
      nontax_holiday_pay: "Holiday pay",
      nontax_overtime_pay: "Overtime pay",
      nontax_night_diff: "Night shift differential",
      nontax_hazard_pay: "Hazard pay",
      taxable_13th_month: "Taxable 13th month & other benefits",
      taxable_salaries: "Other taxable salaries & compensation",
    })) labels[`${prefix}_${suffix}`] = `${employer} · ${label}`;
  }
  const assigned = new Set<string>();
  const select = (keys: string[]) => keys.flatMap((key) => {
    const field = fields.find((candidate) => candidate.key === key);
    if (!field || assigned.has(key)) return [];
    assigned.add(key);
    return [{ ...field, label: labels[key] || field.label }];
  });
  const nonTaxable = (prefix: "pres" | "prev") => [
    ...(prefix === "pres"
      ? ["pres_nontax_basic_smw_day", "pres_nontax_basic_smw_month", "pres_nontax_basic_smw_year", "nontax_basic_sal"]
      : ["prev_nontax_basic_smw"]),
    ...["holiday_pay", "overtime_pay", "night_diff", "hazard_pay", "13th_month", "de_minimis", "sss_gsis_oth_cont", "salaries"].map((suffix) => `${prefix}_nontax_${suffix}`),
    `${prefix}_total_nontax_comp_income`,
  ];
  const sections: EntrySection[] = [
    { id: "recipient", title: "Employee details", groups: [{ fields: select(["tin", "branch_code", "last_name", "first_name", "middle_name", "region_num", "nationality"]) }] },
    { id: "employment", title: "Employment details", groups: [{ fields: select(["employment_status", "employment_from", "employment_to", "reason_separation", "subs_filing", ...(minimumWage ? ["factor_used"] : [])]) }] },
    { id: "gross", title: "Gross compensation", description: "Total compensation before separating taxable and non-taxable amounts.", groups: [{ fields: select(["pres_nontax_gross_comp_income", "prev_nontax_gross_comp_income"]) }] },
    { id: "non-taxable", title: "Non-taxable compensation", groups: [
      { title: "Present employer", fields: select(nonTaxable("pres")) },
      { title: "Previous employer", fields: select(nonTaxable("prev")) },
    ] },
    { id: "taxable", title: "Taxable compensation", groups: [
      { title: "Present employer", fields: select([...(minimumWage ? [] : ["tax_basic_sal"]), "pres_taxable_13th_month", "pres_taxable_salaries", "pres_total_comp"]) },
      { title: "Previous employer", fields: select(["prev_taxable_basic_salary", "prev_taxable_13th_month", "prev_taxable_salaries", "prev_total_taxable"]) },
      { title: "Combined compensation", fields: select(["gross_comp_income"]) },
    ] },
    { id: "other-items", title: "Other items", groups: [
      { title: "Tax computation", fields: select(["net_taxable_comp_income", "tax_due"]) },
      { title: "Withholding & adjustments", fields: select(["pres_tax_wthld", "prev_tax_wthld", "amt_wthld_dec", "over_wthld", "tax_credit_pera", "actual_amt_wthld"]) },
    ] },
    { id: "additional", title: "Additional fields", collapsed: true, description: "Fields hidden in the original schedule are retained here for reviewing existing records.", groups: [{ fields: select(["exmpn_code", "exmpn_amt", "heath_premium", ...(minimumWage ? ["tax_basic_sal"] : ["factor_used"])]) }] },
  ];
  const remaining = fields.filter((field) => !assigned.has(field.key));
  if (remaining.length) sections.push({ id: "other-details", title: "Other details", groups: [{ fields: remaining }] });
  return sections.map((section) => ({ ...section, groups: section.groups.filter((group) => group.fields.length) }))
    .filter((section) => section.groups.length);
}

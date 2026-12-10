import type { Field } from "./domain";

export type CompensationSectionId =
  | "recipient"
  | "employment"
  | "present-employer"
  | "previous-employer"
  | "historical-deductions"
  | "tax-review"
  | "additional";

export type CompensationGroupId =
  | "identity"
  | "registration"
  | "period"
  | "status"
  | "wage-basis"
  | "taxable"
  | "exempt"
  | "employer-totals"
  | "withholding"
  | "summary"
  | "adjustments"
  | "filing"
  | "legacy";

export type CompensationEntryField = Field & { reference?: string };
export type CompensationEntryGroup = {
  id: CompensationGroupId;
  title?: string;
  fields: CompensationEntryField[];
};
export type CompensationEntrySection = {
  id: CompensationSectionId;
  title: string;
  description?: string;
  collapsed?: boolean;
  groups: CompensationEntryGroup[];
};

// Item references describe the corresponding Form 2316 amount or identity field.
// 1604C-only inputs, including withholding before adjustment, have no item number.
const itemReferences: Partial<Record<string, string>> = {
  tin: "3",
  last_name: "4",
  first_name: "4",
  middle_name: "4",
  employment_from: "2",
  employment_to: "2",
  pres_nontax_basic_smw_day: "9",
  pres_nontax_basic_smw_month: "10",
  pres_nontax_gross_comp_income: "19",
  prev_total_taxable: "22",
  gross_comp_income: "23",
  tax_due: "24",
  tax_credit_pera: "27",
  actual_amt_wthld: "28",
  nontax_basic_sal: "29",
  pres_nontax_holiday_pay: "30",
  pres_nontax_overtime_pay: "31",
  pres_nontax_night_diff: "32",
  pres_nontax_hazard_pay: "33",
  pres_nontax_13th_month: "34",
  pres_nontax_de_minimis: "35",
  pres_nontax_sss_gsis_oth_cont: "36",
  pres_nontax_salaries: "37",
  pres_total_nontax_comp_income: "38",
  tax_basic_sal: "39",
  pres_taxable_13th_month: "48",
  pres_total_comp: "52",
};

const exemptionKeys = ["exmpn_code", "exmpn_amt", "heath_premium"];
const exemptBreakdown = [
  "nontax_holiday_pay",
  "nontax_overtime_pay",
  "nontax_night_diff",
  "nontax_hazard_pay",
  "nontax_13th_month",
  "nontax_de_minimis",
  "nontax_sss_gsis_oth_cont",
  "nontax_salaries",
];

export function compensationFieldLabels(minimumWage: boolean): Record<string, string> {
  const labels: Record<string, string> = {
    region_num: "Region",
    employment_status: "Employment status",
    reason_separation: "Reason for separation",
    factor_used: "Days per year",
    nontax_basic_sal: minimumWage
      ? "Present employer · Actual net statutory minimum wage"
      : "Present employer · Non-taxable basic salary",
    tax_basic_sal: "Present employer · Taxable basic salary",
    pres_nontax_gross_comp_income: "Present employer · Gross compensation income",
    prev_nontax_gross_comp_income: "Previous employer · Gross compensation income",
    pres_total_nontax_comp_income: "Present employer · Total non-taxable compensation",
    prev_total_nontax_comp_income: "Previous employer · Total non-taxable compensation",
    pres_total_comp: "Present employer · Total taxable compensation",
    prev_total_taxable: "Previous employer · Total taxable compensation",
    gross_comp_income: "Combined taxable compensation income",
    pres_tax_wthld: "Present employer tax withheld before adjustment",
    prev_tax_wthld: "Previous employer tax withheld",
    amt_wthld_dec: "Additional withholding at year-end or last pay",
    prev_nontax_basic_smw: minimumWage
      ? "Previous employer · Actual statutory minimum wage"
      : "Previous employer · Non-taxable basic salary",
    prev_taxable_basic_salary: "Previous employer · Taxable basic salary",
    pres_nontax_basic_smw_day: "Present employer · Daily statutory minimum wage",
    pres_nontax_basic_smw_month: "Present employer · Monthly equivalent",
    pres_nontax_basic_smw_year: "Present employer · Annual equivalent",
    over_wthld: "Overwithheld tax refunded",
    actual_amt_wthld: "Total taxes withheld including PERA credit",
    tax_credit_pera: "PERA tax credit",
    exmpn_amt: "Exemption amount",
    exmpn_code: "Exemption code",
    heath_premium: "Eligible health insurance premium",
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
  return labels;
}

// This descriptor changes presentation only. The catalog keys and export order stay intact.
export function compensationEntrySections(schedule: string, fields: Field[], year: number): CompensationEntrySection[] {
  const minimumWage = schedule === "D2";
  const historical = year >= 2010 && year < 2018;
  const labels = compensationFieldLabels(minimumWage);
  const remaining = new Map(fields.map((field) => [field.key, field]));
  const group = (id: CompensationGroupId, keys: string[], title?: string): CompensationEntryGroup => ({
    id,
    title,
    fields: keys.flatMap((key) => {
      const field = remaining.get(key);
      if (!field) return [];
      remaining.delete(key);
      const reference = minimumWage && key === "tax_basic_sal" ? undefined : itemReferences[key];
      return [{ ...field, label: labels[key] || field.label, reference }];
    }),
  });

  const sections: CompensationEntrySection[] = [
    {
      id: "recipient",
      title: "Employee details",
      groups: [
        group("identity", ["tin", "branch_code", "last_name", "first_name", "middle_name"]),
        group("registration", ["region_num", "nationality"]),
      ],
    },
    {
      id: "employment",
      title: "Employment details",
      groups: [
        group("period", ["employment_from", "employment_to"]),
        group("status", ["employment_status", "reason_separation"]),
      ],
    },
    {
      id: "present-employer",
      title: "Present employer",
      groups: [
        ...(minimumWage ? [group("wage-basis", [
          "nontax_basic_sal",
          "pres_nontax_basic_smw_day",
          "factor_used",
          "pres_nontax_basic_smw_month",
          "pres_nontax_basic_smw_year",
        ], "Statutory minimum wage")] : []),
        group("taxable", [
          ...(minimumWage ? [] : ["tax_basic_sal"]),
          "pres_taxable_13th_month",
          "pres_taxable_salaries",
        ], "Taxable compensation"),
        group("exempt", [
          ...(minimumWage ? [] : ["nontax_basic_sal"]),
          ...exemptBreakdown.map((key) => `pres_${key}`),
        ], "Non-taxable compensation"),
        group("employer-totals", [
          "pres_nontax_gross_comp_income",
          "pres_total_nontax_comp_income",
          "pres_total_comp",
        ], "Compensation totals"),
        group("withholding", ["pres_tax_wthld"]),
      ],
    },
    {
      id: "previous-employer",
      title: "Previous employer",
      collapsed: true,
      groups: [
        group("taxable", [
          "prev_taxable_basic_salary",
          "prev_taxable_13th_month",
          "prev_taxable_salaries",
        ], "Taxable compensation"),
        group("exempt", [
          "prev_nontax_basic_smw",
          ...exemptBreakdown.map((key) => `prev_${key}`),
        ], "Non-taxable compensation"),
        group("employer-totals", [
          "prev_nontax_gross_comp_income",
          "prev_total_nontax_comp_income",
          "prev_total_taxable",
        ], "Compensation totals"),
        group("withholding", ["prev_tax_wthld"]),
      ],
    },
  ];

  if (historical) {
    sections.push({
      id: "historical-deductions",
      title: "Historical deductions",
      description: "A blank exemption uses the basic ₱50,000 unless an exemption code specifies otherwise. Enter only eligible health insurance premiums.",
      groups: [group("legacy", exemptionKeys)],
    });
  }

  sections.push({
    id: "tax-review",
    title: "Tax review",
    groups: [
      group("summary", ["gross_comp_income", "net_taxable_comp_income", "tax_due"], "Tax computation"),
      group("adjustments", ["tax_credit_pera", "amt_wthld_dec", "over_wthld", "actual_amt_wthld"], "Withholding adjustments"),
      group("filing", ["subs_filing"]),
    ],
  });

  sections.push({
    id: "additional",
    title: "Additional fields",
    collapsed: true,
    groups: [group("legacy", [...remaining.keys()])],
  });

  return sections
    .map((section) => ({ ...section, groups: section.groups.filter(({ fields }) => fields.length) }))
    .filter(({ groups }) => groups.length);
}

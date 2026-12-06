// Column order follows the active DAT writers in the installed Alphalist forms.
// Dollar-prefixed columns come from the filing and the other columns from the entry.
export type DatSchedule = {
  detail: readonly string[];
  control: string;
  totals: readonly string[];
};
export type DatLayout = {
  header: "annual" | "HQAP" | "HMAP" | "HSAWT";
  schedules: Record<string, DatSchedule>;
};

const identity = ["tin", "branch_code"];
const individual = ["last_name", "first_name", "middle_name"];
const payee = [...identity, "registered_name", ...individual];
const incomeAndTax = ["income_payment", "actual_amt_wthld"];
const fringe = ["fringe_benefit", "monetary_value", "actual_amt_wthld"];
const atc = "atc_code";
const rate = "tax_rate";
const annualKey = [
  "$schedule",
  "$form",
  "$agentTin",
  "$agentBranch",
  "$period",
  "$sequence",
];
const quarterKey = ["$schedule", "$form"];
const annualEmployee = [...annualKey, ...identity, ...individual, "region_num"];
const employmentDates = ["employment_from", "employment_to"];
const employmentCodes = [
  "nationality",
  "employment_status",
  "reason_separation",
  "subs_filing",
];
const previousExempt = [
  "prev_nontax_13th_month",
  "prev_nontax_de_minimis",
  "prev_nontax_sss_gsis_oth_cont",
  "prev_nontax_salaries",
  "prev_total_nontax_comp_income",
];
const previousTaxable = [
  "prev_taxable_13th_month",
  "prev_taxable_salaries",
  "prev_total_taxable",
];
const presentExempt = [
  "pres_nontax_13th_month",
  "pres_nontax_de_minimis",
  "pres_nontax_sss_gsis_oth_cont",
  "pres_nontax_salaries",
  "pres_total_nontax_comp_income",
];
const presentTaxable = [
  "pres_taxable_13th_month",
  "pres_taxable_salaries",
  "pres_total_comp",
];
const compensationTotals = [
  "gross_comp_income",
  "net_taxable_comp_income",
  "tax_due",
  "prev_tax_wthld",
  "pres_tax_wthld",
  "amt_wthld_dec",
  "over_wthld",
  "actual_amt_wthld",
];
const previousBasic = [
  "prev_nontax_gross_comp_income",
  "prev_nontax_basic_smw",
];
const previousMinimumWage = [
  ...previousBasic,
  "prev_nontax_holiday_pay",
  "prev_nontax_overtime_pay",
  "prev_nontax_night_diff",
  "prev_nontax_hazard_pay",
  ...previousExempt,
  ...previousTaxable,
];
const presentMinimumWage = [
  "pres_nontax_gross_comp_income",
  "pres_nontax_basic_smw_day",
  "pres_nontax_basic_smw_month",
  "pres_nontax_basic_smw_year",
  "pres_nontax_holiday_pay",
  "pres_nontax_overtime_pay",
  "pres_nontax_night_diff",
  "pres_nontax_hazard_pay",
  ...presentExempt,
  ...presentTaxable,
];

const mapLayout: DatLayout = {
  header: "HMAP",
  schedules: {
    D1: {
      detail: [
        "DMAP",
        "$detailForm",
        "$sequence",
        ...payee,
        "$period",
        atc,
        "nature_income",
        rate,
        ...incomeAndTax,
      ],
      control: "CMAP",
      totals: incomeAndTax,
    },
  },
};

export const datLayouts: Readonly<Record<string, DatLayout>> = {
  "1600VT": mapLayout,
  "1600PT": mapLayout,
  "1601EQ": {
    header: "HQAP",
    schedules: {
      D1: {
        detail: [
          ...quarterKey,
          "$sequence",
          ...payee,
          "$period",
          atc,
          rate,
          ...incomeAndTax,
        ],
        control: "C1",
        totals: incomeAndTax,
      },
      D2: {
        detail: [
          ...quarterKey,
          "$sequence",
          ...payee,
          "$period",
          atc,
          "income_payment",
        ],
        control: "C2",
        totals: ["income_payment"],
      },
    },
  },
  "1601FQ": {
    header: "HQAP",
    schedules: {
      D1: {
        detail: [
          ...quarterKey,
          ...payee,
          "$period",
          "$sequence",
          atc,
          rate,
          ...incomeAndTax,
        ],
        control: "C1",
        totals: incomeAndTax,
      },
      D2: {
        detail: [
          ...quarterKey,
          ...identity,
          ...individual,
          "$period",
          "$sequence",
          atc,
          ...fringe,
        ],
        control: "C2",
        totals: fringe,
      },
      D3: {
        detail: [
          ...quarterKey,
          ...payee,
          "$period",
          "$sequence",
          "status_code",
          atc,
          "income_payment",
        ],
        control: "C3",
        totals: ["income_payment"],
      },
    },
  },
  "1621": {
    header: "HQAP",
    schedules: {
      D1: {
        detail: [
          "DQAP",
          "$detailForm",
          "$sequence",
          ...identity,
          "registered_name",
          "date_death",
          "date_wtheld",
          "$period",
          rate,
          ...incomeAndTax,
        ],
        control: "CQAP",
        totals: incomeAndTax,
      },
    },
  },
  "1604C": {
    header: "annual",
    schedules: {
      D1: {
        detail: [
          ...annualEmployee,
          ...previousBasic,
          ...previousExempt,
          "prev_taxable_basic_salary",
          ...previousTaxable,
          ...employmentDates,
          "pres_nontax_gross_comp_income",
          "nontax_basic_sal",
          ...presentExempt,
          "tax_basic_sal",
          ...presentTaxable,
          ...compensationTotals,
          ...employmentCodes,
          "tax_credit_pera",
        ],
        control: "C1",
        totals: [
          ...previousBasic,
          ...previousExempt,
          "prev_taxable_basic_salary",
          ...previousTaxable,
          "pres_nontax_gross_comp_income",
          "nontax_basic_sal",
          ...presentExempt,
          "tax_basic_sal",
          ...presentTaxable,
          ...compensationTotals,
          "tax_credit_pera",
        ],
      },
      D2: {
        detail: [
          ...annualEmployee,
          ...previousMinimumWage,
          ...employmentDates,
          ...presentMinimumWage.slice(0, 4),
          "factor_used",
          ...presentMinimumWage.slice(4),
          ...compensationTotals,
          ...employmentCodes,
          "tax_credit_pera",
          "nontax_basic_sal",
        ],
        control: "C2",
        totals: [
          ...previousMinimumWage,
          ...presentMinimumWage,
          ...compensationTotals,
          "tax_credit_pera",
          "nontax_basic_sal",
        ],
      },
    },
  },
  "1604E": {
    header: "annual",
    schedules: {
      D3: {
        detail: [
          ...annualKey,
          ...payee,
          atc,
          "income_payment",
          rate,
          "actual_amt_wthld",
        ],
        control: "C3",
        totals: ["actual_amt_wthld"],
      },
      D4: {
        detail: [...annualKey, ...payee, atc, "income_payment"],
        control: "C4",
        totals: ["income_payment"],
      },
    },
  },
  "1604F": {
    header: "annual",
    schedules: {
      D4: {
        detail: [
          ...annualKey,
          ...payee,
          "status_code",
          atc,
          "income_payment",
          rate,
          "actual_amt_wthld",
        ],
        control: "C4",
        totals: incomeAndTax,
      },
      D5: {
        detail: [...annualKey, ...identity, ...individual, atc, ...fringe],
        control: "C5",
        totals: fringe,
      },
      D6: {
        detail: [...annualKey, ...payee, "status_code", atc, "income_payment"],
        control: "C6",
        totals: ["income_payment"],
      },
    },
  },
  SAWT: {
    header: "HSAWT",
    schedules: {
      D1: {
        detail: [
          "DSAWT",
          "$detailForm",
          "$sequence",
          ...payee,
          "$period",
          "nature_income",
          atc,
          rate,
          ...incomeAndTax,
        ],
        control: "CSAWT",
        totals: incomeAndTax,
      },
    },
  },
};

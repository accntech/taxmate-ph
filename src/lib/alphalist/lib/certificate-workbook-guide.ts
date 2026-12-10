import { filingLabel, type Filing } from "./domain";
import { importWorkbookGuide } from "./import-workbook-guide";

type ColumnGuide = [key: string, instruction: string, example?: string];

function creditColumns(filing: Filing): ColumnGuide[] {
  const month = String(filing.month).padStart(2, "0");
  const end = new Date(Date.UTC(filing.year, filing.month, 0)).getUTCDate();
  return [
    ["payee_tin", "Your 9-digit TIN from item 2. It must match this filing.", "001234567"],
    ["payee_branch_code", "Your branch code from item 2. Keep its leading zeros.", "0000"],
    ["period_from", "Start date from item 1, within the selected filing period.", `${filing.year}-${month}-01`],
    ["period_to", "End date from item 1, within the selected filing period.", `${filing.year}-${month}-${end}`],
    ["payor_tin", "The withholding agent's 9-digit TIN from item 6.", "000111222"],
    ["payor_branch_code", "The withholding agent's branch code from item 6.", "0001"],
    ["payor_name", "The withholding agent's name from item 7.", "Sample Payor"],
    ["atc_code", "Copy the Alphanumeric Tax Code for the line in Part III.", "WI010"],
    ["income_payment", "Use the payment total for that ATC line in Part III.", "20000.00"],
    ["tax_withheld", "Copy the positive tax withheld for that line in Part III.", "1000.00"],
    ["nature_income", "Optional. Copy the description of the payment in Part III."],
    ["tax_rate", "Use the verified rate if TaxMate cannot infer it from the amounts.", "5"],
  ];
}

function payrollColumns(year: number): ColumnGuide[] {
  return [
    ["employer_tin", "Present employer TIN from item 12. It must match the filing.", "001234567"],
    ["employer_branch_code", "Present employer branch from item 12. It must match the filing.", "0000"],
    ["tax_year", "Year from item 1. It must match the filing year.", String(year)],
    ["minimum_wage_earner", "Enter Y if item 11 is checked, or N if it is unchecked.", "N"],
    ["tin", "Employee's 9-digit TIN from item 3.", "000000123"],
    ["branch_code", "Employee's branch code from item 3. Preserve leading zeros.", "0000"],
    ["last_name", "Employee's surname from item 4.", "Santos"],
    ["first_name", "Employee's given name from item 4.", "Ana"],
    ["employment_from", "Optional. Use item 2. Both dates must be in the filing year.", `${year}-01-01`],
    ["employment_to", "Optional. Use item 2. The end date cannot precede the start.", `${year}-12-31`],
    ["pres_total_comp", "Required. Copy item 21 or item 52.", "250000.00"],
    ["pres_total_nontax_comp_income", "Required. Copy item 20 or item 38.", "30000.00"],
    ["prev_total_taxable", "Required. Copy item 22. Use 0 if there was no prior employer.", "0"],
    ["prev_total_nontax_comp_income", "Required. Use the prior employer's Form 2316 or payroll.", "0"],
    ["tax_basic_sal", "Use item 39 for a non-minimum-wage employee, as in this example.", "250000.00"],
    ["pres_nontax_13th_month", "Copy the non-taxable 13th month pay and benefits from item 34.", "30000.00"],
    ["tax_due", "Required. Copy item 24, including a reported zero.", "0"],
    ["prev_tax_wthld", "Required. Copy item 25B. Use 0 if there was no prior employer.", "0"],
    ["pres_tax_wthld", "Required. Use January–November withholding from payroll.", "0"],
    ["amt_wthld_dec", "Required. Use tax actually withheld at year-end or last pay from payroll.", "0"],
    ["over_wthld", "Required. Use tax actually refunded to the employee from payroll.", "0"],
    ["present_withheld_as_adjusted", "Optional. Copy item 25A as a check against the payroll figures.", "0"],
    ["tax_credit_pera", "If applicable, copy the PERA tax credit from item 27."],
    ["actual_amt_wthld", "Optional. Copy item 28 as a check against the reported total."],
  ];
}

export function certificateWorkbookGuide(
  filing: Filing, kind: "2307" | "2316", dataSheet: string, labels: ReadonlyMap<string, string>,
) {
  const credit = kind === "2307";
  const fields = credit ? creditColumns(filing) : payrollColumns(filing.year);
  return importWorkbookGuide({
    title: credit ? `Import received Form 2307 · ${filingLabel(filing)}` : `Import Form 2316 and payroll · ${filing.year}`,
    dataSheet,
    rowInstructions: credit
      ? "Enter one row per creditable income-tax ATC line from a received certificate."
      : "Enter one annual record per employee. Gather Form 2316 and the detailed payroll records before starting.",
    repeatImports: credit
      ? "TaxMate skips matching saved lines one for one. Review saved records before importing a corrected certificate."
      : "TaxMate skips matching employee records. If an employee's figures conflict, review the existing record before you retry.",
    details: [
      [credit ? "What to copy from Form 2307" : "What to copy from Form 2316 and payroll"],
      ...(credit ? [
        ["Payee and payor", "The payee is the taxpayer who received payment. The payor is the agent who withheld the tax."],
        ["Use the income-tax section", "Use the creditable income-tax lines in Part III. Skip business tax lines and the totals row."],
        ["Use the period on the certificate", "Both dates must fall inside this SAWT filing period. Use one line for each creditable ATC shown."],
        ["Check the rate", "You can leave Tax rate blank if one reference rate applies throughout and reproduces the listed tax."],
        ["", "If the preview asks for a rate, enter the verified rate and keep Tax withheld as shown on the certificate."],
      ] : [
        ["Confirm missing amounts", "Enter 0 for required amounts only when records confirm zero. Leave fields that do not apply blank."],
        ["Use Form 2316 and payroll", "Form 2316 alone does not show the three separate payroll amounts needed for present-employer withholding."],
        ["Match totals to the breakdown", "Use items 29–37 for the present employer's non-taxable breakdown and 39–51B for taxable amounts."],
        ["", "Enter the matching components in their columns. For a prior employer, use their Form 2316 or payroll details."],
        ["Check your withholding", "Item 25A equals January–November withholding plus year-end or last-pay withholding minus the refund."],
        ["", "Item 28 adds the previous employer withholding (25B) and any PERA credit (27) to item 25A."],
      ]),
      [],
      ["Column", credit ? "Where to find it on Form 2307" : "Where to find it in Form 2316 or payroll", "Example only"],
      ...fields.map(([key, instruction, example = ""]) => [labels.get(key) ?? key, instruction, example]),
    ],
  });
}

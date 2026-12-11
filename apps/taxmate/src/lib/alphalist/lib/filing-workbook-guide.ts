import { filingLabel, formFor, type Filing, type Schedule } from "./domain";
import { importWorkbookGuide } from "./import-workbook-guide";

const recordFields: Record<string, string> = {
  tin: "Required. Enter the recipient's 9-digit TIN without hyphens.",
  branch_code: "Required. Enter the 4-digit branch code. Head office is 0000.",
  registered_name: "Copy the registered name or use the separate name columns.",
  last_name: "Enter the surname here. Put the given name in First name.",
  first_name: "Enter the given name from the employee's records.",
  atc_code: "Required. Copy the Alphanumeric Tax Code (2 letters and 3 digits).",
  income_payment: "Required. Enter a positive payment amount before withholding.",
  tax_rate: "Enter the verified rate for this line. Use 5 to represent 5%.",
  actual_amt_wthld: "Enter the amount actually withheld from the supporting record.",
  date_death: "Required. Copy the date of death from the supporting record.",
  date_wtheld: "Required. Enter the date tax was withheld, on or after the date of death.",
  fringe_benefit: "Use the fringe benefit amount in your supporting record.",
  monetary_value: "Use the grossed-up monetary value from your supporting record.",
  nature_income: "If available, give a short description of the payment.",
  employment_from: "Use the employee's start date within the filing year.",
  employment_to: "Use the employee's end date within the filing year.",
  tax_basic_sal: "Use the present employer's taxable basic salary from payroll.",
  pres_total_comp: "Use the present employer's total taxable compensation.",
  pres_nontax_gross_comp_income: "Use the present employer's gross taxable and non-taxable pay.",
  gross_comp_income: "Use the combined taxable pay from both employers.",
  net_taxable_comp_income: "Use the net taxable amount from the annual payroll record.",
  status_code: "Use the letter for Residency or nationality in the Alphalist editor.",
};

function fieldInstructions(form: string, schedule: Schedule, key: string) {
  if (key === "registered_name" && form === "1621") return "Required. Enter the registered name from the withdrawal record.";
  if (key === "registered_name" && form === "SAWT") return "Enter the name of the withholding agent who issued the certificate.";
  if (key === "tin" && form === "SAWT") return "Required. Enter the withholding agent's 9-digit TIN, with no hyphens.";
  if (key === "tin" && form === "1604C") return "Required. Enter the employee's 9-digit TIN, with no hyphens.";
  if (key === "last_name" && !schedule.fields.some(field => field.key === "registered_name"))
    return "An individual name is required. Enter the surname here.";
  if (key === "actual_amt_wthld" && form === "1604C") return "Use total taxes withheld including any PERA credit in payroll.";
  return recordFields[key];
}

function sampleValues(filing: Filing): Record<string, string> {
  const { form, year, month, sawtReturn } = filing;
  const date = `${year}-${String(month).padStart(2, "0")}`;
  if (form === "1604C") return {
    tin: "001234567", branch_code: "0000", last_name: "Santos", first_name: "Ana",
    employment_from: `${year}-01-01`, employment_to: `${year}-12-31`,
    tax_basic_sal: "250000.00", pres_total_comp: "250000.00", pres_nontax_gross_comp_income: "250000.00",
    gross_comp_income: "250000.00", net_taxable_comp_income: "250000.00", actual_amt_wthld: "0.00",
  };
  const vat = form === "1600VT" || (form === "SAWT" && sawtReturn?.startsWith("2550"));
  const percentage = form === "1600PT" || (form === "SAWT" && (sawtReturn?.startsWith("2551") || sawtReturn === "2553"));
  const atc = vat ? "WV010" : percentage ? "WB030" : form.endsWith("F") || form === "1601FQ" ? "WF010" : "WI010";
  const rate = percentage ? "3" : "5";
  return {
    tin: "001234567", branch_code: "0000", registered_name: "Sample Business",
    atc_code: atc, income_payment: "20000.00", tax_rate: rate, actual_amt_wthld: rate === "3" ? "600.00" : "1000.00",
    nature_income: "Sample payment", date_death: `${date}-05`, date_wtheld: `${date}-20`, status_code: "E",
  };
}

const formNotes: Record<string, string[][]> = {
  "1601EQ": [["Exempt payees (D2)", "Enter the income payment and ATC. Leave Tax rate and Actual tax withheld blank."]],
  "1601FQ": [
    ["Fringe benefits (D2)", "Use the employee's name, ATC, benefit amount, grossed-up value and actual tax withheld."],
    ["Exempt payees (D3)", "Enter the payment and ATC. For Status Code, use the letter shown under Residency or nationality."],
  ],
  "1621": [["Withdrawal record", "Use the registered name and copy both dates. Date withheld must be on or after Date of death."]],
  "1600VT": [["Payment record", "Use the VAT withholding ATC, gross payment, verified rate and actual VAT withheld for this month."]],
  "1600PT": [["Payment record", "Use the percentage-tax withholding ATC, gross payment, verified rate and tax withheld for this month."]],
  "1604C": [
    ["Annual payroll", "Use one row per employee. Enter amounts for the filing year and keep present and previous employer amounts separate."],
    ["Employment dates", "If entered, use dates in the filing year. The employment end date must be on or after the start date."],
    ["Minimum wage earners (D2)", "Use the minimum-wage and applicable non-taxable pay details from the employee's records."],
    ["Substituted filing", "If you complete this column, use Y for Yes or N for No."],
    ["Using Form 2316", "If offered under Import, use the 2316 / payroll template for that certificate and payroll workflow."],
  ],
  "1604E": [["Exempt payees (D4)", "Enter the income payment and ATC. Leave Tax rate and Actual tax withheld blank."]],
  "1604F": [
    ["Fringe benefits (D5)", "Use the employee's name, ATC, benefit amount, grossed-up value and actual tax withheld."],
    ["Status Code (D4 and D6)", "Use the letter shown under Residency or nationality in the record editor. E means domestic corporation."],
  ],
  SAWT: [
    ["Withholding agent", "Use the details of the business or person who withheld the tax and issued the certificate."],
  ],
};

export function filingWorkbookGuide(filing: Filing, dataSheet: string, labels: ReadonlyMap<string, string>) {
  const { title, schedules } = formFor(filing);
  const first = schedules[0];
  const values = sampleValues(filing);
  const example = first.fields.flatMap(({ key, label }) => values[key] === undefined ? [] : [[
    labels.get(key) ?? label, fieldInstructions(filing.form, first, key) ?? "Copy from your supporting records.", values[key],
  ]]);
  return importWorkbookGuide({
    title: `${filing.form} · ${title} · ${filingLabel(filing)}`,
    dataSheet,
    rowInstructions: filing.form === "1604C" ? "Enter one employee per row." : "Enter one payment, withholding line or benefit per row, as applicable.",
    repeatImports: "Importing the same workbook again adds the records again. Remove already imported rows from your next workbook.",
    details: [
      ["Choose the Schedule code"],
      ["Type this in Schedule", "Use it for"],
      ...schedules.map(schedule => [schedule.id, schedule.title]),
      ["Every row", "Enter a TIN, branch code and name. Use the ATC and a positive income payment wherever those columns apply."],
      ...formNotes[filing.form],
      ...(filing.form === "SAWT" ? [["Return form", filing.sawtReturn
        ? `Enter only withholding credits claimed on BIR Form ${filing.sawtReturn} for this filing period.`
        : "Use Set return form under Import to complete this older filing before generating files."]] : []),
      [],
      ["Worked example using the first schedule"],
      ["Column", "What to enter", "Example only"],
      ["Schedule", "Type the code from the schedule table above.", first.id],
      ...example,
      [],
      ["Columns by schedule"],
      ["Schedule", "Column"],
      ...schedules.flatMap(schedule => schedule.fields.map(({ key, label }) => [schedule.id, labels.get(key) ?? label])),
    ],
  });
}

import { read, utils, write } from "xlsx";
import rates from "./bir-rates.json";
import { certificateImportKind } from "./certificate-options";
import { calculatedTax, cents, decimal, displayName, formFor, issues, uid, type Entry, type Filing, type Profile } from "./domain";
import { calculateCompensationTotals } from "./payroll";
import { sawtReferenceRate } from "./reference-rate";
import { filingWorksheetLabels, readWorksheetHeader } from "./worksheet-columns";

const sheets = { "2307": "Form 2307 records", "2316": "Form 2316 and payroll" } as const;
const creditRequired = [
  "payee_tin", "payee_branch_code", "period_from", "period_to", "payor_tin", "payor_branch_code",
  "payor_name", "atc_code", "income_payment", "tax_withheld",
];
const employeeRequired = [
  "employer_tin", "employer_branch_code", "tax_year", "minimum_wage_earner", "tin", "branch_code",
  "last_name", "first_name",
];
const maxRows = 10_000;

type Kind = keyof typeof sheets;
type Values = Entry["values"];
type ImportError = { rowNumber: number; field: string; message: string };

const employeeFields = () => [...new Map(formFor({ form: "1604C" }).schedules
  .flatMap(schedule => schedule.fields).map(field => [field.key, field])).values()];

function columns(kind: Kind) {
  if (kind === "2307") {
    return { required: creditRequired, labels: new Map(Object.entries({
      payee_tin: "Payee TIN",
      payee_branch_code: "Payee branch code",
      period_from: "Period from",
      period_to: "Period to",
      payor_tin: "Payor TIN",
      payor_branch_code: "Payor branch code",
      payor_name: "Payor name",
      atc_code: "ATC",
      income_payment: "Income payment",
      tax_withheld: "Tax withheld",
      nature_income: "Nature of income payment",
      tax_rate: "Tax rate (%)",
    })) };
  }

  const labels = new Map(Object.entries({
    employer_tin: "Present employer TIN",
    employer_branch_code: "Present employer branch code",
    tax_year: "Tax year",
    minimum_wage_earner: "Minimum wage earner (Y/N)",
    tin: "Employee TIN",
    branch_code: "Employee branch code",
    last_name: "Last name",
    first_name: "First name",
    present_withheld_as_adjusted: "Present employer tax withheld as adjusted",
  }));
  for (const [key, label] of filingWorksheetLabels({ form: "1604C" })) {
    if (key !== "schedule" && !labels.has(key)) labels.set(key, label);
  }
  return { required: employeeRequired, labels };
}

export function exportCertificateWorksheet(filing: Filing): Uint8Array {
  const kind = certificateImportKind(filing);
  if (!kind) throw new Error("Certificate worksheets are unavailable for this filing.");
  const { labels } = columns(kind);
  const sheet = utils.aoa_to_sheet([[...labels.values()]]);
  sheet["!cols"] = [...labels.values()].map(label => ({ wch: Math.max(15, label.length + 3) }));
  for (const [col, key] of [...labels.keys()].entries()) {
    if (!/(^|_)(tin|branch_code)$/.test(key)) continue;
    for (let row = 1; row <= 250; row++)
      sheet[utils.encode_cell({ r: row, c: col })] = { t: "s", v: "", z: "@" };
  }
  sheet["!ref"] = utils.encode_range({ r: 0, c: 0 }, { r: 250, c: labels.size - 1 });
  const guide = utils.aoa_to_sheet([
    ["Source worksheet", sheets[kind]],
    ["Identifiers", "Keep TIN and branch as text to retain leading zeros."],
    ["Dates and amounts", "Use YYYY-MM-DD for dates and paste amounts as values with up to two decimal places."],
    ...(kind === "2307" ? [
      ["Rows", "Add one row for each income tax ATC line from a received Form 2307. Exclude the totals row and business-tax rows."],
      ["Payee", "Use the taxpayer receiving the credit (Form 2307 item 2)."],
      ["Payor", "Use the withholding agent (Form 2307 items 6 and 7)."],
      ["Period", "Use the covered dates from item 1. The whole line must fall within the destination filing period."],
      ["Amounts", "Use the line's income payment total and actual tax withheld from Part III. Provide a verified rate when the ATC reference rate does not match."],
      ["Repeat imports", "Matching saved financial lines are skipped one-for-one. Review existing lines before importing any corrections."],
    ] : [
      ["Rows", "Add one annual record per employee. Use the present employer (Form 2316 item 12) and the employee TIN (item 3)."],
      ["Minimum wage earners", "Enter Y or N from Form 2316 item 11. Enter year and employment dates from items 1 and 2."],
      ["Compensation", "Enter the present and previous employer totals and their component amounts. Use Form 2316 items 19–22 and Part IV-B plus payroll detail for previous employer components."],
      ["Withholding", `Copy item 25A to ${labels.get("present_withheld_as_adjusted")}, item 25B to ${labels.get("prev_tax_wthld")}, and item 27 to ${labels.get("tax_credit_pera")}.`],
      ["Payroll data", `Use payroll for ${labels.get("pres_tax_wthld")} (January–November), ${labels.get("amt_wthld_dec")}, and ${labels.get("over_wthld")}. Enter 0 if payroll confirms none.`],
      ["Required totals", "Enter both employers’ taxable and non-taxable totals, previous withholding, and tax due (item 24). Use 0 for any confirmed zero amounts."],
      ["Repeat imports", "A matching employee is skipped. Conflicting values require review of the existing employee."],
      [],
    ]),
  ]);
  guide["!cols"] = [{ wch: 38 }, { wch: 118 }];
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, sheet, sheets[kind]);
  utils.book_append_sheet(workbook, guide, "Instructions");
  return new Uint8Array(write(workbook, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer);
}

const cleanTin = (value = "") => value.replace(/[\s-]/g, "");
function cleanBranch(value = "") {
  return /^\d{1,4}$/.test(value) || /^0\d{4}$/.test(value) ? value.slice(-4).padStart(4, "0") : value;
}

function sameBranch(value: string, saved: string) {
  return /^\d{1,5}$/.test(value) && value.padStart(5, "0") === saved.padStart(5, "0");
}

function isoDate(value = ""): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function creditRate(row: Values, atc: string, income: string, tax: string) {
  if (row.tax_rate && cents(row.tax_rate) > 0) return decimal(cents(row.tax_rate));
  // Only use a reference rate that applies across the entire certificate period.
  const month = new Date(`${row.period_from.slice(0, 7)}-01`);
  let rate: string | undefined;
  while (month.toISOString().slice(0, 10) <= row.period_to) {
    const next = sawtReferenceRate(atc, { year: month.getUTCFullYear(), month: month.getUTCMonth() + 1 });
    if (!next || (rate && rate !== next)) break;
    rate = next;
    month.setUTCMonth(month.getUTCMonth() + 1);
  }
  if (month.toISOString().slice(0, 10) > row.period_to && rate && calculatedTax(income, rate) === tax) return rate;
  throw new Error("Enter the verified tax rate. The ATC reference rate does not match this certificate.");
}

function creditRow(filing: Filing, profile: Profile, row: Values) {
  if (cleanTin(row.payee_tin) !== profile.tin || !sameBranch(row.payee_branch_code, profile.branch))
    throw new Error("The Form 2307 payee TIN and branch must match the taxpayer on this filing.");
  const end = new Date(Date.UTC(filing.year, filing.month, 0)).toISOString().slice(0, 10);
  const months = filing.sawtReturn?.endsWith("Q") ? 3 : 12;
  const start = new Date(Date.UTC(filing.year, filing.month - months, 1)).toISOString().slice(0, 10);
  if (!isoDate(row.period_from) || !isoDate(row.period_to) || row.period_from < start ||
    row.period_to > end || row.period_from > row.period_to)
    throw new Error("Enter certificate dates within the SAWT filing period.");
  const atc = row.atc_code?.toUpperCase() ?? "";
  const catalogType = rates[atc as keyof typeof rates]?.[0];
  if (!/^W[IC]\d{3}$/.test(atc) || catalogType === "final" || catalogType === "interest")
    throw new Error("Enter a Form 2307 creditable income withholding ATC.");
  if (cents(row.tax_withheld) <= 0) throw new Error("Enter a positive amount of creditable tax withheld.");
  const values: Values = {
    tin: cleanTin(row.payor_tin), branch_code: cleanBranch(row.payor_branch_code),
    registered_name: row.payor_name ?? "", atc_code: atc, income_payment: decimal(cents(row.income_payment)),
    actual_amt_wthld: decimal(cents(row.tax_withheld)),
  };
  if (row.nature_income) values.nature_income = row.nature_income;
  values.tax_rate = creditRate(row, atc, values.income_payment, values.actual_amt_wthld);
  return { id: uid(), filingId: filing.id, schedule: "D1", values };
}

function employeeRow(filing: Filing, profile: Profile, row: Values) {
  if (cleanTin(row.employer_tin) !== profile.tin || !sameBranch(row.employer_branch_code, profile.branch))
    throw new Error("The present employer TIN and branch must match this filing.");
  if (row.tax_year !== String(filing.year)) throw new Error("Enter the same tax year as this annual filing.");
  const minimum = row.minimum_wage_earner?.toUpperCase();
  if (minimum !== "Y" && minimum !== "N") throw new Error("Enter Y or N for minimum wage earner.");
  if (!row.first_name || !row.last_name) throw new Error("Enter the employee's first and last names.");
  const schedule = minimum === "Y" ? "D2" : "D1";
  const fields = formFor(filing).schedules.find(item => item.id === schedule)!.fields;
  const applicable = new Set(fields.map(field => field.key));
  for (const field of employeeFields()) {
    if (!applicable.has(field.key) && row[field.key] && (field.type !== "amount" || cents(row[field.key]) !== 0))
      throw new Error(`${field.label} does not apply to this employee schedule.`);
  }
  const values: Values = {};
  for (const field of fields) {
    const value = row[field.key];
    if (value) values[field.key] = field.type === "amount" ? decimal(cents(value)) : value;
  }
  values.tin = cleanTin(row.tin);
  values.branch_code = cleanBranch(row.branch_code);

  const has = (key: string) => Object.hasOwn(values, key);
  const amount = (key: string) => cents(values[key] ?? "0");
  const label = (key: string) => fields.find(field => field.key === key)?.label ?? key;
  const fitTotal = (key: string, calculated: number) => {
    if (has(key) && amount(key) !== calculated)
      throw new Error(`${label(key)} does not match the supporting amounts.`);
    values[key] = decimal(calculated);
  };
  const compensation = ["pres_total_comp", "pres_total_nontax_comp_income", "prev_total_taxable", "prev_total_nontax_comp_income"];
  const annualWithholding = ["pres_tax_wthld", "prev_tax_wthld", "amt_wthld_dec", "over_wthld", "tax_due"];
  for (const key of [...compensation, ...annualWithholding]) {
    if (!has(key)) throw new Error(`Enter ${label(key)} from the certificate or payroll records. Use 0 for confirmed zero.`);
  }

  const components = { ...values };
  for (const key of compensation) delete components[key];
  const payroll = calculateCompensationTotals(components, schedule, filing.year);
  for (const key of compensation) fitTotal(key, cents(payroll[key] ?? "0"));
  const present = amount("pres_total_comp");
  const previous = amount("prev_total_taxable");
  fitTotal("pres_nontax_gross_comp_income", present + amount("pres_total_nontax_comp_income"));
  fitTotal("prev_nontax_gross_comp_income", previous + amount("prev_total_nontax_comp_income"));
  fitTotal("gross_comp_income", present + previous);
  fitTotal("net_taxable_comp_income", present + previous);

  const adjusted = amount("pres_tax_wthld") + amount("amt_wthld_dec") - amount("over_wthld");
  if (adjusted < 0) throw new Error("The withholding refund exceeds present employer withholding.");
  if (row.present_withheld_as_adjusted) {
    if (cents(row.present_withheld_as_adjusted) !== adjusted)
      throw new Error("Present withholding as adjusted does not match the payroll figures.");
  }
  fitTotal("actual_amt_wthld", adjusted + amount("prev_tax_wthld") + amount("tax_credit_pera"));
  return { id: uid(), filingId: filing.id, schedule, values };
}

function moneyKey(value: string | undefined) {
  if (!value) return "";
  try { return String(cents(value)); } catch { return value; }
}

function paymentKey(values: Values) {
  return JSON.stringify([moneyKey(values.income_payment), moneyKey(values.actual_amt_wthld)]);
}

function certificateIdentity(kind: Kind, values: Values) {
  const recipient = [cleanTin(values.tin), cleanBranch(values.branch_code)];
  if (kind === "2307") recipient.push(values.atc_code ?? "", paymentKey(values));
  return JSON.stringify(recipient);
}

export function previewCertificateWorksheet(filing: Filing, profile: Profile, bytes: Uint8Array, existing: Entry[]) {
  const workbook = read(bytes, {
    type: "array", sheetRows: maxRows + 2, cellDates: true, cellFormula: true, cellHTML: false,
    sheets: Object.values(sheets),
  });
  const matches = (Object.keys(sheets) as Kind[]).filter(kind => workbook.SheetNames.includes(sheets[kind]));
  if (!matches.length) return;
  const kind = certificateImportKind(filing);
  if (!kind || matches.length !== 1 || matches[0] !== kind || profile.id !== filing.profileId)
    throw new Error("This certificate worksheet does not match the selected filing.");
  const sheet = workbook.Sheets[sheets[kind]];
  if (!sheet?.["!ref"]) throw new Error("The certificate worksheet is empty.");
  const range = utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]);
  const { required, labels } = columns(kind);
  if (range.s.r !== 0 || range.s.c !== 0 || range.e.r > maxRows || range.e.c >= labels.size)
    throw new Error("Use the certificate template with up to 10,000 records.");
  const [head, ...rows] = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", blankrows: true });
  const header = readWorksheetHeader(head, labels);
  if (new Set(header).size !== header.length || required.some(key => !header.includes(key)) ||
      header.includes(""))
    throw new Error("Use the certificate template downloaded from this filing and keep its column names.");

  for (const [address, cell] of Object.entries(sheet)) {
    if (!address.startsWith("!") && typeof cell === "object" && cell &&
      ("f" in cell || "F" in cell || cell.t === "e"))
      throw new Error(`Cell ${address} has a formula or error. Paste the resulting values before importing.`);
  }
  const entries: Entry[] = [];
  const errors: ImportError[] = [];
  const candidates = new Map<string, Entry[]>();
  const incompleteLinks = new Set<string>();
  const matchKey = (values: Values) => JSON.stringify([displayName(values).trim().toUpperCase(), paymentKey(values)]);
  for (const item of existing) {
    if (item.filingId !== filing.id) continue;
    const key = certificateIdentity(kind, item.values);
    const saved = candidates.get(key);
    if (saved) saved.push(item);
    else candidates.set(key, [item]);
    if (kind === "2307" && item.sawtSource && (!item.values.tin || !item.values.atc_code))
      incompleteLinks.add(matchKey(item.values));
  }

  const amountFields = kind === "2316" ? new Set(employeeFields()
    .filter(field => field.type === "amount").map(field => field.key)) : new Set<string>();
  const importedEmployees = new Map<string, Entry>();
  let willSkipDuplicate = 0;
  let totalRows = 0;
  for (const [index, cells] of rows.entries()) {
    if (cells.every(cell => cell === "")) continue;
    totalRows++;
    try {
      const row = Object.fromEntries(header.map((key, col) => {
        const value = cells[col] ?? "";
        return [key, value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim()];
      }));
      const entry = kind === "2307" ? creditRow(filing, profile, row) : employeeRow(filing, profile, row);
      const problems = issues(entry, filing);
      if (problems.length) throw new Error(problems.join(" "));
      const key = certificateIdentity(kind, entry.values);
      const saved = candidates.get(key);
      if (kind === "2307" && saved?.length) {
        saved.pop();
        willSkipDuplicate++;
        continue;
      }
      if (kind === "2307" && incompleteLinks.has(matchKey(entry.values)))
        throw new Error("Review the existing linked SAWT row before importing this line. Complete its agent identity and ATC or reconcile it with the certificate.");
      if (kind === "2316") {
        const previous = saved ?? [importedEmployees.get(key)].filter((item): item is Entry => Boolean(item));
        if (previous.length) {
          const same = previous.length === 1 && previous[0].schedule === entry.schedule && Object.entries(entry.values)
            .every(([field, value]) => amountFields.has(field)
              ? moneyKey(previous[0].values[field]) === moneyKey(value) : previous[0].values[field] === value);
          if (!same) throw new Error("Review the existing employee record or conflicting rows for this employee before importing.");
          willSkipDuplicate++;
          continue;
        }
        importedEmployees.set(key, entry);
      }
      entries.push(entry);
    } catch (cause) {
      errors.push({ rowNumber: index + 2, field: `Form ${kind}`, message: cause instanceof Error ? cause.message : String(cause) });
    }
  }
  return { entries, errors, totalRows, willSkipDuplicate };
}

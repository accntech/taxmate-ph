import * as Effect from "effect/Effect";
import { runPromiseWithCause } from "#lib/effect/run-promise-with-cause.ts";
import type { Workbook, Worksheet } from "minkexcel";
import { formatTinValue } from "#lib/components/ui/tin-input/tin.ts";
import lookups from "./bir-lookups.json";
import { cents, formFor, type Entry, type Filing, type Profile, type Schedule } from "./domain";
import { returnNames, type ReturnCode } from "./return-data";

type Source = { filing: Filing; records: Entry[] };
type Column = {
  key: string;
  label: string;
  kind?: "amount" | "rate" | "date" | "integer";
  width?: number;
  group?: string;
  month?: number;
  monthlyColumns?: number[];
  add?: string;
};

const amount = (key: string, label: string): Column => ({ key, label, kind: "amount" });
const text = (key: string, label: string, width = 22): Column => ({ key, label, width });
const sequence = text("sequence", "Seq. no.", 11);
const tin = text("identifier", "Taxpayer identification number", 22);
const individual = text("person", "Individual (Last name, first name, middle name)", 34);
const income = amount("income_payment", "Amount of income payment");
const rate: Column = { key: "tax_rate", label: "Tax rate", kind: "rate", width: 12 };
const withheld = amount("actual_amt_wthld", "Amount of tax withheld");
const fringe = [
  amount("fringe_benefit", "Amount of fringe benefit"),
  amount("monetary_value", "Grossed-up monetary value"),
  withheld,
];
const moneyFormat = "#,##0.00";
const reportFont = { name: "Arial", size: 10 };
const headingFont = { ...reportFont, bold: true };
const monthName = (month: number) => new Date(2000, month - 1).toLocaleString("en-US", { month: "long" });

function paymentColumns(filing: Filing, schedule: Schedule): Column[] {
  const has = (key: string) => schedule.fields.some((field) => field.key === key);
  const isFringe = has("fringe_benefit");
  const annualExempt = filing.form === "1604F" && schedule.id === "D6";
  const columns = [sequence, tin];
  if (has("registered_name")) columns.push(text("registered_name", "Corporation (Registered name)", 36));
  if (has("last_name"))
    columns.push(
      isFringe ? { ...individual, label: "Name of employee (Last name, first name, middle name)" } : individual,
    );
  if (has("address1") && !annualExempt) columns.push(text("address", "Address of payee", 36));
  if (has("status_code")) columns.push(text("status_code", "Status code", 14));
  if (has("date_death")) columns.push({ key: "date_death", label: "Date of death", kind: "date" });
  if (has("date_wtheld")) columns.push({ key: "date_wtheld", label: "Date withheld", kind: "date" });
  if (has("atc_code")) {
    columns.push(text("atc_code", "ATC code", 13));
    if (!annualExempt && filing.form !== "1604E")
      columns.push(text("nature", isFringe ? "Nature of fringe benefit" : "Nature of payment", 46));
  }

  const measures = isFringe ? fringe : has("tax_rate") && !annualExempt ? [income, rate, withheld] : [income];
  if (formFor(filing).period !== "quarter") return [...columns, ...measures];

  const firstMonth = Math.floor((filing.month - 1) / 3) * 3 + 1;
  for (const month of [firstMonth, firstMonth + 1, firstMonth + 2]) {
    for (const measure of measures) columns.push({ ...measure, month, group: monthName(month) });
  }
  for (const measure of measures.filter((column) => column.kind === "amount")) {
    const monthlyColumns = columns.flatMap((column, index) =>
      column.month && column.key === measure.key ? [index + 1] : [],
    );
    columns.push({ ...measure, group: "Total for the quarter", monthlyColumns });
  }
  return columns;
}

function compensationColumns(filing: Filing, schedule: Schedule): Column[] {
  const minimumWage = schedule.id === "D2";
  const employment: Column[] = [
    text("employment_status", "Employment status", 15),
    { key: "employment_from", label: "Employment from", kind: "date" },
    { key: "employment_to", label: "Employment to", kind: "date" },
    text("reason_separation", "Reason for separation", 17),
  ];
  const columns: Column[] = [
    sequence,
    { ...individual, label: "Name of employee (Last name, first name, middle name)" },
  ];
  for (const prefix of ["pres", "prev"] as const) {
    const present = prefix === "pres";
    const group = present ? "Present employer" : "Previous employer";
    const identity = present ? [text("nationality", "Nationality / resident status")] : [tin];
    if (present && minimumWage) identity.push(text("region_num", "Region", 12));
    const fields: Column[] = [
      ...identity,
      ...employment,
      amount(prefix + "_nontax_gross_comp_income", "Gross compensation income"),
    ];
    if (minimumWage) {
      if (present)
        fields.push(
          amount("pres_nontax_basic_smw_day", "Daily statutory minimum wage"),
          { key: "factor_used", label: "Days per year", kind: "integer" },
          amount("pres_nontax_basic_smw_month", "Monthly minimum wage"),
          amount("pres_nontax_basic_smw_year", "Annual minimum wage"),
        );
      fields.push(amount(present ? "nontax_basic_sal" : "prev_nontax_basic_smw", "Actual statutory minimum wage"));
      for (const [suffix, label] of [
        ["holiday_pay", "Holiday pay"],
        ["overtime_pay", "Overtime pay"],
        ["night_diff", "Night shift differential"],
        ["hazard_pay", "Hazard pay"],
      ]) {
        fields.push(amount(prefix + "_nontax_" + suffix, label));
      }
    }
    fields.push(
      amount(prefix + "_nontax_13th_month", "Non-taxable 13th month pay and other benefits"),
      amount(prefix + "_nontax_de_minimis", "De minimis benefits"),
      amount(prefix + "_nontax_sss_gsis_oth_cont", "SSS, GSIS, PHIC, Pag-IBIG contributions and union dues"),
      {
        ...amount(prefix + "_nontax_salaries", "Salaries and other forms of non-taxable compensation"),
        add: minimumWage ? undefined : present ? "nontax_basic_sal" : "prev_nontax_basic_smw",
      },
      amount(prefix + "_total_nontax_comp_income", "Total non-taxable / exempt compensation income"),
    );
    if (!minimumWage)
      fields.push(amount(present ? "tax_basic_sal" : "prev_taxable_basic_salary", "Taxable basic salary"));
    fields.push(
      amount(prefix + "_taxable_13th_month", "Taxable 13th month pay and other benefits"),
      amount(prefix + "_taxable_salaries", "Other taxable salaries and compensation"),
      amount(present ? "pres_total_comp" : "prev_total_taxable", "Total taxable compensation income"),
    );
    columns.push(...fields.map((field) => ({ ...field, group })));
  }
  columns.push(amount("gross_comp_income", "Total taxable compensation income (present and previous employers)"));
  if (filing.year < 2018)
    columns.push(
      text("exmpn_code", "Exemption code"),
      amount("exmpn_amt", "Exemption amount"),
      amount("heath_premium", "Health insurance premiums"),
      amount("net_taxable_comp_income", "Net taxable compensation income"),
    );
  columns.push(
    amount("tax_due", "Tax due (January–December)"),
    { ...amount("prev_tax_wthld", "Previous employer"), group: "Tax withheld (January–November)" },
    { ...amount("pres_tax_wthld", "Present employer"), group: "Tax withheld (January–November)" },
    amount("tax_credit_pera", "5% PERA tax credit"),
    { ...amount("amt_wthld_dec", "Amount withheld in December or last salary"), group: "Year-end adjustment" },
    { ...amount("over_wthld", "Overwithheld tax refunded to employee"), group: "Year-end adjustment" },
    amount("actual_amt_wthld", "Amount of tax withheld as adjusted"),
    text("subs_filing", "Substituted filing (Yes/No)", 16),
  );
  return columns;
}

const titles: Record<string, Record<string, string>> = {
  SAWT: { D1: "Summary Alphalist of Withholding Taxes (SAWT)" },
  "1601EQ": {
    D1: "Quarterly alphabetical list of payees subjected to expanded withholding tax & payees whose income payments are exempt",
    D2: "Quarterly alphabetical list of payees whose income payments are exempt from withholding tax",
  },
  "1604C": {
    D1: "Alphabetical list of employees (declared and certified using BIR Form No. 2316)",
    D2: "Alphabetical list of minimum wage earners",
  },
  "1604E": {
    D3: "Alphalist of payees subject to expanded withholding tax",
    D4: "Alphalist of payees whose income payments are exempt from withholding tax",
  },
  "1604F": {
    D4: "Alphalist of payees subject to final withholding tax",
    D5: "Alphalist of employees other than rank and file who were given fringe benefits during the year",
    D6: "Alphalist of other payees whose income payments are exempt from withholding tax but subject to income tax (declared and certified using BIR Form No. 2304)",
  },
};

// The legacy reports leave some descriptive columns unnumbered and split others into lettered items.
function columnReferences(filing: Filing, schedule: Schedule, columns: Column[]): string[] {
  if (filing.form === "1604C") {
    if (schedule.id !== "D1" || filing.year < 2018) return [];
    return [
      "1",
      "2a–2c",
      "3",
      "4",
      "5a",
      "5b",
      "6",
      ...Array.from("abcdefghij", (suffix) => "7" + suffix),
      "8",
      "9",
      "10a",
      "10b",
      "11",
      ...Array.from("abcdefghij", (suffix) => "12" + suffix),
      "13",
      "14",
      "15a",
      "15b",
      "16",
      "17a",
      "17b",
      "18",
      "19",
    ];
  }
  if (filing.form === "1604F" && schedule.id === "D4") {
    return ["1", "2", "3A", "3B", "4", "5", "6", "7", "8", "9", "10"];
  }
  if (filing.form === "1600VT" || filing.form === "1600PT") return [];
  let ref = 0;
  return columns.map((column) => (column.key === "nature" ? "" : String(++ref)));
}

function writeHeaders(sheet: Worksheet, filing: Filing, profile: Profile, schedule: Schedule, columns: Column[]) {
  const form = formFor(filing);
  const sawt = filing.form === "SAWT";
  const code = sawt ? filing.sawtReturn : filing.form;
  const quarter = form.period === "quarter";
  const number = schedule.id.slice(1);
  const formName = quarter || form.period === "month" ? (returnNames[code as ReturnCode] ?? code) : code;
  let title = titles[filing.form]?.[schedule.id] ?? `${form.title} – ${schedule.title}`;
  if (filing.form === "1600VT" || filing.form === "1600PT")
    title = "Alphabetical list of payees from whom taxes were withheld";
  const period =
    form.period === "year"
      ? `As of December 31, ${filing.year}`
      : quarter
        ? `For the quarter ending ${monthName(Math.ceil(filing.month / 3) * 3)}, ${filing.year}`
        : `For the month of ${monthName(filing.month)}, ${filing.year}`;
  const headers = [
    [1, `${quarter ? "Attachment to " : ""}BIR Form ${formName}${sawt ? "" : " - Schedule " + number}`],
    [2, title],
    [3, period],
    [6, "TIN: " + formatTinValue(profile.tin + profile.branch)],
    [7, `${sawt ? "Payee's" : "Withholding agent's"} name: ${profile.name}`],
  ] as const;
  for (const [row, value] of headers) {
    const cell = sheet.getCell(row, 1);
    cell.value = value.toUpperCase();
    cell.font = headingFont;
  }
  let index = 0;
  while (index < columns.length) {
    const group = columns[index].group;
    const start = index++;
    while (index < columns.length && columns[index].group === group) index++;
    if (!group) continue;
    if (index - start > 1) sheet.mergeCells(10, start + 1, 10, index);
    const cell = sheet.getCell(10, start + 1);
    cell.value = group.toUpperCase();
    cell.font = headingFont;
  }
  sheet.getRow(11).height = 45;
  const references = columnReferences(filing, schedule, columns);
  columns.forEach((column, index) => {
    const col = index + 1;
    sheet.getColumn(col).width = column.width ?? (column.kind === "date" ? 18 : 23);
    const header = sheet.getCell(11, col);
    header.value = column.label.toUpperCase();
    header.font = headingFont;
    header.alignment = { vertical: "bottom", wrapText: true };
    header.border = { bottom: { style: "thin" } };
    if (references[index]) {
      const reference = sheet.getCell(12, col);
      reference.value = `(${references[index]})`;
      reference.font = headingFont;
    }
  });
}

function textValue(values: Entry["values"], key: string) {
  switch (key) {
    case "identifier":
      return formatTinValue(values.tin + (values.branch_code ?? ""));
    case "person":
      return [values.last_name, [values.first_name, values.middle_name].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ");
    case "address":
      return [values.address1, values.address2].filter(Boolean).join(" ");
    case "nature":
      return (
        values.nature_income ||
        (Object.hasOwn(lookups.atcs, values.atc_code)
          ? lookups.atcs[values.atc_code as keyof typeof lookups.atcs]
          : "")
      );
    default:
      return values[key] || "";
  }
}

function scheduleWorkbook(Writer: typeof Workbook, filing: Filing, profile: Profile, sources: Source[], schedule: Schedule) {
  const records = sources.flatMap((source) =>
    source.records
      .filter((record) => record.schedule === schedule.id)
      .map((record, index) => ({ values: record.values, month: source.filing.month, sequence: index + 1 })),
  );
  if (!records.length) return undefined;
  records.sort((a, b) => a.sequence - b.sequence || a.month - b.month);
  const workbook = new Writer();
  const sheet = workbook.addWorksheet(`Schedule ${schedule.id.slice(1)}`, {
    views: [{ state: "frozen", ySplit: 11 }],
  });
  const columns =
    filing.form === "1604C" ? compensationColumns(filing, schedule) : paymentColumns(filing, schedule);
  writeHeaders(sheet, filing, profile, schedule, columns);
  const totals = columns.map(() => 0n);
  const firstRow = 13;
  records.forEach(({ values, month, sequence }, rowIndex) => {
    const row = sheet.getRow(firstRow + rowIndex);
    row.font = reportFont;
    row.alignment = { vertical: "middle" };
    columns.forEach((column, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      if (column.kind === "amount" || column.kind === "rate") {
        const value =
          column.month && column.month !== month
            ? 0
            : cents(values[column.key] || "0") + (column.add ? cents(values[column.add] || "0") : 0);
        if (column.monthlyColumns) {
          const references = column.monthlyColumns.map((monthColumn) => row.getCell(monthColumn).address);
          cell.value = { formula: `SUM(${references.join(",")})`, result: value / 100 };
        } else {
          cell.value = value / 100;
        }
        cell.numFmt = moneyFormat;
        totals[columnIndex] += BigInt(value);
      } else if (column.kind === "date" && values[column.key]) {
        cell.value = new Date(values[column.key] + "T00:00:00Z");
        cell.numFmt = filing.form === "1604C" ? "dd/mm/yyyy" : "mm/dd/yyyy";
      } else if (column.kind === "integer") {
        cell.value = Number(values[column.key] || "0");
      } else {
        cell.value = column.key === "sequence" ? sequence : textValue(values, column.key);
        if (column.key === "sequence") cell.alignment = { horizontal: "center", vertical: "middle" };
        if (typeof cell.value === "string" && column.width && cell.value.length > column.width) {
          cell.alignment = { wrapText: true, vertical: "middle" };
          const lines = Math.ceil(cell.value.length / (column.width * 0.85));
          row.height = Math.min(409, Math.max(row.height ?? 15, lines * 13));
        }
      }
    });
  });
  const totalRow = firstRow + records.length + 1;
  sheet.getCell(totalRow, 1).value = "Grand Total :";
  sheet.getCell(totalRow, 1).font = headingFont;
  columns.forEach((column, index) => {
    if (column.kind !== "amount") return;
    const letter = sheet.getColumn(index + 1).letter;
    const total = Number(totals[index]);
    if (
      !Number.isSafeInteger(total) ||
      BigInt(Math.round(Number((total / 100).toPrecision(15)) * 100)) !== totals[index]
    ) {
      throw new Error(
        `Schedule ${schedule.id.slice(1)} total for ${column.label} exceeds Excel's numeric precision.`,
      );
    }
    const cell = sheet.getCell(totalRow, index + 1);
    cell.value = { formula: `SUM(${letter}${firstRow}:${letter}${totalRow - 2})`, result: total / 100 };
    cell.font = headingFont;
    cell.numFmt = moneyFormat;
    cell.border = { top: { style: "thin" }, bottom: { style: "double" } };
  });
  sheet.getCell(totalRow + 2, 1).value = "END OF REPORT";
  return workbook;
}

export function buildFilingWorkbooks(filing: Filing, profile: Profile, sources: Source[], periodLabel: string) {
  return runPromiseWithCause(Effect.gen(function* () {
    const { Workbook, writeWorkbook } = yield* Effect.tryPromise(() => import("minkexcel"));
    const files: { name: string; bytes: Uint8Array }[] = [];
    const tag = filing.form === "SAWT" ? `SAWT-${filing.sawtReturn}` : filing.form;
    for (const schedule of formFor(filing).schedules) {
      const workbook = yield* Effect.try(() => scheduleWorkbook(Workbook, filing, profile, sources, schedule));
      if (workbook) {
        const bytes = yield* Effect.tryPromise(() => writeWorkbook(workbook));
        files.push({ name: `${tag}-${periodLabel}-schedule-${schedule.id.slice(1)}.xlsx`, bytes });
      }
    }
    return files;
  }));
}

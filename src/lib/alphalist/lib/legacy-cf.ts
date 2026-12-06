import { cents, decimal, displayName, parseCsv, type Entry, type Filing, type Profile } from "./domain";
import { detailAliases, readLegacyDbf } from "./legacy-dbf";
import {
  legacyCfControls, legacyCfLayouts, legacyCfSchedules, legacyCfTextColumn, type LegacyCfSchedule,
} from "./legacy-cf-layouts";

export { legacyCfSchedules, type LegacyCfSchedule };
export type LegacyCfRecord = { schedule: LegacyCfSchedule; values: Record<string, string> };
export type LegacyCfOptions = {
  year: number;
  amended?: boolean;
  sheets?: number;
  header?: "published" | "data-entry";
};

const dates = new Set(["employment_from", "employment_to"]);
const names = new Set(["registered_name", "last_name", "first_name", "middle_name"]);
const widths: Record<string, number> = {
  registered_name: 50, last_name: 30, first_name: 30, middle_name: 30,
  exmpn_code: 2, region_num: 4, status_code: 1, subs_filing: 1, atc_code: 5,
};

function isSchedule(value: string): value is LegacyCfSchedule {
  return legacyCfSchedules.some((schedule) => schedule === value);
}

function validateYear(year: number) {
  if (!Number.isInteger(year) || year < 1900 || year > 2100)
    throw new Error("Enter a four-digit historical return year.");
}

function formatDate(value: string, key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value)
    throw new Error(`${key} must be a valid date in YYYY-MM-DD format.`);
  return `${value.slice(5, 7)}/${value.slice(8, 10)}/${value.slice(0, 4)}`;
}

function fixedDecimal(value: bigint) {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}

function formatValue(name: string, value: string) {
  if (!legacyCfTextColumn(name)) {
    if (name === "factor_used") {
      if (value && !/^\d{1,3}(\.0{1,2})?$/.test(value))
        throw new Error("Factor used must be a whole number of up to three digits.");
      return String(Number(value || 0));
    }
    let amount: number;
    try {
      amount = cents(value || "0");
    } catch {
      throw new Error(`${name} must be a non-negative amount with up to two decimal places.`);
    }
    if (amount >= 10 ** 13)
      throw new Error(`${name} exceeds the 11-digit DAT amount limit.`);
    if (name === "tax_rate" && amount > 10000)
      throw new Error("Tax rate must be between 0 and 100 percent.");
    return decimal(amount);
  }
  if (dates.has(name)) return value ? formatDate(value, name) : "";
  if (name === "tin") {
    if (!/^\d{9}$/.test(value)) throw new Error("Payee TIN must contain nine digits.");
    return value;
  }
  if (name === "branch_code") {
    if (!/^\d{4}$/.test(value)) throw new Error("Payee branch code must contain four digits.");
    return value;
  }
  if (value.length > widths[name])
    throw new Error(`${name} exceeds ${widths[name]} characters.`);
  if (/["',]|[^\x20-\x7E]/.test(value))
    throw new Error(`${name} must use plain ASCII without quotes, commas or apostrophes.`);
  if (name === "atc_code" && !/^[A-Z]{2}\d{3}$/.test(value))
    throw new Error("ATC must have two letters and three digits.");
  if (name === "status_code" && !/^[A-H]$/.test(value))
    throw new Error("Final-tax payees require a historical status code from A to H.");
  if (name === "subs_filing" && !/^[YN]$/.test(value))
    throw new Error("Enter Y or N for substituted filing.");
  return value && names.has(name) ? `"${value}"` : value;
}

function detailFor(record: LegacyCfRecord) {
  const { schedule, values } = record;
  if (!isSchedule(schedule)) throw new Error("Choose a valid historical 1604-CF schedule.");
  const fields = legacyCfLayouts[schedule];
  if (!(fields.includes("registered_name") ? displayName(values)
      : displayName({ ...values, registered_name: "" })).trim())
    throw new Error("Enter the payee's name.");
  if (fields.includes("employment_from") &&
      (!values.employment_from || !values.employment_to || values.employment_from > values.employment_to))
    throw new Error("Enter a valid employment start and end date.");
  if (schedule === "D7.5" && !values.region_num?.trim())
    throw new Error("Schedule 7.5 requires the region number.");
  return Object.fromEntries(fields.map((name) =>
    [name, formatValue(name, values[name]?.trim().toUpperCase() ?? "")],
  ));
}

export function legacyCfCsvTemplate(schedule: LegacyCfSchedule) {
  return ["schedule", ...legacyCfLayouts[schedule]].join(",") + "\r\n";
}

export function readLegacyCfCsv(schedule: LegacyCfSchedule, text: string): LegacyCfRecord[] {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const keys: readonly string[] = legacyCfLayouts[schedule];
  if (!header || header[0] !== "schedule" || header.length !== keys.length + 1
      || new Set(header).size !== header.length || header.slice(1).some((key) => !keys.includes(key)))
    throw new Error(`Use the 1604-CF CSV template for schedule ${schedule.slice(1)}.`);
  if (!rows.length) throw new Error("The historical CSV contains no records.");
  return rows.map((cells, index) => {
    const row = index + 2;
    if (cells.length !== header.length)
      throw new Error(`CSV row ${row} has the wrong number of columns.`);
    if (cells[0].trim().toUpperCase() !== schedule)
      throw new Error(`CSV row ${row} does not belong to schedule ${schedule.slice(1)}.`);
    const values = Object.fromEntries(header.slice(1).map((key, i) => [key, cells[i + 1].trim()]));
    const record = { schedule, values };
    try {
      detailFor(record);
    } catch (error) {
      throw new Error(`CSV row ${row}: ${(error as Error).message}`);
    }
    return record;
  });
}

export function readLegacyCfDbf(profile: Profile, year: number, bytes: Uint8Array): LegacyCfRecord[] {
  validateYear(year);
  const rows = readLegacyDbf(bytes, ["form_type", "employer_t", "employer_b", "retrn_peri", "schedule_n", "tin", "branch_cod"]);
  const legacyAliases = {
    ...detailAliases,
    total_nontax_comp_income: "total_nont",
    total_taxable_comp_income: "total_taxa",
  };
  const alias = (name: string) => legacyAliases[name as keyof typeof legacyAliases] ?? name;
  const records: LegacyCfRecord[] = [];
  for (const { line, row } of rows()) {
    if (row.form_type.toUpperCase() !== "1604CF" || row.employer_t !== profile.tin
        || row.employer_b.padStart(4, "0") !== profile.branch || row.retrn_peri !== `${year}-12-31`)
      continue;
    const schedule = row.schedule_n.toUpperCase().replace(/^D([56])\.0$/, "D$1");
    if (!isSchedule(schedule)) throw new Error(`DBF row ${line}: unknown 1604-CF schedule.`);
    const fields = legacyCfLayouts[schedule];
    const missing = fields.find((name) => !Object.hasOwn(row, alias(name)));
    if (missing) throw new Error(`DBF row ${line}: this table has no historical ${missing} column.`);
    const values = Object.fromEntries(fields.map((name) => [name, row[alias(name)]]));
    values.branch_code = values.branch_code ? values.branch_code.padStart(4, "0") : "0000";
    try {
      if (schedule.startsWith("D7.")) {
        for (const [salary, basic] of [
          ["pres_nontax_salaries", "nontax_bas"], ["pres_taxable_salaries", "tax_basic_"],
        ]) values[salary] = decimal(cents(values[salary] || "0") + cents(row[basic] || "0"));
      }
      const record = { schedule, values };
      detailFor(record);
      records.push(record);
    } catch (error) {
      throw new Error(`DBF row ${line}: ${(error as Error).message}`);
    }
  }
  if (!records.length)
    throw new Error("No 1604-CF DBF records match this withholding agent, branch and year.");
  return records;
}

export function legacyCfFromSaved(
  filing: Filing, entries: Entry[], classifications: Record<string, LegacyCfSchedule> = {},
): LegacyCfRecord[] {
  if (filing.form !== "1604C" && filing.form !== "1604F")
    throw new Error("Choose a saved 1604-C or 1604-F filing.");
  const records: LegacyCfRecord[] = [];
  for (const entry of entries) {
    let schedule: LegacyCfSchedule;
    const values = { ...entry.values };
    const amount = (name: string) => cents(values[name] || "0");
    const who = displayName(values) || values.tin || "unnamed recipient";
    if (entry.filingId !== filing.id)
      throw new Error(`${who}: record belongs to a different filing.`);
    if (filing.form === "1604F") {
      if (entry.schedule !== "D4" && entry.schedule !== "D5")
        throw new Error(`${who}: exempt 1604-F payees have no combined 1604-CF schedule.`);
      schedule = entry.schedule === "D4" ? "D5" : "D6";
    } else {
      if (entry.schedule !== "D1" && entry.schedule !== "D2")
        throw new Error(`${who}: unknown 1604-C schedule.`);
      const selected = classifications[entry.id] || values.legacy_cf_schedule;
      if (entry.schedule === "D2") schedule = "D7.5";
      else if (selected === "D7.1" || selected === "D7.2" || selected === "D7.3" || selected === "D7.4")
        schedule = selected;
      else throw new Error(`${who}: select the historical employee schedule using a 1604-CF CSV.`);
      if (amount("tax_credit_pera"))
        throw new Error(`${who}: the historical 1604-CF layout has no PERA tax credit field.`);
      const previousGross = amount("prev_nontax_gross_comp_income");
      const previousTaxable = amount("prev_total_taxable");
      const presentGross = amount("pres_nontax_gross_comp_income");
      if (schedule !== "D7.4" && schedule !== "D7.5" &&
          (previousGross || previousTaxable || amount("prev_tax_wthld")))
        throw new Error(`${who}: this historical schedule cannot carry previous-employer compensation.`);
      if (schedule === "D7.2" && ["tax_due", "pres_tax_wthld", "amt_wthld_dec", "over_wthld",
          "actual_amt_wthld", "pres_taxable_13th_month"].some((key) => amount(key)))
        throw new Error(`${who}: Schedule 7.2 cannot carry this record's withholding or taxable 13th-month amount.`);
      values.total_nontax_comp_income = values.pres_total_nontax_comp_income;
      values.total_taxable_comp_income = decimal(previousTaxable + amount("pres_total_comp"));
      if (schedule !== "D7.5") {
        values.gross_comp_income = decimal(previousGross + presentGross);
        values.pres_taxable_basic_salary = values.tax_basic_sal || "";
      } else {
        values.pres_taxable_salaries = decimal(amount("pres_taxable_salaries") + amount("tax_basic_sal"));
      }
      values.pres_nontax_salaries = decimal(amount("pres_nontax_salaries") + amount("nontax_basic_sal"));
    }
    const record = { schedule, values };
    try {
      detailFor(record);
    } catch (error) {
      throw new Error(`${who}: ${(error as Error).message}`);
    }
    records.push(record);
  }
  return records;
}

export function exportLegacyCfDat(profile: Profile, options: LegacyCfOptions, records: LegacyCfRecord[]) {
  const { year, amended = false, sheets = 0, header = "published" } = options;
  validateYear(year);
  if (!/^\d{9}$/.test(profile.tin) || !/^\d{4}$/.test(profile.branch))
    throw new Error("Select a withholding agent with a nine-digit TIN and four-digit branch code.");
  if (!records.length) throw new Error("Add at least one historical 1604-CF record before export.");
  const key = ["1604CF", profile.tin, profile.branch, `12/31/${year}`];
  const first = [`H${key[0]}`, ...key.slice(1)];
  if (header === "data-entry") {
    if (!Number.isInteger(sheets) || sheets < 0 || sheets > 999 || !/^\d{3}$/.test(profile.rdo))
      throw new Error("Enter a valid historical sheet count and withholding-agent RDO code.");
    first.push(amended ? "Y" : "N", String(sheets), profile.rdo);
  }
  const lines = [first.join(",")];
  const groups = new Map(legacyCfSchedules.map((schedule) => [schedule, [] as Record<string, string>[]]));
  records.forEach((record, i) => {
    try {
      const detail = detailFor(record);
      groups.get(record.schedule)!.push(detail);
    } catch (error) {
      throw new Error(`Historical record ${i + 1}: ${(error as Error).message}`);
    }
  });
  for (const [schedule, group] of groups) {
    if (!group.length) continue;
    if (group.length > 999999)
      throw new Error(`Schedule ${schedule.slice(1)} exceeds the six-digit sequence limit.`);
    const layout = legacyCfLayouts[schedule];
    group.forEach((detail, i) =>
      lines.push([schedule, ...key, i + 1, ...layout.map((name) => detail[name])].join(",")),
    );
    const sums = legacyCfControls(schedule).map((name) =>
      group.reduce((sum, detail) => sum + BigInt(cents(detail[name])), 0n),
    );
    lines.push([`C${schedule.slice(1)}`, ...key, ...sums.map(fixedDecimal)].join(","));
  }
  const filename = `${profile.tin}${profile.branch}1231${year}1604CF.DAT`;
  return { filename, text: lines.join("\r\n") + "\r\n" };
}

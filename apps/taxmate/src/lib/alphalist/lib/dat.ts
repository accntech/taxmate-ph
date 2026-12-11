import {
  cents,
  decimal,
  formFor,
  issues,
  parseCsv,
  period,
  uid,
  type Entry,
  type Filing,
  type Profile,
} from "./domain";
import { datLayouts, type DatLayout, type DatSchedule } from "./dat-layouts";
import { isFourCharacterRdoCode } from "#lib/profiles/rdo-codes.ts";

function formatFor(filing: Filing) {
  const layout = datLayouts[filing.form];
  if (!layout) throw new Error("This form has no DAT layout.");
  const code = filing.form === "SAWT" ? filing.sawtReturn : filing.form;
  if (!code)
    throw new Error(
      "Select the SAWT return form before importing or exporting DAT.",
    );
  const returnPeriod =
    layout.header === "annual" ? `12/31/${filing.year}` : period(filing);
  return { layout, code, returnPeriod };
}

export function datFilename(filing: Filing, profile: Profile) {
  const { code, returnPeriod } = formatFor(filing);
  return `${profile.tin}${profile.branch}${returnPeriod.replaceAll("/", "")}${code}.dat`;
}

function datText(value: string, maxLength: number, quote: boolean) {
  const trimmed = value.trim();
  if (trimmed.length > maxLength)
    throw new Error(`DAT field exceeds ${maxLength} characters.`);
  if (/["',]|[^\x20-\x7E]/.test(trimmed))
    throw new Error(
      "DAT text must use plain ASCII without quotes, commas or apostrophes. Use CSV to preserve those characters.",
    );
  return quote && trimmed
    ? `"${trimmed.toUpperCase()}"`
    : trimmed.toUpperCase();
}

function headerRow(
  layout: DatLayout,
  code: string,
  p: Profile,
  returnPeriod: string,
) {
  if (!/^\d{4}$/.test(p.branch)) throw new Error('This taxpayer branch cannot be represented in the legacy four-digit Alphalist DAT format.');
  if (layout.header === "annual")
    return [`H${code}`, p.tin, p.branch, returnPeriod];
  if (isFourCharacterRdoCode(p.rdo))
    throw new Error(`RDO ${p.rdo} cannot fit the three-character RDO field in this Alphalist DAT format.`);
  const registered = p.classification === "N" ? p.name : "";
  const individual =
    p.classification === "I"
      ? [p.lastName, p.firstName, p.middleName]
      : ["", "", ""];
  const names =
    layout.header === "HSAWT"
      ? [
          datText(registered, 50, true),
          ...individual.map((name) => datText(name, 30, true)),
        ].map((s) => s || '""')
      : [datText(registered || individual.join("  ").trim(), 50, true)];
  return [
    layout.header,
    `H${code}`,
    p.tin,
    p.branch,
    ...names,
    returnPeriod,
    p.rdo,
  ];
}

function controlPrefix(
  spec: DatSchedule,
  code: string,
  p: Profile,
  returnPeriod: string,
) {
  const type = /^(CMAP|CQAP|CSAWT)$/.test(spec.control) ? `C${code}` : code;
  return [spec.control, type, p.tin, p.branch, returnPeriod];
}

function controlAmounts(spec: DatSchedule, entries: Entry[]) {
  return spec.totals.map((key) =>
    entries.reduce(
      (total, entry) => total + BigInt(cents(entry.values[key] || "0")),
      0n,
    ),
  );
}

function controlDecimal(amount: bigint) {
  return `${amount / 100n}.${String(amount % 100n).padStart(2, "0")}`;
}

function readControlAmount(value: string) {
  if (!/^\d{1,17}(\.\d{1,2})?$/.test(value))
    throw new Error("Invalid DAT control amount.");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function columns(
  schedule: string,
  code: string,
  p: Profile,
  returnPeriod: string,
  sequence: number,
) {
  return {
    $schedule: schedule,
    $form: code,
    $detailForm: `D${code}`,
    $agentTin: p.tin,
    $agentBranch: p.branch,
    $period: returnPeriod,
    $sequence: String(sequence),
  } as Record<string, string>;
}

function writeValue(key: string, entry: Entry, filing: Filing) {
  const field = formFor(filing)
    .schedules.find((s) => s.id === entry.schedule)
    ?.fields.find((f) => f.key === key);
  if (!field)
    throw new Error(
      `Missing DAT field ${key} for ${filing.form} ${entry.schedule}.`,
    );
  const value = entry.values[key]?.trim() || "";
  if (key === "factor_used") {
    if (value && !/^\d{1,3}(\.0{1,2})?$/.test(value))
      throw new Error(
        "Factor used must be a whole number for the 1604C DAT layout.",
      );
    return value ? String(Number(value)) : "0";
  }
  if (field.type === "amount") {
    const amount = cents(value || "0");
    if (amount >= 10 ** 13)
      throw new Error(`${field.label} exceeds the 11-digit DAT amount limit.`);
    return decimal(amount);
  }
  if (field.type === "date")
    return value
      ? `${value.slice(5, 7)}/${value.slice(8, 10)}/${value.slice(0, 4)}`
      : "";
  if (key === "registered_name") return datText(value, 50, true);
  if (["last_name", "first_name", "middle_name"].includes(key))
    return datText(value, 30, true);
  if (key === "nature_income") return datText(value, 50, true);
  return datText(value, field.maxLength, false);
}

function compensationIssues(entry: Entry, year: number) {
  const amount = (key: string) => cents(entry.values[key] || "0");
  // Compare subtotals in whole pesos.
  const matches = (total: string, components: string[]) =>
    Math.trunc(amount(total) / 100) ===
    Math.trunc(components.reduce((sum, key) => sum + amount(key), 0) / 100);
  const errors: string[] = [];
  if (entry.schedule === "D1") {
    if (
      !matches("pres_nontax_gross_comp_income", [
        "pres_total_nontax_comp_income",
        "pres_total_comp",
      ])
    )
      errors.push(
        "Present employer gross compensation must equal its non-taxable and taxable totals combined.",
      );
  } else {
    if (
      !matches("pres_total_nontax_comp_income", [
        "pres_nontax_holiday_pay",
        "pres_nontax_overtime_pay",
        "pres_nontax_night_diff",
        "pres_nontax_hazard_pay",
        "pres_nontax_13th_month",
        "pres_nontax_de_minimis",
        "pres_nontax_sss_gsis_oth_cont",
        "pres_nontax_salaries",
        "nontax_basic_sal",
      ])
    )
      errors.push(
        "Present employer non-taxable compensation must equal net statutory minimum wage plus the other non-taxable amounts.",
      );
    if (
      !matches("gross_comp_income", ["prev_total_taxable", "pres_total_comp"])
    )
      errors.push(
        "Combined taxable compensation must equal the previous and present employers’ taxable totals.",
      );
    if (year < 2018) {
      if (amount("net_taxable_comp_income") > amount("gross_comp_income"))
        errors.push("Net taxable compensation cannot exceed combined taxable compensation.");
    } else if (!matches("net_taxable_comp_income", ["gross_comp_income"])) {
      errors.push("Net taxable compensation must equal combined taxable compensation.");
    }
  }
  return errors;
}

export function exportDat(
  filing: Filing,
  profile: Profile,
  entries: Entry[],
): string {
  const { layout, code, returnPeriod } = formatFor(filing);
  if (!entries.length) throw new Error("Add at least one record.");
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.filingId !== filing.id)
      throw new Error("A record belongs to a different filing.");
    const problems = issues(entry, filing);
    if (!problems.length && filing.form === "1604C")
      problems.push(...compensationIssues(entry, filing.year));
    if (problems.length)
      throw new Error(
        `Fix ${entry.schedule} record checks before exporting. ${problems.join(" ")}`,
      );
    const group = groups.get(entry.schedule) ?? [];
    group.push(entry);
    groups.set(entry.schedule, group);
  }
  const rows = [headerRow(layout, code, profile, returnPeriod)];
  for (const [schedule, spec] of Object.entries(layout.schedules)) {
    const group = groups.get(schedule);
    if (!group?.length) continue;
    for (const [index, entry] of group.entries()) {
      const fixed = columns(schedule, code, profile, returnPeriod, index + 1);
      rows.push(
        spec.detail.map(
          (key) =>
            fixed[key] ??
            (/^[A-Z]+$/.test(key) ? key : writeValue(key, entry, filing)),
        ),
      );
    }
    rows.push([
      ...controlPrefix(spec, code, profile, returnPeriod),
      ...controlAmounts(spec, group).map(controlDecimal),
    ]);
  }
  return rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

function matchesColumn(actual: string, expected: string, branch: boolean) {
  return branch && /^\d{3,4}$/.test(actual)
    ? actual.padStart(4, "0") === expected
    : actual === expected;
}

function validHeader(
  row: string[],
  layout: DatLayout,
  code: string,
  p: Profile,
  returnPeriod: string,
) {
  if (layout.header === "annual")
    return (
      row.length === 4 &&
      row[0] === `H${code}` &&
      row[1] === p.tin &&
      matchesColumn(row[2], p.branch, true) &&
      row[3] === returnPeriod
    );
  const periodColumn = layout.header === "HSAWT" ? 8 : 5;
  return (
    row.length === periodColumn + 2 &&
    row[0] === layout.header &&
    row[1] === `H${code}` &&
    row[2] === p.tin &&
    matchesColumn(row[3], p.branch, true) &&
    row[periodColumn] === returnPeriod &&
    row[periodColumn + 1] === p.rdo
  );
}

function readValue(key: string, value: string) {
  if (key === "branch_code" && /^\d{3,4}$/.test(value))
    return value.padStart(4, "0");
  if (
    ["employment_from", "employment_to", "date_death", "date_wtheld"].includes(
      key,
    ) &&
    value
  ) {
    const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!date) throw new Error(`Invalid date in ${key}.`);
    return `${date[3]}-${date[1]}-${date[2]}`;
  }
  return value;
}

export function importDat(
  filing: Filing,
  profile: Profile,
  text: string,
): Entry[] {
  const { layout, code, returnPeriod } = formatFor(filing);
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, "")).map((row) =>
    row.map((value) => value.trim()),
  );
  if (!header || !validHeader(header, layout, code, profile, returnPeriod))
    throw new Error(
      "The DAT header does not match this form, taxpayer, branch or return period.",
    );
  const specs = Object.entries(layout.schedules);
  const groups = new Map<string, Entry[]>();
  const controls = new Map<string, string[]>();
  const entries: Entry[] = [];
  const sequences = new Map<string, Set<number>>();
  let legacyMinimumWage: boolean | undefined;
  for (const [index, row] of rows.entries()) {
    const type = row[0];
    const control = specs.find(([, spec]) => spec.control === type);
    if (control) {
      if (controls.has(control[0]))
        throw new Error(`Row ${index + 2}: duplicate ${type} control record.`);
      controls.set(control[0], row);
      continue;
    }
    const match = specs.find(
      ([schedule, spec]) =>
        type === (spec.detail[0] === "$schedule" ? schedule : spec.detail[0]),
    );
    if (!match)
      throw new Error(
        `Row ${index + 2}: unexpected DAT record type or column count.`,
      );
    const [schedule, spec] = match;
    let detail = spec.detail;
    if (filing.form === "1604C" && schedule === "D2") {
      // Earlier app exports omitted the final net minimum wage column.
      legacyMinimumWage ??= row.length === detail.length - 1;
      if (legacyMinimumWage) detail = detail.slice(0, -1);
    }
    if (row.length !== detail.length)
      throw new Error(
        `Row ${index + 2}: unexpected DAT record type or column count.`,
      );
    const group = groups.get(schedule) ?? [];
    const sequence = row[detail.indexOf("$sequence")];
    const used = sequences.get(schedule) ?? new Set<number>();
    const sequenceNumber = Number(sequence);
    if (
      !/^\d{1,8}$/.test(sequence) ||
      !sequenceNumber ||
      used.has(sequenceNumber) ||
      (filing.form === "1601EQ" && sequenceNumber !== group.length + 1)
    )
      throw new Error(
        `Row ${index + 2}: invalid or duplicate ${schedule} sequence number.`,
      );
    used.add(sequenceNumber);
    sequences.set(schedule, used);
    const fixed = columns(
      schedule,
      code,
      profile,
      returnPeriod,
      sequenceNumber,
    );
    const values: Record<string, string> = {};
    for (const [i, key] of detail.entries()) {
      if (key === "$sequence") continue;
      const expected = fixed[key] ?? (/^[A-Z]+$/.test(key) ? key : undefined);
      if (expected === undefined) values[key] = readValue(key, row[i]);
      else if (!matchesColumn(row[i], expected, key === "$agentBranch"))
        throw new Error(
          `Row ${index + 2}: detail record does not match this filing.`,
        );
    }
    const entry = { id: uid(), filingId: filing.id, schedule, values };
    const problems = issues(entry, filing);
    if (problems.length)
      throw new Error(`Row ${index + 2}: ${problems.join(" ")}`);
    group.push(entry);
    groups.set(schedule, group);
    entries.push(entry);
  }
  if (!entries.length) throw new Error("DAT contains no detail records.");
  for (const [schedule, spec] of specs) {
    const group = groups.get(schedule);
    const control = controls.get(schedule);
    if (!group?.length && !control) continue;
    const prefix = controlPrefix(spec, code, profile, returnPeriod);
    const controlSpec =
      legacyMinimumWage && schedule === "D2"
        ? { ...spec, totals: spec.totals.slice(0, -1) }
        : spec;
    if (
      !group?.length ||
      !control ||
      control.length !== prefix.length + controlSpec.totals.length ||
      !prefix.every((value, index) =>
        matchesColumn(control[index], value, index === 3),
      ) ||
      !controlAmounts(controlSpec, group).every(
        (amount, index) =>
          readControlAmount(control[prefix.length + index]) === amount,
      )
    )
      throw new Error(
        `${spec.control} does not match the filing or its detail totals.`,
      );
  }
  return entries;
}

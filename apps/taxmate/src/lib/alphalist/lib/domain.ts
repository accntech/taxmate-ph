import * as Option from "effect/Option";
import { z } from "zod";
import { isFourCharacterRdoCode } from "#lib/profiles/rdo-codes.ts";
import catalog from "./catalog.json";
export type Field = {
  key: string;
  label: string;
  type: string;
  maxLength: number;
};
export type Schedule = {
  id: string;
  title: string;
  source: string;
  fields: Field[];
};
export type Form = {
  id: string;
  group: string;
  title: string;
  period: string;
  schedules: Schedule[];
};
export const forms: Form[] = catalog;
export const sawtReturns = [
  "1700",
  "1701",
  "1701Q",
  "1702",
  "1702Q",
  "2550M",
  "2550Q",
  "2551M",
  "2551Q",
  "2553",
] as const;
const id = z.string().min(1).max(100);
const text = z.string().max(500);
export const profileSchema = z
  .object({
    id,
    name: text,
    tin: z.string().regex(/^\d{9}$/),
    branch: z.string().regex(/^\d{4,5}$/),
    rdo: z.string().refine((code) => /^\d{2}[\dA-Z]$/.test(code) || isFourCharacterRdoCode(code), "Enter a valid RDO code"),
    classification: z.enum(["N", "I"]),
    address: text,
    signatory: text,
    phone: text,
    firstName: text,
    lastName: text,
    middleName: text,
  })
  .strict()
  .refine((p) => p.name.trim().length > 0, "Name is required");
const filingSchema = z
  .object({
    id,
    profileId: id,
    form: z.string(),
    year: z.number().int().min(1900).max(2100),
    month: z.number().int().min(1).max(12),
    amended: z.boolean(),
    archived: z.boolean().optional(),
    sawtReturn: z.enum(sawtReturns).optional(),
    linkedSawtSourceId: text.optional(),
  })
  .strict();
const valuesSchema = z.record(z.string().max(100), z.string().max(500));
const entrySchema = z
  .object({
    id, filingId: id, schedule: z.string(), values: valuesSchema,
    returnCreditField: text.optional(),
    sawtSource: z.object({ formCode: z.string().max(30), sourceId: text.optional(), key: text, values: valuesSchema, adopted: z.literal(true).optional() }).strict().optional(),
    annualPayeeSource: z.object({
      key: text,
      amounts: valuesSchema,
      months: z.array(z.number().int().min(1).max(12)).max(12),
    }).strict().optional(),
  })
  .strict();
export const workspaceSchema = z
  .object({
    version: z.literal(1),
    profiles: z.array(profileSchema),
    filings: z.array(filingSchema),
    entries: z.array(entrySchema),
    recipients: z.array(z.object({ id, values: valuesSchema }).strict()),
    syncedReturnIds: z.array(z.string()).optional(),
  })
  .strict();
export type Profile = z.infer<typeof profileSchema>;
export type Filing = z.infer<typeof filingSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export const emptyWorkspace = (): Workspace => ({
  version: 1,
  profiles: [],
  filings: [],
  entries: [],
  recipients: [],
});
export const uid = () => crypto.randomUUID();
export const formFor = (f: Pick<Filing, 'form'>) => forms.find((x) => x.id === f.form)!;
export const filingKey = ({ profileId, form, year, month, amended, sawtReturn }: Omit<Filing, 'id'>) =>
  JSON.stringify([profileId, form, year, month, amended, sawtReturn]);
export const period = (f: Filing) =>
  `${String(f.month).padStart(2, "0")}/${f.year}`;
export const filingLabel = (f: Filing) =>
  (f.sawtReturn ? `${f.sawtReturn} · ` : "") +
  (formFor(f).period === "year"
    ? String(f.year)
    : formFor(f).period === "quarter"
      ? `Q${Math.ceil(f.month / 3)} · ${new Date(f.year, f.month - 1, 1).toLocaleString("en", { month: "short" })} ${f.year}`
      : `${new Date(f.year, f.month - 1, 1).toLocaleString("en", { month: "short" })} ${f.year}`);
export const displayName = (v: Record<string, string>) =>
  v.registered_name ||
  [v.last_name, v.first_name, v.middle_name].filter(Boolean).join(", ");
export function cents(value: string): number {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value || ""))
    throw new Error(
      "Use a non-negative amount with at most two decimal places.",
    );
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export const optionalCents = Option.liftThrowable(cents);
export const decimal = (n: number) => (n / 100).toFixed(2);
export const currency = (n: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    n / 100,
  );
export function calculatedTax(income: string, rate: string): string {
  const amount = BigInt(cents(income)),
    basis = BigInt(cents(rate));
  if (basis > 10000n) throw new Error("Rate must be between 0 and 100.");
  return decimal(Number((amount * basis + 5000n) / 10000n));
}
export function issues(entry: Entry, filing: Filing, fieldErrors?: Record<string, string>): string[] {
  const schema = formFor(filing).schedules.find((s) => s.id === entry.schedule);
  if (!schema) return ["Unknown schedule"];
  const v = entry.values,
    errors: string[] = [];
  function add(message: string, field?: string) {
    errors.push(message);
    if (field && fieldErrors && !fieldErrors[field]) fieldErrors[field] = message;
  }
  if (
    schema.fields.some((field) => field.key === "registered_name") &&
    !displayName(v).trim()
  )
    add("Enter a registered name or an individual name.", "registered_name");
  if (
    !schema.fields.some((field) => field.key === "registered_name") &&
    ![v.first_name, v.last_name, v.middle_name].some((name) => name?.trim())
  )
    add("Enter an individual name.", "last_name");
  if (filing.form === "1621") {
    if (!v.registered_name?.trim())
      add("Enter the registered name for Form 1621.", "registered_name");
    if (!v.date_death || !v.date_wtheld)
      add("Enter the date of death and the date withheld.", v.date_death ? "date_wtheld" : "date_death");
    if (v.date_death && v.date_wtheld && v.date_death > v.date_wtheld)
      add("Date withheld cannot precede the date of death.", "date_wtheld");
  }
  if (!/^\d{9}$/.test(v.tin || "")) add("TIN must contain 9 digits.", "tin");
  if (!/^\d{4}$/.test(v.branch_code || ""))
    add("Branch code must contain 4 digits.", "branch_code");
  for (const f of schema.fields) {
    const value = v[f.key] || "";
    if (value.length > f.maxLength) add(`${f.label} is too long.`, f.key);
    if (f.type === "amount" && value) {
      const amount = optionalCents(value);
      if (Option.isNone(amount)) add(`${f.label}: enter a non-negative amount with up to 2 decimals.`, f.key);
      else if (f.key === "tax_rate" && amount.value > 10000) add("Tax rate must not exceed 100%.", f.key);
    }
    if (
      f.type === "date" &&
      value &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value)
    )
      add(`${f.label}: invalid date.`, f.key);
  }
  if (
    schema.fields.some((f) => f.key === "atc_code") &&
    !/^[A-Z]{2}\d{3}$/.test(v.atc_code || "")
  )
    add("ATC must have two letters and three digits.", "atc_code");
  if (schema.fields.some((f) => f.key === "income_payment")) {
    if (Option.getOrUndefined(optionalCents(v.income_payment || "0")) === 0)
      add("Income payment must be greater than zero.", "income_payment");
  }
  if (
    v.employment_from &&
    v.employment_to &&
    v.employment_from > v.employment_to
  )
    add("Employment end cannot precede the start.", "employment_to");
  if (filing.form === "1604C") {
    const outsideYear = ["employment_from", "employment_to"].find((field) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v[field] ?? "") && !v[field].startsWith(`${filing.year}-`)
    );
    if (outsideYear) add("Enter employment dates within the filing year.", outsideYear);
  }
  if (/\r|\n/.test(Object.values(v).join("")))
    add("Fields cannot contain line breaks.");
  return errors;
}
export function totals(entries: Entry[]) {
  let income = 0,
    tax = 0;
  for (const e of entries) {
    const v = e.values;
    const amount = (key: string) => Option.getOrUndefined(optionalCents(v[key] || "0")) ?? 0;
    income +=
      v.income_payment !== undefined
        ? amount("income_payment")
        : amount("net_taxable_comp_income");
    tax +=
      v.actual_amt_wthld !== undefined
        ? amount("actual_amt_wthld")
        : amount("pres_tax_wthld");
  }
  if (!Number.isSafeInteger(income) || !Number.isSafeInteger(tax))
    throw new Error("Totals exceed supported precision.");
  return { income, tax };
}
export function parseWorkspace(text: string): Workspace {
  if (text.length > 32 * 1024 * 1024) throw new Error("Backup exceeds 32 MB.");
  const w = workspaceSchema.parse(JSON.parse(text));
  const profileIds = new Set(w.profiles.map(p => p.id));
  const filings = new Map(w.filings.map(f => [f.id, f]));
  if (profileIds.size !== w.profiles.length || filings.size !== w.filings.length ||
      new Set(w.entries.map(e => e.id)).size !== w.entries.length ||
      new Set(w.recipients.map(r => r.id)).size !== w.recipients.length)
    throw new Error("Backup contains duplicate identifiers.");
  for (const f of w.filings) {
    const form = forms.find((x) => x.id === f.form);
    if (!form || !profileIds.has(f.profileId))
      throw new Error("Backup contains an orphan or unknown filing.");
    if (form.period === "year" && f.month !== 12)
      throw new Error("Invalid return period.");
  }
  for (const e of w.entries) {
    const f = filings.get(e.filingId);
    if (!f || !formFor(f).schedules.some((s) => s.id === e.schedule))
      throw new Error("Backup contains an orphan or unknown schedule.");
  }
  return w;
}
const csvCell = (s: string) =>
  /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [],
    row: string[] = [];
  let cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
      continue;
    }
    if (c === '"') {
      if (cell || closed) throw new Error("Malformed quoted field.");
      quoted = true;
      continue;
    }
    if (c === "," || c === "\n" || c === "\r") {
      row.push(cell);
      cell = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        if (row.some(Boolean)) rows.push([...row]);
        row.length = 0;
      }
      continue;
    }
    if (closed) throw new Error("Unexpected text after closing quote.");
    cell += c;
  }
  if (quoted) throw new Error("Unclosed quoted field.");
  if (cell || row.length) {
    row.push(cell);
    if (row.some(Boolean)) rows.push(row);
  }
  return rows;
}
export function filingFieldKeys(f: Filing) {
  return [
    ...new Set(formFor(f).schedules.flatMap((s) => s.fields.map((f) => f.key))),
  ];
}
export function exportCsv(f: Filing, entries: Entry[]) {
  const keys = filingFieldKeys(f);
  const safe = (s: string) => (/^[=+@\-\t]/.test(s) ? `'${s}` : s);
  return (
    [
      ["schedule", ...keys],
      ...entries.map((e) => [
        e.schedule,
        ...keys.map((k) => safe(e.values[k] || "")),
      ]),
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\r\n") + "\r\n"
  );
}
export function importCsv(f: Filing, text: string): Entry[] {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  if (
    !header ||
    header[0] !== "schedule" ||
    new Set(header).size !== header.length
  )
    throw new Error(
      "Expected the Alphalist CSV template with schedule as the first column.",
    );
  const allowed = new Set(filingFieldKeys(f));
  if (header.slice(1).some((k) => !allowed.has(k)))
    throw new Error("CSV contains unknown fields for this form.");
  return rows.map((r, i) => {
    if (r.length !== header.length)
      throw new Error(`Row ${i + 2}: incorrect column count.`);
    const values: Record<string, string> = {};
    header.slice(1).forEach((key, j) => {
      const v = r[j + 1];
      values[key] = /^'[=+@\-\t]/.test(v) ? v.slice(1) : v;
    });
    const e = { id: uid(), filingId: f.id, schedule: r[0], values };
    const error = issues(e, f);
    if (error.length) throw new Error(`Row ${i + 2}: ${error.join(" ")}`);
    return e;
  });
}

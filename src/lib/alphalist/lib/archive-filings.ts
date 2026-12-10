import {
  cents, formFor, issues, type Entry, type Filing, type Workspace,
} from "./domain";
import type { ArchiveTab, ArchiveTax, ArchiveTemplate } from "./archived-workbook";
import { archivedExcelCodes } from "./archived-excel-maps";

export const archiveTemplateNames: Record<ArchiveTemplate, string> = {
  "1600": "1600 · Combined VAT and percentage withholding",
  "1601e": "1601-E · Monthly expanded withholding",
  "1601f": "1601-F · Monthly final withholding",
  "1604cf": "1604-CF · Combined annual return",
  "1604e": "1604-E · Annual expanded withholding",
};
const sourceForms: Record<ArchiveTemplate, string[]> = {
  "1600": ["1600VT", "1600PT"],
  "1601e": ["1601EQ"],
  "1601f": ["1601FQ"],
  "1604cf": ["1604C", "1604F"],
  "1604e": ["1604E"],
};

export function archivedTemplateFor(filing: Filing) {
  return archivedExcelCodes.find(template => sourceForms[template].includes(filing.form));
}

export function archivedSources(template: ArchiveTemplate, filings: Filing[]) {
  return filings.filter((filing) => sourceForms[template].includes(filing.form));
}

export function archivedSelection(template: ArchiveTemplate, primary: Filing, filings: Filing[]) {
  const candidates = archivedSources(template, filings);
  if (!candidates.some((item) => item.id === primary.id))
    throw new Error("Choose a filing that matches the archived Excel template.");
  const sibling = candidates.find((item) =>
    item.form !== primary.form && item.profileId === primary.profileId &&
    item.year === primary.year && item.month === primary.month && item.amended === primary.amended,
  );
  return sibling ? [primary, sibling].sort((a, b) => a.form.localeCompare(b.form)) : [primary];
}

function toArchiveValue(row: Entry, key: string, type: string) {
  const value = row.values[key];
  if (!value) return null;
  return type === "amount" ? cents(value) / 100 : value;
}

export function archiveTabs(filings: Filing[], entries: Entry[]): ArchiveTab[] {
  return filings.flatMap((filing) => formFor(filing).schedules.flatMap((schedule) => {
    const source = entries.filter((entry) => entry.filingId === filing.id && entry.schedule === schedule.id);
    if (!source.length) return [];
    return [{
      name: `${filing.form} ${schedule.id}`,
      columns: schedule.fields.map((field) => field.label),
      rows: source.map((entry) => schedule.fields.map((field) => toArchiveValue(entry, field.key, field.type))),
    }];
  }));
}

export function archiveTaxes(filings: Filing[], workspace: Pick<Workspace, "entries">): ArchiveTax[] {
  const groups = new Map<string, ArchiveTax>();
  for (const filing of filings) {
    for (const entry of workspace.entries) {
      if (entry.filingId !== filing.id || entry.schedule !== "D1") continue;
      const errors = issues(entry, filing);
      const { atc_code, tax_rate, income_payment, actual_amt_wthld } = entry.values;
      if (errors.length || !tax_rate || !actual_amt_wthld)
        throw new Error(`Review the monthly record for TIN ${entry.values.tin}. ${errors[0] ?? "Enter the tax rate and actual withholding."}`);
      const rate = cents(tax_rate);
      const key = `${atc_code}/${rate}`;
      const group = groups.get(key) ?? { atc: atc_code, rate, base: 0, tax: 0 };
      group.base += cents(income_payment);
      group.tax += cents(actual_amt_wthld);
      if (!Number.isSafeInteger(group.base) || !Number.isSafeInteger(group.tax))
        throw new Error("The archived workbook totals exceed the supported amount.");
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((left, right) =>
    left.atc.localeCompare(right.atc) || left.rate - right.rate);
}

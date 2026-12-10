import { compensationFieldLabels } from "./compensation-entry-layout";
import { formFor, type Filing } from "./domain";

const fieldLabels: Record<string, string> = {
  address1: "Address line 1",
  address2: "Address line 2",
};

const compensationLabels: Record<string, string> = {
  ...compensationFieldLabels(false),
  nontax_basic_sal: "Present employer non-taxable basic salary or statutory minimum wage",
  pres_nontax_basic_smw_month: "Present employer monthly statutory minimum wage",
  pres_nontax_basic_smw_year: "Present employer annual statutory minimum wage",
  prev_nontax_basic_smw: "Previous employer non-taxable basic salary or statutory minimum wage",
};

export function filingWorksheetLabels(filing: Pick<Filing, "form">) {
  const labels = new Map<string, string>([["schedule", "Schedule"]]);
  const overrides = filing.form === "1604C" ? compensationLabels : fieldLabels;
  for (const schedule of formFor(filing).schedules) {
    for (const { key, label } of schedule.fields) {
      labels.set(key, overrides[key] ?? label);
    }
  }
  return labels;
}

export function readWorksheetHeader(head: unknown[] | undefined, labels: ReadonlyMap<string, string>) {
  const keys = new Map<string, string>();
  for (const [key, label] of labels) {
    keys.set(key, key);
    keys.set(label, key);
  }
  return head?.map(value => keys.get(String(value).trim()) ?? "") ?? [];
}

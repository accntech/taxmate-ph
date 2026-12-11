import type { Field } from "./domain";

export const withholdingScheduleFields = [
  "atc_code", "income_payment", "tax_rate", "fringe_benefit", "monetary_value", "actual_amt_wthld",
] as const;

export type EntrySection = {
  id: string;
  title: string;
  description?: string;
  groups: { title?: string; fields: Field[] }[];
  collapsed?: boolean;
};

type SectionDefinition = {
  id: string;
  title: string;
  keys: string[];
  labels?: Record<string, string>;
  description?: string;
  collapsed?: boolean;
};

const recipient: SectionDefinition = {
  id: "recipient",
  title: "Recipient details",
  keys: ["tin", "branch_code", "registered_name", "last_name", "first_name", "middle_name"],
};
const payment: SectionDefinition = {
  id: "payment",
  title: "Payment & withholding",
  keys: ["atc_code", "nature_income", "income_payment", "tax_rate", "actual_amt_wthld"],
};
const exemptIncome: SectionDefinition = {
  id: "exempt-income",
  title: "Exempt income",
  keys: ["atc_code", "income_payment"],
};
const fringeBenefits: SectionDefinition = {
  id: "fringe-benefits",
  title: "Fringe benefits & withholding",
  keys: ["atc_code", "fringe_benefit", "monetary_value", "actual_amt_wthld"],
};
const addressAndStatus: SectionDefinition = {
  id: "address-status",
  title: "Address & status",
  keys: ["address1", "address2", "status_code"],
};

const layouts: Record<string, SectionDefinition[]> = {
  "1601EQ:D1": [recipient, payment],
  "1601EQ:D2": [recipient, exemptIncome],
  "1601FQ:D1": [recipient, payment],
  "1601FQ:D2": [recipient, fringeBenefits],
  "1601FQ:D3": [
    recipient,
    { id: "status", title: "Payee status", keys: ["status_code"] },
    exemptIncome,
  ],
  "1621:D1": [
    {
      id: "estate",
      title: "Estate details",
      labels: { registered_name: "Name of estate" },
      keys: ["tin", "branch_code", "registered_name", "date_death"],
    },
    {
      id: "withdrawal",
      title: "Withdrawal & withholding",
      labels: { income_payment: "Amount withdrawn" },
      keys: ["date_wtheld", "income_payment", "tax_rate", "actual_amt_wthld"],
    },
  ],
  "1600VT:D1": [recipient, payment],
  "1600PT:D1": [recipient, payment],
  "1604E:D3": [recipient, payment],
  "1604E:D4": [recipient, exemptIncome],
  "1604F:D4": [recipient, addressAndStatus, payment],
  "1604F:D5": [recipient, fringeBenefits],
  "1604F:D6": [
    recipient,
    addressAndStatus,
    exemptIncome,
    {
      id: "additional",
      title: "Additional fields",
      description: "The original exempt-payee form hides these withholding fields. Existing values are retained here for review.",
      keys: ["tax_rate", "actual_amt_wthld"],
      collapsed: true,
    },
  ],
  "SAWT:D1": [
    { ...recipient, title: "Withholding agent details" },
    { ...payment, title: "Income & tax credits" },
  ],
};

const labels: Record<string, string> = {
  monetary_value: "Grossed-up monetary value",
  fringe_benefit: "Fringe benefit amount",
  status_code: "Status code",
  address1: "Substreet, street, barangay",
  address2: "District, city, ZIP code",
};

export function paymentEntrySections(
  formId: string,
  schedule: string,
  fields: Field[],
): EntrySection[] {
  const available = new Map(fields.map((field) => [field.key, field]));
  const sections: EntrySection[] = [];
  for (const definition of layouts[`${formId}:${schedule}`] ?? []) {
    const selected: Field[] = [];
    for (const key of definition.keys) {
      const field = available.get(key);
      if (!field) continue;
      const label = definition.labels?.[key] ?? labels[key];
      selected.push(label ? { ...field, label } : field);
      available.delete(key);
    }
    if (!selected.length) continue;
    sections.push({
      id: definition.id,
      title: definition.title,
      description: definition.description,
      collapsed: definition.collapsed,
      groups: [{ fields: selected }],
    });
  }
  if (available.size) {
    sections.push({
      id: "other",
      title: "Other details",
      groups: [{ fields: [...available.values()] }],
    });
  }
  return sections;
}

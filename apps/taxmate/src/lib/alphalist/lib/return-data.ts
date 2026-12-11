import {
  cents, formFor, issues, type Entry, type Filing, type Workspace,
} from "./domain";

export const returnNames = {
  "1600PT": "1600-PT", "1600VT": "1600-VT", "1601EQ": "1601-EQ",
  "1601FQ": "1601-FQ", "1621": "1621", "1604C": "1604-C",
  "1604E": "1604-E", "1604F": "1604-F",
} as const;
export type ReturnCode = keyof typeof returnNames;

export function returnCode(form: string): ReturnCode | undefined {
  return Object.hasOwn(returnNames, form) ? form as ReturnCode : undefined;
}

export function returnPeriod(filing: Filing, filings: Filing[]) {
  const frequency = formFor(filing).period;
  const quarter = Math.ceil(filing.month / 3);
  const months = frequency === "quarter"
    ? [quarter * 3 - 2, quarter * 3 - 1, quarter * 3]
    : [filing.month];
  const matching = filings.filter((item) =>
    item.profileId === filing.profileId && item.form === filing.form &&
    item.year === filing.year,
  );
  const sources = months.map((month) => {
    const candidates = matching.filter((item) => item.month === month);
    return {
      month,
      filing: month === filing.month ? filing
        : candidates.find((item) => item.amended) ?? candidates[0],
    };
  });
  const suffix = frequency === "quarter" ? `-Q${quarter}`
    : frequency === "month" ? `-${String(filing.month).padStart(2, "0")}` : "";
  return {
    frequency, quarter, sources,
    missing: sources.filter((source) => !source.filing).map((source) => source.month),
    label: `${filing.year}${suffix}`,
  };
}

export type ReturnRow = { atc: string; rate: number; base: number; tax: number };

export function returnAmounts(filing: Filing, workspace: Pick<Workspace, "filings" | "entries">) {
  const period = returnPeriod(filing, workspace.filings);
  const groups = new Map<string, ReturnRow>();
  const entries: Entry[] = [];
  let base = 0, tax = 0;
  for (const source of period.sources) {
    if (!source.filing) continue;
    for (const entry of workspace.entries) {
      if (entry.filingId !== source.filing.id || entry.schedule !== "D1") continue;
      const errors = issues(entry, source.filing);
      const values = entry.values;
      if (!errors.length && filing.form === "1621" && (
        !values.tax_rate || cents(values.tax_rate) !== 600 ||
        !values.date_wtheld?.startsWith(`${filing.year}-${String(source.month).padStart(2, "0")}-`)
      )) errors.push("Form 1621 requires the printed 6% rate and a withholding date in the return month.");
      if (!values.tax_rate || !values.actual_amt_wthld)
        errors.push("Enter the tax rate and actual withholding, including zero where applicable.");
      if (errors.length)
        throw new Error(`Review ${values.registered_name || values.tin || "the payee"}: ${errors[0]}`);
      const atc = filing.form === "1621" ? "WI165" : values.atc_code;
      const rate = cents(values.tax_rate);
      const key = `${atc}/${rate}`;
      const group = groups.get(key) ?? { atc, rate, base: 0, tax: 0 };
      const payment = cents(values.income_payment);
      const withheld = cents(values.actual_amt_wthld);
      group.base += payment;
      group.tax += withheld;
      base += payment;
      tax += withheld;
      groups.set(key, group);
      entries.push(entry);
    }
  }
  if (!Number.isSafeInteger(base) || !Number.isSafeInteger(tax))
    throw new Error("The return totals exceed the supported amount.");
  return { entries, rows: [...groups.values()].sort((a, b) =>
    a.atc.localeCompare(b.atc) || a.rate - b.rate), base, tax };
}

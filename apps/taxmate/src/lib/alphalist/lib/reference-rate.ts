import { get1601EQRate } from "#lib/forms/withholding/form-1601-eq/form-1601-eq-atcs.ts";
import { getWithholdingAtcs } from "#lib/forms/withholding/withholding-definitions.ts";
import rates from "./bir-rates.json";
import type { Filing } from "./domain";

const supported: Record<string, Record<string, string[]>> = {
  "1601EQ": { D1: ["expanded"] },
  "1601FQ": { D1: ["final"] },
  "1604E": { D3: ["expanded", "real-property"] },
  "1604F": { D4: ["final", "interest"] },
};

type FilingPeriod = Pick<Filing, "year" | "month">;

export function vatMapAtcs(period?: FilingPeriod) {
  const records = getWithholdingAtcs("1600VTv2018", undefined, period);
  if (!period) return records;
  const yearMonth = period.year * 100 + period.month;
  return records.filter(({ code }) => {
    // RR 14-2025 (digital services) and RMO 27-2025 (local sales of RBEs).
    if (["WV080", "WV090", "WV100"].includes(code)) return yearMonth >= 202506;
    if (code === "WV110") return yearMonth >= 202505;
    return true;
  });
}

export function percentageMapAtcs(period?: FilingPeriod) {
  const records = getWithholdingAtcs("1600PTv2018", undefined, period);
  if (!period) return records;
  const yearMonth = period.year * 100 + period.month;
  return records.flatMap((record) => {
    // RMO 32-2025 identifies the July 2025 stock tax under Form 2552.
    if (record.code === "WB200" && yearMonth >= 202507) return [];
    if (["WB201", "WB202", "WB203"].includes(record.code)) {
      // RR 23-2020 implements the mid-September repeal of the IPO tax.
      if (yearMonth >= 202010) return [];
      if (yearMonth === 202009) return [{ ...record, rate: "" }];
    }
    return [record];
  });
}

export function referenceRate(form: string, schedule: string, atc: string, period?: FilingPeriod) {
  if (form === "1621" && schedule === "D1") return "6.00";
  if (form === "1600VT" && schedule === "D1") {
    const rate = vatMapAtcs(period).find(({ code }) => code === atc)?.rate;
    return rate ? Number(rate).toFixed(2) : undefined;
  }
  if (form === "1600PT" && schedule === "D1") {
    const matches = new Set(percentageMapAtcs(period)
      .filter(({ code, rate }) => code === atc && rate !== "")
      .map(({ rate }) => Number(rate).toFixed(2)));
    if (matches.size === 1) return matches.values().next().value;
    return undefined;
  }
  const ref = atcRate(atc);
  if (ref && supported[form]?.[schedule]?.includes(ref[0])) {
    return period ? datedAtcRate(ref, atc, period) : ref[1];
  }
}

function atcRate(atc: string) {
  return Object.hasOwn(rates, atc) ? rates[atc as keyof typeof rates] : undefined;
}

export function sawtReferenceRate(atc: string, period: FilingPeriod) {
  const ref = atcRate(atc);
  if (ref) return datedAtcRate(ref, atc, period);
}

function datedAtcRate([kind, rate]: string[], atc: string, period: FilingPeriod) {
  if (kind === "expanded") {
    const privateRate = get1601EQRate(atc, "P", period.year);
    const governmentRate = get1601EQRate(atc, "G", period.year);
    if (privateRate && governmentRate && privateRate !== governmentRate) return undefined;
    return privateRate ?? governmentRate ?? rate;
  }

  const source = kind === "percentage" ? "1600PTv2018" : kind === "final" ? "1601FQ" : undefined;
  if (!source) return rate;

  const matches = new Set(getWithholdingAtcs(source, undefined, period)
    .filter((record) => record.code === atc && record.rate !== "")
    .map((record) => Number(record.rate).toFixed(2)));
  if (!matches.size) return rate;
  if (matches.size === 1) return matches.values().next().value;
}

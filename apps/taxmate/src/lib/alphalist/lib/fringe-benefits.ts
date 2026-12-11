import { cents, decimal } from "./domain";

export function fringeBenefitRate(atc: string, year: number) {
  if (year < 2018) return undefined;
  if (atc === "WF360") return "35.00";
  if (atc === "WF330") return "25.00";
}

export function grossedUpFringeBenefit(benefit: string, rate: string) {
  const divisor = 10000n - BigInt(cents(rate));
  const gross = (BigInt(cents(benefit)) * 10000n + divisor / 2n) / divisor;
  return decimal(Number(gross));
}

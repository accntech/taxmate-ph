import rates from "./bir-rates.json";

const supported: Record<string, Record<string, string[]>> = {
  "1600VT": { D1: ["vat"] },
  "1600PT": { D1: ["percentage"] },
  "1601EQ": { D1: ["expanded"] },
  "1601FQ": { D1: ["final"] },
  "1604E": { D3: ["expanded", "real-property"] },
  "1604F": { D4: ["final", "interest"] },
};

export function referenceRate(form: string, schedule: string, atc: string) {
  if (form === "1621" && schedule === "D1") return "6.00";
  const ref = Object.hasOwn(rates, atc) ? rates[atc as keyof typeof rates] : undefined;
  if (ref && supported[form]?.[schedule]?.includes(ref[0])) return ref[1];
}

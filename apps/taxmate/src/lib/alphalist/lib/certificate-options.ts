import type { Entry, Filing } from "./domain";

export type CertificateKind = "2304" | "2306" | "2307" | "2316";

export function certificateImportKind(filing: Filing): "2307" | "2316" | undefined {
  if (filing.form === "1604C" && filing.year >= 2022) return "2316";
  if (filing.form === "SAWT" && /^(1701Q?|1702Q?)$/.test(filing.sawtReturn ?? "")) return "2307";
}

export function certificateOptions(
  filing: Filing,
  entry: Entry,
): CertificateKind[] {
  switch (filing.form) {
    case "1604C":
      return ["2316"];
    case "1601EQ":
      return [entry.schedule === "D1" ? "2307" : "2304"];
    case "1604E":
      return entry.schedule === "D4" ? ["2304"] : [];
    case "1601FQ":
      return [entry.schedule === "D3" ? "2304" : "2306"];
    case "1604F":
      return [entry.schedule === "D6" ? "2304" : "2306"];
    case "1621":
      return ["2306"];
    case "1600PT":
    case "1600VT":
      return ["2307", "2306"];
    default:
      return [];
  }
}

// A QAP stores each month's payments separately. The certificate spans the quarter.
export function qapFor2307(filings: Filing[], profileId: string, period: string): Filing | undefined {
  const parts = /^(0[1-9]|1[0-2])\/(19\d{2}|20\d{2}|2100)$/.exec(period);
  if (!parts) return;
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  const matches = filings.filter(filing => filing.profileId === profileId && filing.form === "1601EQ"
    && filing.year === year && filing.month === month);
  // Follow the same amendment preference as the quarterly and annual exports.
  return matches.find(filing => filing.amended) ?? matches[0]
    ?? { id: "", profileId, form: "1601EQ", year, month, amended: false };
}

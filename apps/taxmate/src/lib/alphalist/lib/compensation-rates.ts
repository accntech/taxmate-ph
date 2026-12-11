export interface CompensationTaxBracket {
  threshold: number;
  base: number;
  rate: number;
}

export interface CompensationTaxSchedule {
  from: number;
  through?: number;
  source: string;
  sourceUrl: string;
  brackets: readonly CompensationTaxBracket[];
}

// Bracket thresholds and base amounts are in pesos. Rates are whole percentages.
export const compensationTaxSchedules: readonly CompensationTaxSchedule[] = [
  {
    from: 2010,
    through: 2017,
    source: "Republic Act No. 9504, section 2",
    sourceUrl: "https://www.lawphil.net/statutes/repacts/ra2008/ra_9504_2008.html",
    brackets: [
      { threshold: 0, base: 0, rate: 5 },
      { threshold: 10_000, base: 500, rate: 10 },
      { threshold: 30_000, base: 2_500, rate: 15 },
      { threshold: 70_000, base: 8_500, rate: 20 },
      { threshold: 140_000, base: 22_500, rate: 25 },
      { threshold: 250_000, base: 50_000, rate: 30 },
      { threshold: 500_000, base: 125_000, rate: 32 },
    ],
  },
  {
    from: 2018,
    through: 2022,
    source: "Republic Act No. 10963, section 5(a)",
    sourceUrl: "https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/80559",
    brackets: [
      { threshold: 0, base: 0, rate: 0 },
      { threshold: 250_000, base: 0, rate: 20 },
      { threshold: 400_000, base: 30_000, rate: 25 },
      { threshold: 800_000, base: 130_000, rate: 30 },
      { threshold: 2_000_000, base: 490_000, rate: 32 },
      { threshold: 8_000_000, base: 2_410_000, rate: 35 },
    ],
  },
  {
    from: 2023,
    source: "Republic Act No. 10963, section 5(b)",
    sourceUrl: "https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/80559",
    brackets: [
      { threshold: 0, base: 0, rate: 0 },
      { threshold: 250_000, base: 0, rate: 15 },
      { threshold: 400_000, base: 22_500, rate: 20 },
      { threshold: 800_000, base: 102_500, rate: 25 },
      { threshold: 2_000_000, base: 402_500, rate: 30 },
      { threshold: 8_000_000, base: 2_202_500, rate: 35 },
    ],
  },
];

export function compensationTaxSchedule(year: number) {
  return compensationTaxSchedules.find(
    ({ from, through }) =>
      Number.isInteger(year) && year >= from && (through === undefined || year <= through),
  );
}

export function annualCompensationTax(incomeCents: number, schedule: CompensationTaxSchedule) {
  const bracket = schedule.brackets.findLast(({ threshold }) => incomeCents >= threshold * 100)!;
  const excess = BigInt(incomeCents - bracket.threshold * 100);
  return bracket.base * 100 + Number((excess * BigInt(bracket.rate) + 50n) / 100n);
}

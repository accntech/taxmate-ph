export const archivedExcelCodes = [
  "1600",
  "1601e",
  "1601f",
  "1604cf",
  "1604e",
] as const;

export type ArchivedExcelCode = (typeof archivedExcelCodes)[number];

export type ArchivedExcelCalculation = {
  firstRow: number;
  lastRow: number;
  columns: {
    description: string;
    atc: string;
    base: string;
    rate: string;
    tax: string;
  };
};

export type ArchivedExcelMap = {
  sheet: string;
  year: string;
  month?: string;
  amended: readonly [yes: string, no: string];
  withheld?: readonly [yes: string, no: string];
  tin: readonly [first: string, second: string, third: string];
  branch: string;
  rdo: string;
  name: string;
  address: string;
  phone?: string;
  signatory?: string;
  calculation?: ArchivedExcelCalculation;
};

// These shape names belong to the installed DATA/Templates workbooks.
// The monthly computation ranges match the FoxPro print routines and end
// immediately above the existing total formulas. The annual tables call for
// remittance information from the corresponding filed returns.
export const archivedExcelMaps: Record<ArchivedExcelCode, ArchivedExcelMap> = {
  "1600": {
    sheet: "1600 page 1",
    year: "Rectangle 329",
    month: "Rectangle 225",
    amended: ["Rectangle 220", "Rectangle 221"],
    withheld: ["Rectangle 228", "Rectangle 229"],
    tin: ["Rectangle 23", "Rectangle 21", "Rectangle 20"],
    branch: "Rectangle 18",
    rdo: "Rectangle 26",
    name: "Rectangle 27",
    address: "Rectangle 29",
    phone: "Rectangle 17",
    signatory: "Text Box 334",
    calculation: {
      firstRow: 26,
      lastRow: 49,
      columns: { description: "A", atc: "P", base: "S", rate: "AA", tax: "AC" },
    },
  },
  "1601e": {
    sheet: "1601e",
    year: "Rectangle 23",
    month: "Rectangle 295",
    amended: ["Rectangle 475", "Rectangle 448"],
    withheld: ["Rectangle 451", "Rectangle 452"],
    tin: ["Rectangle 42", "Rectangle 40", "Rectangle 39"],
    branch: "Rectangle 37",
    rdo: "Rectangle 46",
    name: "Rectangle 47",
    address: "Rectangle 169",
    phone: "Rectangle 21",
    signatory: "Text Box 503",
    calculation: {
      firstRow: 29,
      lastRow: 50,
      columns: { description: "A", atc: "R", base: "U", rate: "Y", tax: "AA" },
    },
  },
  "1601f": {
    sheet: "Sheet1",
    year: "Rectangle 19",
    month: "Rectangle 138",
    amended: ["Rectangle 47", "Rectangle 48"],
    withheld: ["Rectangle 145", "Rectangle 146"],
    tin: ["Rectangle 27", "Rectangle 25", "Rectangle 24"],
    branch: "Rectangle 22",
    rdo: "Rectangle 31",
    name: "Rectangle 32",
    address: "Rectangle 58",
    phone: "Rectangle 240",
    signatory: "Text Box 318",
    calculation: {
      firstRow: 26,
      lastRow: 57,
      columns: {
        description: "A",
        atc: "W",
        base: "AA",
        rate: "AJ",
        tax: "AL",
      },
    },
  },
  "1604cf": {
    // The separate Templates/1604CF(1).XLT uses different rectangle IDs.
    sheet: "FORM",
    year: "Rectangle 37",
    amended: ["Rectangle 73", "Rectangle 133"],
    tin: ["Rectangle 21", "Rectangle 19", "Rectangle 18"],
    branch: "Rectangle 16",
    rdo: "Rectangle 24",
    name: "Rectangle 25",
    address: "Rectangle 27",
    phone: "Rectangle 15",
  },
  "1604e": {
    sheet: "Sheet1",
    year: "Rectangle 37",
    amended: ["Rectangle 72", "Rectangle 132"],
    tin: ["Rectangle 21", "Rectangle 19", "Rectangle 18"],
    branch: "Rectangle 16",
    rdo: "Rectangle 24",
    name: "Rectangle 25",
    address: "Rectangle 27",
    phone: "Rectangle 15",
  },
};

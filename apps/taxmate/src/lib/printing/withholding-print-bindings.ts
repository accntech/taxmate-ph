import type { PrintBinding } from "./withholding-print-model.ts";
import { withholdingMonths } from "#lib/forms/withholding/withholding-definitions.ts";

/** Build bindings from the source form's field names. */
export function withholdingPrintFields(prefix: string) {
  const id = (field: string) => prefix + field;
  const values = (fallback: string, ...fields: string[]): PrintBinding[] =>
    fields.map(field => ({ id: id(field), fallback }));
  return {
    values,
    blank: (...fields: string[]) => values("", ...fields),
    zeroAmounts: (...fields: string[]) => values("0.00", ...fields),
    select: (field: string, fallback: string, options: Record<string, string>): PrintBinding =>
      ({ id: id(field), fallback, options }),
    choices: (
      source: string,
      byField: Record<string, string>,
      initiallyChecked?: string,
    ): PrintBinding[] => Object.entries(byField).map(([field, choice]) => ({
      id: id(field), source: id(source), choice, checked: field === initiallyChecked,
    })),
  };
}

const numberedMonths = withholdingMonths.map((_, index) =>
  String(index + 1).padStart(2, "0"));
export const labeledPrintMonths = Object.fromEntries(numberedMonths.map((number, index) =>
  [number, `${number} - ${withholdingMonths[index]}`]));
export const numberedPrintMonths = Object.fromEntries(numberedMonths.map(number =>
  [number, number]));
export const taxReliefPrintOptions = {
  "0": "",
  "1": "Special Rate",
  "2": "International Tax Treaty",
  "3": "Both",
};

/** Preserve the source form’s row and column order. */
export function printBindingRows(
  first: number,
  last: number,
  bindings: (row: number) => PrintBinding[],
): PrintBinding[] {
  return Array.from({ length: last - first + 1 }, (_, index) => bindings(first + index)).flat();
}

export function monthlyRemittancePrintBindings(variant: "E" | "F", amounts: readonly string[]): readonly PrintBinding[] {
  const fields = (...names: string[]): PrintBinding[] => names.map(id => ({ id }));
  const choices = (field: string, ...values: string[]): PrintBinding[] =>
    values.map(choice => ({
      id: `${field}:${choice}`, source: `frm0619${variant}:${field}`, choice,
    }));
  return [
    ...fields("txtMonth", "txtYear", "txtDueMonth", "txtDueDay", "txtDueYear"),
    ...choices("optAmend", "Y", "N"),
    ...choices("optWithheld", "Y", "N"),
    ...(variant === "F" ? fields("txtTaxTypeCode") : []),
    ...fields(
      "txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode", "txtRDOCode",
      "txtTaxpayerName", "txtAddress", "txtAddress2", "txtZipCode", "txtTelNum",
    ),
    ...choices("optCategory", "P", "G"),
    ...fields("txtEmail2"),
    ...amounts.map(source => ({ id: source, source, moneyPart: 0 })),
    ...amounts.map(source => ({ id: source + "_2", source, moneyPart: 1 })),
  ];
}

export function monthlyTransactionPrintBindings(variant: "PT" | "VT"): readonly PrintBinding[] {
  const prefix = `frm1600${variant}:`;
  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields(prefix);
  return [
    select("txtPg1I1Month", "", { "00": "00", ...numberedPrintMonths }),
    ...blank("txtPg1I1Year"),
    ...choices("rdoPg1I2Amended", {
      "rdoPg1I2AmendedYes": "Y", "rdoPg1I2AmendedNo": "N",
    }, "rdoPg1I2AmendedNo"),
    ...choices("rdoPg1I3TaxWithheld", {
      "rdoPg1I3TaxWithheldYes": "Y", "rdoPg1I3TaxWithheldNo": "N",
    }, "rdoPg1I3TaxWithheldNo"),
    ...values("0", "txtPg1I4NoOfSheets"),
    ...blank("txtPg1TIN1", "txtPg1TIN2", "txtPg1TIN3", "txtPg1TIN4"),
    ...(variant === "VT" ? [{ id: "BranchMask", fallback: "00000" }] : []),
    ...blank("txtPg1I6RDO"),
    { id: "rdoContainer", key: prefix + "txtRDOCode" },
    ...blank(
      "txtPg1Pt1I7WithholdingAgentsName", "txtPg1Pt1I8RegisteredAddress",
      "txtPg1Pt1I8RegisteredAddress2", "txPg1I8ZipCode", "txtPg1Pt1I9ContactNumber",
    ),
    ...choices("rdoPg1I10CategoryofWthholdAgent", {
      "rdoPg1I10CategoryofWthholdAgentPriv": "P", "rdoPg1I10CategoryofWthholdAgentGovt": "G",
    }),
    ...blank("txtPg1Pt1I11Email"),
    ...choices("rdoPg1I12TaxRelief", {
      "rdoPg1I12TaxReliefYes": "Y", "rdoPg1I12TaxReliefNo": "N",
    }, "rdoPg1I12TaxReliefNo"),
    ...blank("txtPg1Pt1I12TaxReliefSpec"),
    ...zeroAmounts(
      "txtTotalOtherTax", "txtPg1P2I18TotTaxWithheld", "txtPg1P2I19TaxRemittedInRtrn",
      "txtPg1P2I20OthrPymntsMade", "txtPg1P2I21TotTaxPymntsMade",
      "txtPg1P2I22TaxStillDueOverremit", "txtPg1P2I23Surcharge", "txtPg1P2I24Interest",
      "txtPg1P2I25Compromise", "txtPg1P2I26TotPenalties", "txtPg1P2I27TotAmtStillDueOverremit",
    ),
    ...blank(
      "txtPg1Pt4Indiv", "txtPg1Pt4NonIndiv", "txtPg1Pt4TaxAcredNo", "txtPg1Pt4DateOfIssue",
      "txtPg1Pt4DateOfExpiry", "txtPg1Pt3I28CashC1", "txtPg1Pt3I28CashC2", "txtPg1Pt3I28Date",
      "txtPg1Pt3I28CashC3", "txtPg1Pt3I29CheckC1", "txtPg1Pt3I29CheckC2", "txtPg1Pt3I29Date",
      "txtPg1Pt3I29CheckC3", "txtPg1Pt3I30TaxDebitC2", "txtPg1Pt3I30Date",
      "txtPg1Pt3I30TaxDebitC3", "txtPg1Pt3I31OthersC1", "txtPg1Pt3I31OthersC2",
      "txtPg1Pt3I31OthersC3", "txtPg1Pt3I31Date", "txtPg1Pt3I31OthersC4", "txtPg2TinC1",
      "txtPg2TinC2", "txtPg2TinC3", "txtPg2TinC4",
    ),
    ...(variant === "VT" ? [{ id: "BrachMask2", fallback: "0000" }] : []),
    ...blank("txtPg2RegisteredName"),
    ...printBindingRows(1, 5, row => [
      ...values(String(row), `Pg2Sc1SeqNo${row}`),
      ...blank(`Pg2Sc1TIN${row}`, `Pg2Sc1Name${row}`, `Pg2Sc1ATC${row}`),
      ...zeroAmounts(
        `Pg2Sc1AmtOfIncPmt${row}`, `Pg2Sc1TaxRate${row}`, `Pg2Sc1AmtOfTxWthhld${row}`,
      ),
    ]),
    ...zeroAmounts("Pg2Sc1TotTxWthhldAndRmtted"),
  ];
}

export function annualRemittanceScheduleBindings(
  prefix: string,
  schedule: number,
  rows: number,
  bankField: "BankVal" | "TRA",
  includeAdjustments = false,
): PrintBinding[] {
  const { blank, zeroAmounts } = withholdingPrintFields(prefix);
  const id = `txtSched${schedule}`;
  return [
    ...printBindingRows(1, rows, row => [
      ...blank(`${id}Date${row}`, `${id}${bankField}${row}`),
      ...zeroAmounts(
        `${id}TaxWheld${row}`,
        ...(includeAdjustments ? [`${id}Adj${row}`] : []),
        `${id}Pen${row}`, `${id}TotalAmt${row}`,
      ),
    ]),
    ...zeroAmounts(
      id + "TaxWheldTotal",
      ...(includeAdjustments ? [id + "AdjTotal"] : []),
      id + "PenTotal", id + "Total",
    ),
  ];
}

export const printMonths = withholdingMonths.map(month => month.slice(0, 3).toUpperCase());

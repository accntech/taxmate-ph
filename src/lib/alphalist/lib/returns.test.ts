/// <reference types="node" />
import { readFile, writeFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { Entry, Filing, Profile } from "./domain";
import { referenceRate, sawtReferenceRate } from "./reference-rate";
import { returnAmounts, returnNames, returnPeriod, type ReturnCode } from "./return-data";
import { buildReturnPdf } from "./return-pdf";

const profile: Profile = {
  id: "agent", name: "TEST COMPANY", tin: "012345678", branch: "0001",
  rdo: "039", classification: "N", address: "Quezon City",
  phone: "", signatory: "Ada Reyes", firstName: "", middleName: "", lastName: "",
};
const filingFor = (code: string, month = 3, amended = false): Filing => ({
  id: `${code}/${month}/${amended}`, profileId: profile.id, form: code, year: 2026, month, amended,
});
function payee(filing: Filing, atc = "WI010", tax = "190.72", schedule = "D1"): Entry {
  return {
    id: `${filing.id}/${atc}/${schedule}`, filingId: filing.id, schedule,
    values: {
      tin: "012987654", branch_code: "0000", registered_name: "TEST PAYEE",
      atc_code: atc, tax_rate: filing.form === "1621" ? "6.00" : "5.00",
      income_payment: "10000.25", actual_amt_wthld: tax, date_death: "2026-02-20",
      date_wtheld: "2026-03-04",
    },
  };
}
const template = (code: ReturnCode) => readFile(new URL(`./return-templates/${code}.pdf`, import.meta.url));

describe("Official BIR return sheets", { timeout: 15_000 }, () => {
  it.each(Object.keys(returnNames) as ReturnCode[])("fills the official PDF for %s", async (code) => {
    const filing = filingFor(code, code.startsWith("1604") ? 12 : 3);
    const source = await template(code);
    const pdf = await PDFDocument.load(await buildReturnPdf(
      source, code, filing, profile, { filings: [filing], entries: [payee(filing)] },
      { prefill: true, missingMonthsInactive: true, noTreaty: true },
    ));
    expect(pdf.getPageCount()).toBe((await PDFDocument.load(source)).getPageCount());
    const form = pdf.getForm();
    expect(form.getTextField("Withholding agent name").getText()).toBe(profile.name);
    expect(form.getTextField("TIN branch").getText()).toBe("00001");
    expect(form.getRadioGroup("Amended return").getSelected()).toBe("No");
    if (code === "1621") {
      expect(form.getTextField("Schedule 1 total tax withheld").getText()).toBe("190.72");
      expect(form.getTextField("Estate 1 Estate name").getText()).toBe("TEST PAYEE");
    } else if (code === "1604C") {
      expect(form.getTextField("1601-C month 1 tax withheld").getText()).toBe("0.00");
    } else if (code === "1604E") {
      expect(form.getTextField("1601-EQ quarter 1 tax withheld").getText()).toBe("0.00");
    } else if (code === "1604F") {
      expect(form.getTextField("1601-FQ quarter 1 tax withheld").getText()).toBe("0.00");
    } else {
      const total = code === "1601EQ" ? 19 : code === "1601FQ" ? 22 : 18;
      expect(form.getTextField(`Item ${total} withheld or remitted - centavos`).getText()).toBe("72");
    }
  });

  it.each(Object.keys(returnNames) as ReturnCode[])("writes editable default amounts for %s", async (code) => {
    const filing = filingFor(code, code.startsWith("1604") ? 12 : 3);
    const bytes = await buildReturnPdf(await template(code), code, filing, profile,
      { filings: [filing], entries: [payee(filing)] }, { prefill: false });
    const form = (await PDFDocument.load(bytes)).getForm();
    const amounts = form.getFields().map(field => field.getName()).filter(name =>
      !name.includes("tax rate") && / - (pesos|centavos)$| (tax withheld|penalties|total amount remitted|adjustment|Withdrawal|Tax withheld|withdrawals|amount)$/.test(name));
    expect(amounts.length).toBeGreaterThan(0);
    for (const name of amounts) {
      expect(form.getTextField(name).getText(), name).toBe(
        name.endsWith(" - pesos") ? "0" : name.endsWith(" - centavos") ? "00" : "0.00");
    }
    if (code === "1601FQ") expect(form.getTextField("Item 14 tax rate - pesos").getText()).toBeUndefined();
    if (process.env.TAXMATE_PDF_EVIDENCE) await writeFile(`${process.env.TAXMATE_PDF_EVIDENCE}/alphalist-${code}.pdf`, bytes);
  });

  it("uses the selected revision and the amended sibling, and accounts for every ATC on continuation sheets", async () => {
    const original = filingFor("1601EQ", 1);
    const revised = filingFor("1601EQ", 1, true);
    const selected = filingFor("1601EQ", 3);
    const selectedAmended = filingFor("1601EQ", 3, true);
    const filings = [original, revised, selected, selectedAmended];
    const entries = [
      payee(original, "WI010", "150.00"),
      payee(revised, "WI010", "100.00"),
      payee(selectedAmended, "WI010", "999.00"),
      payee(selected, "WI100", "200.00", "D2"),
      ...Array.from({ length: 8 }, (_, n) => payee(selected, `WI10${n}`, "5.00")),
    ];
    expect(returnPeriod(selected, filings).missing).toEqual([2]);
    expect(returnAmounts(selected, { filings, entries }).tax).toBe(14000);
    const source = await template("1601EQ");
    const build = (confirmed: boolean) => buildReturnPdf(source, "1601EQ", selected, profile,
      { filings, entries }, { prefill: true, missingMonthsInactive: confirmed });
    await expect(build(false)).rejects.toThrow(/no activity/);
    const pdf = await PDFDocument.load(await build(true));
    expect(pdf.getPageCount()).toBe((await PDFDocument.load(source)).getPageCount() + 1);
    expect(pdf.getForm().getTextField("Item 19 withheld or remitted - pesos").getText()).toBe("140");
    expect(pdf.getForm().getTextField("Continuation 1 line 3 ATC").getText()).toBe("WI107");
  });

  it("keeps an incomplete 1601-FQ editable and requires a relief decision before filling amounts", async () => {
    const filing = filingFor("1601FQ");
    const source = await template("1601FQ");
    const workspace = { filings: [filing], entries: [payee(filing)] };
    await expect(buildReturnPdf(source, "1601FQ", filing, profile, workspace,
      { prefill: true, missingMonthsInactive: true })).rejects.toThrow(/treaty/);
    const pdf = await PDFDocument.load(await buildReturnPdf(source, "1601FQ", filing, profile, workspace, { prefill: false }));
    expect(pdf.getForm().getTextField("Item 20 withheld or remitted - pesos").getText()).toBe("0");
    expect(pdf.getForm().getRadioGroup("Availing of tax relief").getSelected()).toBeUndefined();
  });
});

describe("ATC references", () => {
  it("uses the percentage tax filing period and skips obsolete stock rates", () => {
    expect(referenceRate("1600PT", "D1", "WB082", { year: 2023, month: 6 })).toBe("1.00");
    expect(referenceRate("1600PT", "D1", "WB082", { year: 2023, month: 7 })).toBe("3.00");
    expect(referenceRate("1600PT", "D1", "WB102", { year: 2026, month: 12 })).toBe("0.00");
    expect(referenceRate("1600PT", "D1", "WB200", { year: 2025, month: 6 })).toBe("0.60");
    expect(referenceRate("1600PT", "D1", "WB200", { year: 2025, month: 7 })).toBeUndefined();
    expect(referenceRate("1600PT", "D1", "WB201", { year: 2020, month: 8 })).toBe("4.00");
    expect(referenceRate("1600PT", "D1", "WB201", { year: 2020, month: 9 })).toBeUndefined();
    expect(referenceRate("1600PT", "D1", "WB201", { year: 2020, month: 10 })).toBeUndefined();
  });

  it("uses the SAWT filing period for rates that change over time", () => {
    expect(sawtReferenceRate("WI650", { year: 2018, month: 12 })).toBe("25.00");
    expect(sawtReferenceRate("WI650", { year: 2026, month: 12 })).toBe("15.00");
    expect(sawtReferenceRate("WB080", { year: 2023, month: 6 })).toBe("1.00");
    expect(sawtReferenceRate("WB080", { year: 2023, month: 7 })).toBe("3.00");
    expect(sawtReferenceRate("WC212", { year: 2020, month: 12 })).toBe("30.00");
    expect(sawtReferenceRate("WC212", { year: 2021, month: 1 })).toBe("25.00");
    expect(sawtReferenceRate("WC651", { year: 2026, month: 12 })).toBeUndefined();
    expect(sawtReferenceRate("WI240", { year: 2026, month: 12 })).toBeUndefined();
    expect(sawtReferenceRate("ZZ999", { year: 2026, month: 12 })).toBeUndefined();
  });

  it("offers reference rates only for supported form and schedule combinations", () => {
    expect(referenceRate("1601EQ", "D1", "WI010")).toBe("5.00");
    expect(referenceRate("1601EQ", "D2", "WI010")).toBeUndefined();
    expect(referenceRate("1601FQ", "D1", "WI010")).toBeUndefined();
    expect(referenceRate("1600VT", "D1", "WV010")).toBe("5.00");
    expect(referenceRate("1600VT", "D1", "WV080", { year: 2025, month: 5 })).toBeUndefined();
    expect(referenceRate("1600VT", "D1", "WV080", { year: 2025, month: 6 })).toBe("12.00");
    expect(referenceRate("1600VT", "D1", "WV110", { year: 2025, month: 4 })).toBeUndefined();
    expect(referenceRate("1600VT", "D1", "WV110", { year: 2025, month: 5 })).toBe("12.00");
    expect(referenceRate("1621", "D1", "")).toBe("6.00");
  });
});

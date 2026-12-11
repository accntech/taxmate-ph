import { describe, expect, it } from "vitest";
import { getFormDefinition } from "#lib/forms/index.ts";
import { calculateReturn, getReturnExportValues, validateReturnValues } from "#lib/forms/form-runtime.ts";

describe("withholding catalogue coverage", () => {
  it("makes each selectable packaged withholding revision available", () => {
    for (const code of [
      "0605",
      "0619E",
      "0619F",
      "1600",
      "1600PTv2018",
      "1600VTv2018",
      "1600WP",
      "1601C",
      "1601Cv2018",
      "1601E",
      "1601F",
      "1601FQ",
      "1602",
      "1602Qv2018",
      "1603",
      "1603Qv2018",
      "1604C",
      "1604CF",
      "1604E",
      "1604Ev2018",
      "1604F",
      "1606",
    ]) {
      expect(getFormDefinition(code), code).toBeDefined();
    }
  });
  it("does not expose inactive templates as selectable forms", () => {
    expect(getFormDefinition("0620")).toBeUndefined();
  });
  it("makes the January 2019 Form 1621 available for local preparation", () => {
    expect(getFormDefinition("1621")?.submission).toBe("local-only");
  });
});

describe("Form 1621", () => {
  const values = (fields: Record<string, string>) => Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [`frm1621:${key}`, value])
  );
  const quarter = values({ txtYear: "2025", optQuarter: "Q1", optWithheld: "Y", optAmend: "N" });

  it("totals rounded line tax, remittances and penalties from all schedule rows", () => {
    const input = { ...quarter, ...values({
      "__rows:estate-withdrawals": "6", txtWithdrawn1: "100.09", txtWithdrawn6: "0.09",
      txt14: "2.00", txt15: "1.00", txt16: "5.00", txt19: "1.00"
    }) };
    expect(calculateReturn("1621", input)).toMatchObject(values({
      txt13Base: "100.18", txt13Tax: "6.02", txt17: "3.00", txt18: "3.02", txt22: "1.00", txt23: "4.02"
    }));
    expect(calculateReturn("1621", { ...input, ...values({ optAmend: "Y" }) })).toMatchObject(values({
      txt17: "8.00", txt23: "-0.98"
    }));
  });

  it("preserves inactive draft entries and excludes them from the output", () => {
    const input = { ...quarter, ...values({ optWithheld: "N", txtWithdrawn1: "121.00", txt16: "7.00" }) };
    expect(calculateReturn("1621", input)).toMatchObject(values({ txtWithdrawn1: "121.00", txt13Tax: "0.00" }));
    expect(getReturnExportValues("1621", input)).not.toHaveProperty("frm1621:txtWithdrawn1");
    expect(getReturnExportValues("1621", input)).toMatchObject(values({ txt16: "0.00" }));
  });

  it("requires complete estate entries with withholding dates in the selected quarter", () => {
    const input = { ...quarter, ...values({ txtEstateName1: "ESTATE OF SAMPLE", dateWithheld1: "2025-04-01" }) };
    const errors = validateReturnValues("1621", input);
    for (const field of ["txtEstateTin1", "dateOfDeath1", "txtWithdrawn1", "dateWithheld1"]) {
      expect(errors[`frm1621:${field}`]).toBeTruthy();
    }
    expect(errors["frm1621:txtEstateName2"]).toBeUndefined();
    const completed = { ...input, ...values({
      txtEstateTin1: "001234563", dateOfDeath1: "2024-09-01", txtWithdrawn1: "100.00", dateWithheld1: "2025-03-31"
    }) };
    const completedErrors = validateReturnValues("1621", completed);
    expect(Object.keys(completedErrors).filter(key => /Estate|Death|Withdrawn|Withheld1/.test(key))).toEqual([]);
  });
});

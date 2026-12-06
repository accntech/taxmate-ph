import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Form, Workspace } from "../../src/lib/alphalist/lib/domain";

const forms: Form[] = JSON.parse(readFileSync(new URL("../../src/lib/alphalist/lib/catalog.json", import.meta.url), "utf8"));

function workspaceFor(formId: string): Workspace {
  const form = forms.find((form) => form.id === formId)!;
  return {
    version: 1,
    profiles: [{ id: "agent", name: "LAYOUT TEST", tin: "123456789", branch: "0000", rdo: "039", classification: "N", address: "", signatory: "", phone: "", firstName: "", lastName: "", middleName: "" }],
    filings: [{ id: "filing", profileId: "agent", form: formId, year: 2026, month: 12, amended: false, ...(formId === "SAWT" ? { sawtReturn: "1701Q" as const } : {}) }],
    entries: form.schedules.map((schedule) => ({
      id: schedule.id, filingId: "filing", schedule: schedule.id,
      values: {
        ...Object.fromEntries(schedule.fields.map((field, index) => [field.key,
          field.type === "amount" ? `${index + 1}.25` : field.type === "date" ? "2026-01-01" : `TEST ${index}`,
        ])),
        tin: "987654321", branch_code: "0000", registered_name: `TEST ${schedule.id}`,
        last_name: "SAMPLE", first_name: "ANA", atc_code: "WI010",
      },
    })),
    recipients: [],
  };
}

for (const form of forms) {
  test(`${form.id}: every schedule keeps its fields and values through grouped editing`, async ({ page }, info) => {
    const workspace = workspaceFor(form.id);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspace);
    await page.goto("/alphalist");
    await page.getByRole("button", { name: new RegExp(`${form.id} `) }).first().click();
    const dialog = page.getByRole("dialog");
    for (const schedule of form.schedules) {
      const original = workspace.entries.find((entry) => entry.schedule === schedule.id)!;
      await page.getByRole("button", { name: `Edit TEST ${schedule.id}`, exact: true }).click();
      await expect(dialog.locator("input[name]")).toHaveCount(schedule.fields.length);
      for (const field of schedule.fields) {
        await expect(dialog.locator(`input[name="${field.key}"]`)).toHaveValue(original.values[field.key]);
      }
      // Each named section starts its own grid; identity never shares a row with amounts.
      await expect(dialog.locator("section").first().locator('input[name="tin"]')).toHaveCount(1);
      await expect(dialog.locator("section").first().locator('input[inputmode="decimal"]')).toHaveCount(0);
      if (form.id === "1604C") {
        const nonTaxable = dialog.getByRole("group", { name: "Non-taxable compensation", exact: true });
        const taxable = dialog.getByRole("group", { name: "Taxable compensation", exact: true });
        const otherItems = dialog.getByRole("group", { name: "Other items", exact: true });
        await expect(nonTaxable.locator('input[name="pres_nontax_13th_month"]')).toHaveCount(1);
        await expect(nonTaxable.locator('input[name="pres_taxable_13th_month"]')).toHaveCount(0);
        await expect(taxable.locator('input[name="pres_taxable_13th_month"]')).toHaveCount(1);
        await expect(nonTaxable).toHaveAttribute("open", "");
        await expect(taxable.locator('input[name="pres_taxable_13th_month"]')).toBeHidden();
        await expect(otherItems.locator('input[name="tax_due"]')).toBeHidden();
        await taxable.locator("summary").press("Enter");
        await expect(taxable.locator('input[name="pres_taxable_13th_month"]')).toBeVisible();
        await expect(nonTaxable).toHaveAttribute("open", "");
        await taxable.locator('input[name="pres_taxable_13th_month"]').fill("12345.67");
        await taxable.locator("summary").press("Space");
        await taxable.locator("summary").click();
        await expect(taxable.locator('input[name="pres_taxable_13th_month"]')).toHaveValue("12345.67");
        await taxable.locator('input[name="pres_taxable_13th_month"]').fill(original.values.pres_taxable_13th_month);
        await taxable.locator("summary").click();
        await nonTaxable.locator("summary").click();
        await otherItems.locator("summary").click();
        await expect(otherItems.locator('input[name="tax_due"]')).toBeVisible();
        await otherItems.locator("summary").click();
        await nonTaxable.locator("summary").scrollIntoViewIfNeeded();
      }
      if (form.id === "1604F" && schedule.id === "D6") {
        await expect(dialog.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
        await expect(dialog.locator("details input[name=tax_rate]")).toHaveCount(1);
      }
      if (form.id === "1621") {
        await expect(dialog.getByRole("region", { name: "Estate details" }).locator('input[name="date_death"]')).toHaveCount(1);
      }
      await page.screenshot({ path: info.outputPath(`entry-layout-${form.id}-${schedule.id}.png`) });
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      // Saved values in originally hidden controls remain intact even when collapsed.
      for (const details of await dialog.locator("details[open]").all()) await details.locator("summary").click();
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await expect(dialog).not.toBeVisible();
      const saved = await page.evaluate((id) => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries.find((entry: { id: string }) => entry.id === id), original.id);
      expect(saved.values).toEqual(original.values);
    }
    await page.getByRole("button", { name: "Add record", exact: true }).first().click();
    for (const schedule of form.schedules) {
      await dialog.getByRole("combobox", { name: "Schedule", exact: true }).selectOption(schedule.id);
      await expect(dialog.locator("input[name]")).toHaveCount(schedule.fields.length);
    }
    expect(errors).toEqual([]);
  });
}

test("compensation calculations still populate separated employer totals", async ({ page }) => {
  const workspace = workspaceFor("1604C");
  workspace.entries[0].values = { tin: "987654321", branch_code: "0000", last_name: "SAMPLE", first_name: "ANA", registered_name: "TEST D1", pres_nontax_13th_month: "17400.00", pres_nontax_sss_gsis_oth_cont: "9800.00", tax_basic_sal: "200000.00" };
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspace);
  await page.goto("/alphalist");
  await page.getByRole("button", { name: /1604C / }).first().click();
  await page.getByRole("button", { name: "Edit TEST D1", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Calculate compensation totals" }).click();
  await expect(dialog.locator('input[name="pres_total_nontax_comp_income"]')).toHaveValue("27200.00");
  await expect(dialog.locator('input[name="pres_total_comp"]')).toHaveValue("200000.00");
  await expect(dialog.locator('input[name="pres_nontax_gross_comp_income"]')).toHaveValue("227200.00");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Edit TEST D1", exact: true }).click();
  await expect(dialog.locator('input[name="pres_total_nontax_comp_income"]')).toHaveValue("27200.00");
});

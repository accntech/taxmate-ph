import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Form, Workspace } from "../../src/lib/alphalist/lib/domain";

const forms: Form[] = JSON.parse(readFileSync(new URL("../../src/lib/alphalist/lib/catalog.json", import.meta.url), "utf8"));

function recipientActions(page: Page, name: string) {
  return page.getByRole("button", { name: `More actions for ${name}`, exact: true });
}

async function editRecipient(page: Page, name: string) {
  await recipientActions(page, name).click();
  await page.getByRole("menuitem", { name: `Edit ${name}`, exact: true }).click();
}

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

test("mobile header Back returns to the filtered filing with no inline duplicate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/new?group=QAP");
  const header = page.getByRole("banner", { name: "Mobile navigation" });
  const inlineBack = page.getByRole("button", { name: "Back to filing", exact: true });
  await expect(header.getByRole("link", { name: "Filing", exact: true })).toHaveAttribute("href", filing + "?group=QAP");
  await expect(inlineBack).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(inlineBack).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await header.getByRole("link", { name: "Filing", exact: true }).click();
  await expect(page).toHaveURL(filing + "?group=QAP");
  await page.goto("/alphalist/taxpayers/agent/filings");
  await expect(page.getByRole("heading", { name: "Filings", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "Alphalist", exact: true })).toHaveAttribute("href", "/alphalist");
});

for (const form of forms) {
  test(`${form.id}: every schedule keeps its fields and values through grouped editing`, async ({ page }, info) => {
    const workspace = workspaceFor(form.id);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspace);
    await page.goto("/alphalist/filings/filing");
    const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
    for (const schedule of form.schedules) {
      const original = workspace.entries.find((entry) => entry.schedule === schedule.id)!;
      await editRecipient(page, `TEST ${schedule.id}`);
      await expect(editor.locator("input[name]")).toHaveCount(schedule.fields.length);
      for (const field of schedule.fields) {
        await expect(editor.locator(`input[name="${field.key}"]`)).toHaveValue(original.values[field.key]);
      }
      // Each named section starts its own grid; identity never shares a row with amounts.
      await expect(editor.locator("section").first().locator('input[name="tin"]')).toHaveCount(1);
      await expect(editor.locator("section").first().locator('input[inputmode="decimal"]')).toHaveCount(0);
      if (form.id === "1604C") {
        const nonTaxable = editor.getByRole("group", { name: "Non-taxable compensation", exact: true });
        const taxable = editor.getByRole("group", { name: "Taxable compensation", exact: true });
        const otherItems = editor.getByRole("group", { name: "Other items", exact: true });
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
        await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
        await expect(editor.locator("details input[name=tax_rate]")).toHaveCount(1);
      }
      if (form.id === "1621") {
        await expect(editor.getByRole("region", { name: "Estate details" }).locator('input[name="date_death"]')).toHaveCount(1);
      }
      await page.screenshot({ path: info.outputPath(`entry-layout-${form.id}-${schedule.id}.png`) });
      expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      // Saved values in originally hidden controls remain intact even when collapsed.
      for (const details of await editor.locator("details[open]").all()) await details.locator("summary").click();
      await editor.getByRole("button", { name: "Save", exact: true }).click();
      await expect(editor).not.toBeVisible();
      const saved = await page.evaluate((id) => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries.find((entry: { id: string }) => entry.id === id), original.id);
      expect(saved.values).toEqual(original.values);
    }
    await page.getByRole("link", { name: "Add record", exact: true }).first().click();
    for (const schedule of form.schedules) {
      await editor.getByRole("combobox", { name: "Schedule", exact: true }).selectOption(schedule.id);
      await expect(editor.locator("input[name]")).toHaveCount(schedule.fields.length);
    }
    expect(errors).toEqual([]);
  });
}

test("compensation calculations still populate separated employer totals", async ({ page }) => {
  const workspace = workspaceFor("1604C");
  workspace.entries[0].values = { tin: "987654321", branch_code: "0000", last_name: "SAMPLE", first_name: "ANA", registered_name: "TEST D1", pres_nontax_13th_month: "17400.00", pres_nontax_sss_gsis_oth_cont: "9800.00", tax_basic_sal: "200000.00" };
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspace);
  await page.goto("/alphalist/filings/filing");
  await editRecipient(page, "TEST D1");
  const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
  await editor.getByRole("button", { name: "Calculate compensation totals" }).click();
  await expect(editor.locator('input[name="pres_total_nontax_comp_income"]')).toHaveValue("27200.00");
  await expect(editor.locator('input[name="pres_total_comp"]')).toHaveValue("200000.00");
  await expect(editor.locator('input[name="pres_nontax_gross_comp_income"]')).toHaveValue("227200.00");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).not.toBeVisible();
  await editRecipient(page, "TEST D1");
  await expect(editor.locator('input[name="pres_total_nontax_comp_income"]')).toHaveValue("27200.00");
});

test("Alphalist filing menu archives, restores and deletes only the selected filing", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  workspace.filings.push({ ...workspace.filings[0], id: "other-filing", year: 2025 });
  await page.addInitScript(data => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  await page.goto("/alphalist/filings");
  const selected = page.getByRole("button", { name: /^More actions for 1604C.*2026/ });
  const other = page.getByRole("button", { name: /^More actions for 1604C.*2025/ });
  await expect(selected).toBeVisible({ timeout: 15_000 });
  await selected.click();
  await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
  const archive = page.getByRole("dialog", { name: "Archive filing?" });
  await expect(archive).toContainText("1604C · 2026");
  await archive.getByRole("button", { name: "Archive filing", exact: true }).click();
  await expect(selected).toBeFocused();
  await expect(page.getByRole("row").filter({ has: selected })).toContainText("Archived");
  await expect(page.getByRole("row").filter({ has: other })).toContainText("Original");
  await page.reload();
  await selected.click();
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["View", "Restore", "Delete"]);
  await page.screenshot({ path: info.outputPath("alphalist-archived-filing-menu.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: /^1604C.* for 2026 · Archived/ }).click();
  await expect(page).toHaveURL("/alphalist/filings/filing");
  await expect(page.getByText("This archived filing is read-only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export DAT", exact: true })).toBeEnabled();
  await expect(page.getByRole("link", { name: "Add record", exact: true })).toHaveCount(0);
  await page.goto("/alphalist/filings/filing/records/D1/edit");
  await expect(page.getByRole("heading", { name: "This filing is archived" })).toBeVisible();
  await page.goto("/alphalist/filings");
  await selected.click();
  await page.getByRole("menuitem", { name: "Restore", exact: true }).click();
  await expect(page.getByRole("row").filter({ has: selected })).toContainText("Original");
  await selected.click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const deletion = page.getByRole("dialog", { name: "Delete filing?" });
  await expect(deletion).toContainText("1604C · 2026");
  await deletion.getByRole("button", { name: "Delete permanently", exact: true }).click();
  await expect(selected).toHaveCount(0);
  await expect(other).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!));
  expect(saved.filings.map((item: { id: string }) => item.id)).toEqual(["other-filing"]);
  expect(saved.entries).toEqual([]);
});

test("Alphalist record routes survive reload and return to their filing", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1"))
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: "LAYOUT TEST", exact: true }).click();
  await expect(page).toHaveURL(/\/alphalist\/taxpayers\/agent\/filings$/);
  await expect(page.getByRole("columnheader", { name: "Actions", exact: true })).toHaveText("");
  const filingActions = page.getByRole("button", { name: /^More actions for 1604C/ });
  await expect(filingActions.locator("svg").locator("..")).toHaveCSS("rotate", "90deg");
  await filingActions.press("ArrowDown");
  const openFiling = page.getByRole("menuitem", { name: /^Open 1604C/ });
  await expect(openFiling).toBeFocused();
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Open", "Archive", "Delete"]);
  await page.screenshot({ path: info.outputPath("alphalist-filing-actions.png"), animations: "disabled" });
  await openFiling.click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await editRecipient(page, "TEST D1");
  const editor = page.getByRole("form", { name: "Edit record" });
  await expect(page).toHaveURL(/\/filings\/filing\/records\/D1\/edit$/);
  await expect(page.getByRole("heading", { name: "Edit record", exact: true })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(editor.getByLabel("TIN", { exact: true })).toHaveValue("987654321");
  await editor.getByLabel("TIN", { exact: true }).fill("999999999");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await expect(recipientActions(page, "TEST D1")).toBeFocused();
  await editRecipient(page, "TEST D1");
  await expect(editor.getByLabel("TIN", { exact: true })).toHaveValue("987654321");
  await page.goBack();
  await expect(recipientActions(page, "TEST D1")).toBeVisible();
  await page.goForward();
  await expect(editor.getByLabel("TIN", { exact: true })).toHaveValue("987654321");
  await page.goto("/alphalist/taxpayers/agent/filings/filing/records/missing/edit");
  await expect(page.getByRole("heading", { name: "Record not found" })).toBeVisible();
  await expect(editor).toHaveCount(0);
});

test("a failed Alphalist save keeps the record page and draft available for retry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript((workspace) => {
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace));
    const setItem = Storage.prototype.setItem;
    let rejectNextSave = true;
    Storage.prototype.setItem = function (key, value) {
      if (key === "taxmate.alphalist.v1" && rejectNextSave) {
        rejectNextSave = false;
        throw new Error("Test write rejected");
      }
      setItem.call(this, key, value);
    };
  }, workspaceFor("1601EQ"));
  await page.goto("/alphalist/filings/filing/records/D1/edit");
  const editor = page.getByRole("form", { name: "Edit record" });
  await editor.getByLabel("Registered name", { exact: true }).fill("RETRY SERVICES");
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await save.click();
  const alert = editor.getByRole("alert");
  await expect(alert).toHaveText("Test write rejected");
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  expect((await alert.boundingBox())!.y + (await alert.boundingBox())!.height)
    .toBeLessThanOrEqual((await editor.locator("footer").boundingBox())!.y);
  await expect(page).toHaveURL(/\/records\/D1\/edit$/);
  await expect(editor.getByLabel("Registered name", { exact: true })).toHaveValue("RETRY SERVICES");
  await save.click();
  await expect(page).toHaveURL(/\/alphalist\/filings\/filing$/);
  await expect(page.getByRole("button", { name: "More actions for RETRY SERVICES", exact: true })).toBeFocused();
});

test("filing navigation and deletion preserve the withholding agent and branch", async ({ page }) => {
  const workspace = workspaceFor("1601EQ");
  workspace.profiles[0].branch = "0004";
  workspace.profiles.push({ ...workspace.profiles[0], id: "other-agent", branch: "0005" });
  workspace.filings.push({ ...workspace.filings[0], id: "other-filing", profileId: "other-agent" });
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
      localStorage.setItem("taxmate.taxpayer-profiles.v1", JSON.stringify(data.profiles.map(profile => ({
        id: profile.id,
        taxpayerName: profile.name,
        taxpayerClassification: profile.classification,
        tin1: profile.tin.slice(0, 3),
        tin2: profile.tin.slice(3, 6),
        tin3: profile.tin.slice(6),
        branchCode: profile.branch.padStart(5, "0"),
        rdoCode: profile.rdo,
        address: "",
        address2: "",
        zipCode: "",
        contactNumber: "",
        category: "P",
        email: "",
      }))));
    }
  }, workspace);

  const list = "/alphalist/taxpayers/agent/filings";
  const detail = list + "/filing";
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  const taxpayerTin = breadcrumb.getByText("123-456-789-0004", { exact: true });
  const taxpayerLink = breadcrumb.getByRole("link", { name: "123-456-789-0004", exact: true });
  await page.goto(list);
  const openFiling = page.getByRole("link", { name: /^1601EQ.* for Q4 · Dec 2026 · Original$/ });
  await expect(page.getByRole("main").getByText("123-456-789-0004", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(taxpayerLink).toHaveAttribute("href", "/alphalist/taxpayers/agent");
  await openFiling.press("Enter");
  await expect(page).toHaveURL(detail);
  await expect(taxpayerTin).toBeVisible();
  await taxpayerLink.press("Enter");
  await expect(page).toHaveURL("/alphalist/taxpayers/agent");
  await expect(page.getByRole("region", { name: "Registration" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit profile" })).toHaveAttribute("href", "/alphalist/taxpayers/agent/edit");
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Taxpayer details");
  await expect(taxpayerLink).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("main").getByText("123-456-789-0004", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to filings" })).toHaveAttribute("href", list);
  await expect(breadcrumb.getByRole("link", { name: "Filings", exact: true })).toHaveAttribute("href", list);
  await page.reload();
  await breadcrumb.getByRole("link", { name: "Filings", exact: true }).click();
  await expect(page).toHaveURL(list);
  await openFiling.click();

  await editRecipient(page, "TEST D1");
  await expect(taxpayerTin).toBeVisible();
  await expect(breadcrumb.getByRole("link", { name: "Filing", exact: true })).toHaveAttribute("href", detail);
  await breadcrumb.getByRole("link", { name: "Filing", exact: true }).click();
  await expect(recipientActions(page, "TEST D1")).toBeFocused();

  await page.goto(list + "/other-filing");
  await expect(page.getByRole("heading", { name: "Filing not found" })).toBeVisible();
  await expect(taxpayerTin).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Add record" })).toHaveCount(0);
  await page.goto("/alphalist/taxpayers/other-agent/filings/other-filing/records/D1/edit");
  await expect(page.getByRole("heading", { name: "Record not found" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Edit record" })).toHaveCount(0);

  await page.goto(detail);
  await page.getByRole("button", { name: "More filing actions" }).click();
  await page.getByRole("menuitem", { name: "Delete filing" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete filing?" });
  await expect(dialog.getByText(/deletes every record in this filing/)).toBeVisible();
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(list);
  await expect(page.getByText("No saved filings")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No saved filings")).toBeVisible();
  await page.goto("/alphalist/taxpayers/other-agent/filings/other-filing");
  await expect(page.getByRole("link", { name: "Add record" })).toBeVisible();
  await expect(breadcrumb.getByText("123-456-789-0005", { exact: true })).toBeVisible();
  await page.goto("/alphalist/filings/other-filing");
  await breadcrumb.getByRole("link", { name: "123-456-789-0005", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/other-agent");
  await expect(page.getByRole("main").getByRole("definition").filter({ hasText: /^00005$/ })).toBeVisible();
});

test("deleting the last filing for an unlinked withholding agent returns to the directory", async ({ page }) => {
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  await page.goto("/alphalist/taxpayers/agent/filings");
  await page.getByRole("button", { name: /^More actions for 1601EQ/ }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
});

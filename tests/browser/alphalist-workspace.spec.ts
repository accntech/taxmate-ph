import { test, expect } from "@playwright/test";
test("agent, filing, records, exports and reload work at desktop and mobile sizes", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/alphalist");
  await expect(
    page.getByRole("heading", { name: "Alphalist", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.screenshot({
    path: info.outputPath("alphalist-directory.png"),
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "New taxpayer", exact: true })
    .click();
  const profile = page.getByRole("form", { name: "Taxpayer profile" });
  await expect(profile.getByRole("heading", { name: "New taxpayer", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("New taxpayer");
  const editor = page.getByRole("form", { name: /^(Create a filing|Add record|Edit record)$/ });
  const modal = page.getByRole("dialog");
  const saveProfile = profile.getByRole("button", { name: "Save profile", exact: true });
  const taxpayerName = profile.getByRole("textbox", { name: "Taxpayer name", exact: true });
  await saveProfile.click();
  await expect(taxpayerName).toBeFocused();
  await taxpayerName.fill("TEST COMPANY");
  await profile.getByRole("textbox", { name: "TIN and branch code", exact: true }).fill("99900111100000");
  await profile.getByLabel("RDO code").fill("039");
  await profile.getByLabel("Email", { exact: true }).fill("taxpayer@example.test");
  await profile.getByLabel("Authorized representative / signatory", { exact: true }).fill("TEST SIGNATORY");
  await saveProfile.click();
  await expect(page).toHaveURL("/alphalist");
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "TEST COMPANY" });
  await expect(row.getByText("taxpayer@example.test")).toBeVisible();
  await row.getByRole("button", { name: "More actions for TEST COMPANY", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Edit profile for TEST COMPANY/ }).click();
  await expect(profile.getByRole("heading", { name: "Edit taxpayer", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Edit taxpayer");
  await expect(profile.getByLabel("Authorized representative / signatory", { exact: true })).toHaveValue("TEST SIGNATORY");
  await profile.getByLabel("Email", { exact: true }).fill("cancelled@example.test");
  await profile.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(row.getByText("taxpayer@example.test")).toBeVisible();
  await page.getByRole("link", { name: "TEST COMPANY", exact: true }).click();
  await page.getByRole("link", { name: "New filing", exact: true }).click();
  await editor
    .getByRole("combobox", { name: "Quarter", exact: true })
    .click();
  await page.getByRole("option", { name: "Q1", exact: true }).click();
  await editor
    .getByRole("button", { name: "Create filing", exact: true })
    .click();
  await expect(editor).not.toBeVisible();
  await page
    .getByRole("link", { name: "Add record", exact: true })
    .first()
    .click();
  await editor
    .getByLabel("Registered name", { exact: true })
    .fill("TEST SERVICES");
  await editor.getByLabel("TIN", { exact: true }).fill("999002222");
  await editor.getByLabel("ATC", { exact: true }).fill("WI010");
  await editor.getByLabel("Income payment", { exact: true }).fill("10000");
  await editor.getByLabel("Tax rate (%)", { exact: true }).fill("2");
  await editor.getByRole("button", { name: "Calculate withholding" }).click();
  await expect(
    editor.getByLabel("Actual tax withheld", { exact: true }),
  ).toHaveValue("200.00");
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(editor).not.toBeVisible();
  await expect(
    page.getByRole("link", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("link", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  const ledger = page.getByRole("region", { name: "Recipient records table" });
  expect(await ledger.evaluate((region) => region.scrollWidth <= region.clientWidth)).toBe(true);
  const recipientActions = ledger.getByRole("button", { name: "More actions for TEST SERVICES", exact: true });
  await recipientActions.click();
  await expect(page.getByRole("menuitem", { name: "Edit TEST SERVICES", exact: true })).toBeVisible();
  await page.screenshot({
    path: info.outputPath("alphalist-recipient-actions.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export DAT", exact: true }).click();
  const download = await downloadPromise;
  await download.saveAs(info.outputPath("alphalist-test.dat"));
  expect(download.suggestedFilename()).toBe("99900111100000320261601EQ.dat");
  await page.getByRole("button", { name: "More filing actions" }).click();
  await page.getByRole("menuitem", { name: "BIR return PDF", exact: true }).click();
  const pdfDownload = page.waitForEvent("download");
  const savePdf = modal.getByRole("button", { name: "Save return PDF", exact: true });
  await expect(savePdf).toHaveAttribute("data-button-variant", "accent");
  await savePdf.click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toMatch(/^BIR-1601-EQ-.*\.pdf$/);
  await pdf.saveAs(info.outputPath("alphalist-return.pdf"));
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "More actions for TEST SERVICES", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Edit TEST SERVICES", exact: true })
    .click();
  await editor.getByLabel("Income payment", { exact: true }).fill("20000");
  await editor.getByRole("button", { name: "Calculate withholding" }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).not.toBeVisible();
  await page
    .getByRole("button", { name: "More actions for TEST SERVICES", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Delete TEST SERVICES", exact: true })
    .click();
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Filing totals" })).toBeInViewport();
  await expect(page.getByRole("link", { name: "TEST SERVICES", exact: true })).toBeInViewport();
  await page.screenshot({ path: info.outputPath("alphalist-filing-narrow.png"), fullPage: true });
  const files = page.getByRole("button", { name: "Record files" });
  await files.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Import Excel" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Import CSV" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Import Excel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(files).toBeFocused();
  await recipientActions.click();
  await page.getByRole("menuitem", { name: "Edit TEST SERVICES", exact: true }).click();
  await expect(editor.getByLabel("Registered name", { exact: true })).toBeVisible();
  const calculate = editor.getByRole("button", { name: "Calculate withholding" });
  const reference = editor.getByRole("button", { name: /^Use BIR rate/ });
  await calculate.scrollIntoViewIfNeeded();
  expect(await calculate.evaluate((button) => {
    const panel = button.closest(".calculation")!.getBoundingClientRect();
    const bounds = button.getBoundingClientRect();
    return bounds.left >= panel.left && bounds.right <= panel.right;
  })).toBe(true);
  await expect(reference).toBeVisible();
  const rate = editor.getByLabel("Tax rate (%)", { exact: true });
  await rate.press("Tab");
  const withheld = editor.getByLabel("Actual tax withheld", { exact: true });
  await expect(withheld).toBeFocused();
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeInViewport();
  expect((await withheld.boundingBox())!.y + (await withheld.boundingBox())!.height)
    .toBeLessThanOrEqual((await editor.locator("footer").boundingBox())!.y);
  await page.screenshot({ path: info.outputPath("alphalist-editor-narrow.png"), fullPage: true });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

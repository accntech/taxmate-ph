import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { CFB } from "xlsx";
import { seedFiledWithholdingReturn } from "./fixtures";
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
  const newTaxpayer = page.getByRole("link", { name: "New taxpayer", exact: true });
  const ctaAppearance = (element: HTMLElement) => {
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      color: style.color,
      height: style.height,
      radius: style.borderRadius,
      icon: element.querySelector("svg")?.innerHTML,
    };
  };
  const primaryCta = await newTaxpayer.evaluate(ctaAppearance);
  await newTaxpayer.click();
  const profile = page.getByRole("form", { name: "Taxpayer profile" });
  await expect(profile.getByRole("heading", { name: "New taxpayer", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("New taxpayer");
  const editor = page.getByRole("form", { name: /^(Add record|Edit record)$/ });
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
  await seedFiledWithholdingReturn(page, "999001111", "00000");
  await page.reload();
  await page.getByRole("link", { name: "TEST COMPANY", exact: true }).click();
  await page.getByRole("link", { name: /^1601EQ.*Mar 2026/ }).click();
  const addRecord = page.getByRole("link", { name: "Add record", exact: true }).first();
  await expect(addRecord).toHaveAttribute("data-button-variant", "accent");
  expect(await addRecord.evaluate(ctaAppearance)).toEqual(primaryCta);
  await expect(page.getByRole("button", { name: "Export DAT", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More filing actions", exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("alphalist-1601eq-filing.png"), animations: "disabled" });
  await addRecord.click();
  await editor
    .getByLabel("Registered name", { exact: true })
    .fill("TEST SERVICES");
  await editor.getByLabel("TIN / branch", { exact: true }).fill("999002222");
  await editor.getByRole("combobox", { name: "ATC", exact: true }).click();
  const atcSearch = page.getByPlaceholder("Search code or income");
  await atcSearch.fill("WI010");
  await atcSearch.press("Enter");
  await expect(editor.getByLabel("Tax rate (%)", { exact: true })).toHaveValue("5.00");
  await editor.getByLabel("Income payment", { exact: true }).fill("10000");
  await editor.getByLabel("Tax rate (%)", { exact: true }).fill("2");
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
  const generate = page.getByRole("button", { name: "Generate", exact: true });
  await generate.click();
  const generation = page.getByRole("dialog", { name: "Generate Alphalist files", exact: true });
  await expect(generation.getByRole("button")).toHaveCount(2);
  await expect(generation.getByRole("checkbox")).toHaveCount(7);
  await expect(generation.getByText("No monthly file", { exact: false })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("alphalist-generate-desktop.png") });
  const downloadPromise = page.waitForEvent("download");
  const downloadZip = generation.getByRole("button", { name: "Download ZIP", exact: true });
  await expect(downloadZip).toHaveAttribute("data-button-variant", "accent");
  await downloadZip.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("alphalist-1601EQ-9990011110000-2026-Q1.zip");
  await download.saveAs(info.outputPath("alphalist-test.zip"));
  const archive = CFB.read(await readFile(await download.path()), { type: "buffer" });
  expect(CFB.find(archive, "/99900111100000320261601EQ.dat")).toBeTruthy();
  const pdf = CFB.find(archive, "/BIR-1601-EQ-2026-Q1-9990011110000.pdf");
  expect(Buffer.from(pdf.content).subarray(0, 5).toString()).toBe("%PDF-");
  await expect(generation).toBeHidden();
  await page
    .getByRole("button", { name: "More actions for TEST SERVICES", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Edit TEST SERVICES", exact: true })
    .click();
  await editor.getByLabel("Income payment", { exact: true }).fill("20000");
  await expect(editor.getByLabel("Actual tax withheld", { exact: true })).toHaveValue("400.00");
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
  await expect(addRecord).toBeVisible();
  await expect(page.getByRole("button", { name: "Export DAT", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More filing actions", exact: true })).toHaveCount(0);
  const importer = page.getByRole("button", { name: "Import", exact: true });
  await importer.press("Enter");
  const importDialog = page.getByRole("dialog", { name: "Import records", exact: true });
  await expect(importDialog.getByRole("button", { name: "Choose .xlsx or .xls file" })).toBeVisible();
  await expect(importDialog.getByRole("button", { name: "Import CSV" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(importer).toBeFocused();
  await recipientActions.click();
  await page.getByRole("menuitem", { name: "Edit TEST SERVICES", exact: true }).click();
  await expect(editor.getByLabel("Registered name", { exact: true })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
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

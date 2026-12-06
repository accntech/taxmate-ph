import { test, expect } from "@playwright/test";
test("agent, filing, records, exports and reload work at desktop and mobile sizes", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/alphalist");
  await expect(
    page.getByRole("heading", { name: "Your filing workspace" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("alphalist-overview.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Add withholding agent", exact: true })
    .click();
  let modal = page.getByRole("dialog");
  await modal
    .getByLabel("Registered name", { exact: true })
    .fill("TEST COMPANY");
  await modal.getByLabel("TIN", { exact: true }).fill("999001111");
  await modal.getByLabel("RDO code").fill("039");
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page.getByRole("button", { name: "New filing", exact: true }).click();
  await modal
    .getByRole("combobox", { name: "Quarter", exact: true })
    .selectOption({ label: "Q1" });
  await modal
    .getByRole("button", { name: "Create filing", exact: true })
    .click();
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "Add record", exact: true })
    .first()
    .click();
  await modal
    .getByLabel("Registered name", { exact: true })
    .fill("TEST SERVICES");
  await modal.getByLabel("TIN", { exact: true }).fill("999002222");
  await modal.getByLabel("ATC", { exact: true }).fill("WI010");
  await modal.getByLabel("Income payment", { exact: true }).fill("10000");
  await modal.getByLabel("Tax rate (%)", { exact: true }).fill("2");
  await modal.getByRole("button", { name: "Calculate withholding" }).click();
  await expect(
    modal.getByLabel("Actual tax withheld", { exact: true }),
  ).toHaveValue("200.00");
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /1601EQ QAP/ }).click();
  await expect(
    page.getByRole("button", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("alphalist-filing.png"),
    fullPage: true,
  });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export DAT", exact: true }).click();
  const download = await downloadPromise;
  await download.saveAs(info.outputPath("alphalist-test.dat"));
  expect(download.suggestedFilename()).toBe("99900111100000320261601EQ.dat");
  await page.getByRole("button", { name: "BIR return PDF", exact: true }).click();
  const pdfDownload = page.waitForEvent("download");
  await modal.getByRole("button", { name: "Save return PDF", exact: true }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toMatch(/^BIR-1601-EQ-.*\.pdf$/);
  await pdf.saveAs(info.outputPath("alphalist-return.pdf"));
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "Edit TEST SERVICES", exact: true })
    .click();
  await modal.getByLabel("Income payment", { exact: true }).fill("20000");
  await modal.getByRole("button", { name: "Calculate withholding" }).click();
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "Delete TEST SERVICES", exact: true })
    .click();
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

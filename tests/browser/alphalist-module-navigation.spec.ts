import { expect, test } from "@playwright/test";

test("Alphalist directory has a single header action and no Backup & tools route", async ({ page }) => {
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("navigation", { name: "Alphalist navigation" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Import DBF", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New taxpayer", exact: true }))
    .toHaveAttribute("href", "/alphalist/taxpayers/new");
  await expect(page.getByRole("link", { name: "Backup & tools" })).toHaveCount(0);
  const response = await page.goto("/alphalist/tools");
  expect(response?.status()).toBe(404);
});

test("an unreadable Alphalist workspace offers Retry without backup controls", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("taxmate.alphalist.v1", "{invalid"));
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Your saved workspace needs attention" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore a backup" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("taxmate.alphalist.v1"))).toBe("{invalid");
});

for (const { width, colorScheme } of [
  { width: 1440, colorScheme: "light" },
  { width: 390, colorScheme: "dark" },
] as const) {
  test(`Alphalist uses the shared taxpayer layout at ${width}px in ${colorScheme} mode`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ colorScheme });
    const form = page.getByRole("form", { name: "Taxpayer profile", exact: true });
    const name = form.getByRole("textbox", { name: "Taxpayer name", exact: true });
    const actions = form.locator('footer[aria-label="Taxpayer actions"]');
    const measure = async () => {
      await expect(actions.getByRole("button", { name: "Save profile", exact: true })).toBeVisible();
      return {
        formWidth: (await form.boundingBox())!.width,
        nameWidth: (await name.boundingBox())!.width,
        background: await form.evaluate(element => getComputedStyle(element).backgroundColor)
      };
    };

    await page.goto("/vat-relief/taxpayers/new");
    const vatReliefLayout = await measure();
    await page.goto("/ebirforms/taxpayers/new");
    expect(await measure()).toEqual(vatReliefLayout);
    await page.goto("/alphalist");
    await page.getByRole("link", { name: "New taxpayer", exact: true }).click();
    expect(await measure()).toEqual(vatReliefLayout);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await page.screenshot({ path: info.outputPath("alphalist-new-taxpayer.png"), fullPage: true });

    await name.fill("CANCELLED TAXPAYER");
    await form.getByLabel("Authorized representative / signatory", { exact: true }).fill("CANCELLED SIGNATORY");
    await actions.getByRole("link", { name: "Cancel", exact: true }).click();
    await expect(page).toHaveURL("/alphalist");
    await expect(page.getByText("CANCELLED TAXPAYER", { exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: "New taxpayer", exact: true }).click();
    await expect(name).toHaveValue("");
    await expect(form.getByLabel("Authorized representative / signatory", { exact: true })).toHaveValue("");
  });
}

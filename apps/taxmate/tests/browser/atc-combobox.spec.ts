import { expect, test, type Page } from '@playwright/test';
import { formPath, seedWorkspace } from './fixtures';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

function atcPopup(page: Page) {
 return page.locator('[popover="manual"]:not(dialog)').filter({
  has: page.getByPlaceholder('Search code or income', { exact: true })
 });
}

for (const width of [1440, 390]) {
 test(`ATC combobox searches and selects at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 960 });
  await seedWorkspace(page);
  await page.goto(formPath);
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  const row = page.getByRole('group', { name: 'ATC row 1', exact: true });
  const atc = row.getByRole('combobox', { name: 'ATC', exact: true });
  await expect(atc).toHaveText('WI120');
  await expect(atc).toBeFocused();
  await atc.press('Enter');
  const search = page.getByPlaceholder('Search code or income', { exact: true });
  await expect(search).toBeFocused();
  await search.fill('WI01');
  await expect(page.getByRole('option', { name: /WI010/ })).toContainText('5%');
  await expect(page.getByRole('option', { name: /WI011/ })).toContainText('10%');
  const popup = atcPopup(page);
  await expect(popup).toHaveCSS('opacity', '1');
  const triggerBounds = (await atc.boundingBox())!;
  const popupBounds = (await popup.boundingBox())!;
  expect(Math.abs(popupBounds.width - triggerBounds.width)).toBeLessThan(1);
  expect(Math.abs(popupBounds.x - triggerBounds.x)).toBeLessThan(1);
  const first = page.getByRole('option', { name: /^WI010 / });
  const second = page.getByRole('option', { name: /^WI011 / });
  await expect(atc.getByText('WI120')).toHaveCSS('font-family', /\bmonospace$/);
  await expect(first.getByText('WI010', { exact: true })).toHaveCSS('font-family', /\bmonospace$/);
  await expect(first.getByText('5%', { exact: true })).toHaveCSS('font-family', /\bmonospace$/);
  const description = first.getByText(/^PROFESSIONAL/);
  await expect(description).not.toHaveCSS('font-family', /\bmonospace$/);
  await expect.poll(() => description.evaluate(element => {
   const bounds = element.getBoundingClientRect();
   const row = element.closest('[role="option"]')!.getBoundingClientRect();
   return bounds.height > Number.parseFloat(getComputedStyle(element).lineHeight) + 1 &&
    bounds.bottom <= row.bottom && element.scrollWidth <= element.clientWidth + 1;
  })).toBe(true);
  await expect.poll(async () => (await second.boundingBox())!.y - await first.evaluate(element => element.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(-1);
  await search.fill('WI010');
  const option = page.getByRole('option', { name: /WI010/ });
  await expect(option).toBeVisible();
  await expect(option.locator('mark')).toHaveText('WI010');
  await search.press('Enter');
  await expect(atc).toHaveText('WI010');
  await expect(row.getByLabel('Rate (%)', { exact: true })).toHaveText('5.00%');
  await expect(row.getByLabel('Tax withheld', { exact: true })).toHaveText('₱5,000.00');
  await atc.press('Enter');
  await search.fill('cntrctrs');
  const contractor = page.getByRole('option', { name: /WI120/ });
  await expect(contractor).toBeVisible();
  await expect.poll(async () => (await contractor.locator('mark').allTextContents()).join('')).toBe('CNTRCTRS');
  await expect(popup).toHaveCSS('opacity', '1');
  await page.screenshot({ path: testInfo.outputPath('atc-fuzzy-description.png'), fullPage: true });
  await search.fill('w120');
  await expect(contractor).toBeVisible();
  await expect(contractor.locator('mark')).toHaveText(['W', '120']);
  await page.screenshot({ path: testInfo.outputPath('atc-fuzzy-code.png'), fullPage: true });
  await page.getByRole('option', { name: /WI120/ }).click();
  await expect(atc).toHaveText('WI120');
  await atc.click();
  await search.fill('no-such-income-xyz');
  await expect(page.getByText('No matching ATCs.', { exact: true })).toBeVisible();
  await search.press('Escape');
  await expect(atc).toBeFocused();
  await expect(atc).toHaveText('WI120');
  await atc.click();
  await search.press('Tab');
  await expect(atc).toHaveAttribute('aria-expanded', 'false');
  await expect(row.locator('[id="frm1601EQ:txtTaxBase13"]')).toBeFocused();
  await atc.click();
  await search.press('Shift+Tab');
  await expect(atc).toHaveAttribute('aria-expanded', 'false');
  await atc.click();
  await search.fill('WI010');
  await expect(popup).toHaveCSS('opacity', '1');
  await page.screenshot({ path: testInfo.outputPath('atc-combobox.png'), fullPage: true });
  const bounds = await option.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
 });
}

 test('a narrow drawer ATC popup wraps options and supports keyboard selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedWorkspace(page, 'dark');
  await page.goto(formPath);
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  const trigger = page.getByRole('dialog').getByRole('combobox', { name: 'ATC', exact: true });
  await trigger.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await trigger.click();
  const search = page.getByPlaceholder('Search code or income', { exact: true });
  await expect(search).toBeFocused();
  await search.fill('WI01');
  const popup = atcPopup(page);
  await expect(popup).toHaveCSS('opacity', '1');
  const triggerBounds = (await trigger.boundingBox())!;
  const popupBounds = (await popup.boundingBox())!;
  expect(Math.abs(popupBounds.width - triggerBounds.width)).toBeLessThan(1);
  expect(popupBounds.x).toBeGreaterThanOrEqual(0);
  expect(popupBounds.x + popupBounds.width).toBeLessThanOrEqual(390);
  const first = page.getByRole('option', { name: /^WI010 / });
  await expect.poll(() => first.getByText(/^PROFESSIONAL/).evaluate(element => {
   const bounds = element.getBoundingClientRect();
   return bounds.height > Number.parseFloat(getComputedStyle(element).lineHeight) && element.scrollWidth <= element.clientWidth + 1;
  })).toBe(true);
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(trigger).toHaveText('WI011');
  await expect(trigger).toBeFocused();
 });

 test('ATC popup stays inside a short window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 400 });
  await seedWorkspace(page);
  await page.goto(formPath);
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await page.getByRole('combobox', { name: 'ATC', exact: true }).click();
  const popup = atcPopup(page);
  await expect(popup).toBeVisible();
  const bounds = await popup.boundingBox();
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(400);
  await page.getByPlaceholder('Search code or income', { exact: true }).fill('ZZ999');
  await expect(page.getByRole('option', { name: 'Use ATC "ZZ999"', exact: true })).toBeVisible();
  const customBounds = await popup.boundingBox();
  expect(customBounds!.y + customBounds!.height).toBeLessThanOrEqual(400);
 });

 test('ATC percentages follow the return year', async ({ page }) => {
  await seedWorkspace(page);
  await page.goto(formPath);
  const year = page.getByRole('textbox', { name: 'Year', exact: true });
  const atc = page.getByRole('combobox', { name: 'ATC', exact: true });
  const search = page.getByPlaceholder('Search code or income', { exact: true });
  await year.fill('2018');
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await atc.click();
  await search.fill('WI650');
  await expect(page.getByRole('option', { name: /WI650/ })).toContainText('25%');
  await search.press('Enter');
  await expect(page.getByLabel('Rate (%)', { exact: true })).toHaveText('25.00%');
  await page.getByRole('dialog').getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await year.fill('2026');
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await atc.click();
  await search.fill('WI650');
  await expect(page.getByRole('option', { name: /WI650/ })).toContainText('15%');
  await search.press('Escape');
  await expect(page.getByLabel('Rate (%)', { exact: true })).toHaveText('15.00%');
 });

 test('ATC creation is unavailable for empty or whitespace-only searches', async ({ page }) => {
  await seedWorkspace(page);
  await page.goto(formPath);
  await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  const atc = page.getByRole('combobox', { name: 'ATC', exact: true });
  await atc.click();
  const search = page.getByPlaceholder('Search code or income', { exact: true });
  await expect(page.getByRole('option', { name: /^Use ATC/ })).toHaveCount(0);
  await search.fill('   ');
  await expect(page.getByRole('option', { name: /^Use ATC/ })).toHaveCount(0);
  await search.press('Escape');
  await expect(atc).toHaveText('WI120');
  await atc.click();
  await search.fill('zz999');
  await page.getByRole('option', { name: 'Use ATC "zz999"', exact: true }).click();
  await expect(atc).toHaveText('ZZ999');
 });

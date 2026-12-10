import { expect, test, type Locator, type Page } from '@playwright/test';
import { getWithholdingDefinition, withholdingDefinitions } from '../../src/lib/forms/withholding/withholding-definitions';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

const atcForms = withholdingDefinitions.filter(definition => [
 ...definition.sections.flatMap(section => section.fields),
 ...definition.schedules.flatMap(schedule => schedule.rows.flatMap(row => row.fields))
].some(field => !field.readonly && /^(?:\d+\s+)?ATC$/.test(field.label)));

async function openScheduleEditor(page: Page, title: string) {
 const summary = page.locator('summary').filter({ hasText: title }).first();
 const number = await summary.evaluate(element => element.closest('[data-return-page]')?.getAttribute('data-return-page'));
 if (number && !(await summary.isVisible())) await goToReturnPage(page, Number(number));
 if (await summary.locator('..').getAttribute('open') === null) await summary.click();
 await page.getByRole('button', { name: `Add line item to ${title}`, exact: true }).click();
 await expect(page.getByRole('dialog', { name: 'New line item', exact: true })).toBeVisible();
}

async function exercisePicker(page: Page, picker: Locator) {
 await page.evaluate(() => document.fonts.ready);
 await picker.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
 await picker.click();
 const search = page.getByPlaceholder('Search code or income', { exact: true });
 await expect(search).toBeFocused();
 await expect(page.getByRole('option', { name: /^Use ATC/ })).toHaveCount(0);
 const firstOption = page.getByRole('option').first();
 await expect(firstOption).toBeVisible();
 await expect(firstOption).toHaveCSS('min-height', '44px');
 const code = (await firstOption.innerText()).split(/\s+/)[0];
 await search.fill(code);
 await expect(page.getByRole('option').first()).toContainText(code);
 await search.press('Enter');
 await expect(picker).toHaveText(code);
 await expect(picker).toHaveAttribute('aria-expanded', 'false');
 await expect(search).toBeHidden();
 await picker.locator('..').getByRole('button', { name: 'Clear selection', exact: true }).click();
 await expect(picker).toHaveText('Choose ATC');
 await picker.click();
 await search.fill('   ');
 await expect(page.getByRole('option', { name: /^Use ATC/ })).toHaveCount(0);
 await search.fill('zz999');
 const use = page.getByRole('option', { name: 'Use ATC "zz999"', exact: true });
 await expect(use).toHaveCSS('min-height', '36px');
 await use.click();
 await expect(picker).toHaveText('ZZ999');
 await expect(picker).toHaveAttribute('aria-expanded', 'false');
 await expect(search).toBeHidden();
 await picker.click();
 await search.press('Escape');
 await expect(picker).toBeFocused();
 await expect(picker).toHaveText('ZZ999');
 await expect(picker).toHaveAttribute('aria-expanded', 'false');
 await expect(search).toBeHidden();
}

for (const definition of atcForms) {
 test(`${definition.code} ATC fields share search, custom entry and empty-text handling`, async ({ page }) => {
  await seedWorkspace(page);
  await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${definition.code}?new=true`);
  await expect(page.getByRole('region', { name: `BIR Form ${definition.code} workspace`, exact: true }).getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
  const withheld = page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true });
  if (definition.schedules.length && await withheld.count()) await withheld.getByRole('radio', { name: 'Yes', exact: true }).check();
  let exercised = 0;
  const standalone = await page.getByRole('combobox', { name: 'ATC', exact: true }).evaluateAll(elements => elements.map(element => element.id));
  for (const id of standalone) {
   await exercisePicker(page, page.locator(`[id="${id}"]`));
   exercised++;
  }
  for (const schedule of definition.schedules) {
   const atcs = schedule.rows[0].fields.filter(field => !field.readonly && /^(?:\d+\s+)?ATC$/.test(field.label));
   if (!atcs.length) continue;
   await openScheduleEditor(page, schedule.title);
   for (const field of atcs) {
    await exercisePicker(page, page.locator(`[id="${field.id}"]`));
    exercised++;
   }
   await page.getByRole('dialog', { name: 'New line item', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click();
   await expect(page.getByRole('dialog', { name: 'New line item', exact: true })).toBeHidden();
  }
  expect(exercised).toBeGreaterThan(0);
 });
}

for (const width of [320, 390]) {
 test(`legacy 1601E shows WC010 comparison symbols at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 844 });
  await seedWorkspace(page);
  await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1601E?new=true`);
  await expect(page.getByRole('region', { name: 'BIR Form 1601E workspace', exact: true }).getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
  await openScheduleEditor(page, 'Computation by ATC');
  const editor = page.getByRole('dialog', { name: 'New line item', exact: true });
  const picker = editor.getByRole('combobox', { name: 'ATC', exact: true });
  await picker.click();
  await page.getByPlaceholder('Search code or income', { exact: true }).fill('WC010');
  const option = page.getByRole('option', { name: /WC010/ });
  await expect(option).toContainText('GROSS INC <= 720,000');
  await option.click();
  await expect(picker).toHaveAccessibleDescription(/GROSS INC <= 720,000/);
  if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') {
   await editor.screenshot({ path: testInfo.outputPath(`1601e-wc010-${width}px.png`), animations: 'disabled' });
  }
 });
}

for (const category of ['P', 'G']) {
 test(`legacy 1602 searches its ${category} source catalog`, async ({ page }) => {
  await seedWorkspace(page);
  await page.addInitScript(category => {
   const native = (window as any).__TAURI_INTERNALS__;
   const invoke = native.invoke;
   native.invoke = async (command: string, args: unknown) => {
    const result = await invoke(command, args);
    return command === 'list_taxpayer_profiles' ? result.map((profile: object) => ({ ...profile, category })) : result;
   };
  }, category);
  await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1602?new=true`);
  await expect(page.getByRole('region', { name: 'BIR Form 1602 workspace', exact: true }).getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true }).getByRole('radio', { name: 'Yes', exact: true }).check();
  await openScheduleEditor(page, getWithholdingDefinition('1602')!.schedules.find(schedule => schedule.rows[0].fields.some(field => field.label === 'ATC'))!.title);
  await page.getByRole('combobox', { name: 'ATC', exact: true }).first().click();
  const search = page.getByPlaceholder('Search code or income', { exact: true });
  await search.fill('WI161');
  await expect(page.getByRole('option', { name: /^WI161\b/ })).toHaveCount(category === 'P' ? 1 : 0);
  await expect(page.getByRole('option', { name: 'Use ATC "WI161"', exact: true })).toHaveCount(category === 'G' ? 1 : 0);
  await search.fill('WI440');
  await expect(page.getByRole('option', { name: /WI440/ })).toBeVisible();
  await search.fill('Not Applicable');
  await expect(page.getByRole('option', { name: /NA/ })).toBeVisible();
 });
}

test('revised 1602Q searches both descriptions for shared interest codes', async ({ page }) => {
 await seedWorkspace(page);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1602Qv2018?new=true`);
 await expect(page.getByRole('region', { name: 'BIR Form 1602Qv2018 workspace', exact: true }).getByRole('heading', { level: 1 })).toBeVisible();
 await page.getByRole('radiogroup', { name: 'Any tax withheld?', exact: true }).getByRole('radio', { name: 'Yes', exact: true }).check();
 await openScheduleEditor(page, getWithholdingDefinition('1602Qv2018')!.schedules.find(schedule => schedule.rows[0].fields.some(field => field.label === 'ATC'))!.title);
 await page.getByRole('combobox', { name: 'ATC', exact: true }).first().click();
 await page.getByPlaceholder('Search code or income', { exact: true }).fill('deposit substitutes');
 await expect(page.getByRole('option', { name: /WI161/ })).toBeVisible();
 await expect(page.getByRole('option', { name: /WC161/ })).toBeVisible();
});

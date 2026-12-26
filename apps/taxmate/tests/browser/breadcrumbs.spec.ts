import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('directory returns breadcrumb links back to Tax Returns and identifies the current taxpayer', async ({ page }, testInfo) => {
 await page.setViewportSize({ width: 1440, height: 960 });
 await seedWorkspace(page);
 await page.goto('/ebirforms/taxpayers');
 await page.getByRole('link', { name: 'Example Services Corporation', exact: true }).click();
 const nav = page.getByRole('navigation', { name: 'Breadcrumb' });
 await expect(nav.locator('[aria-current="page"]')).toHaveText('001-234-563-0008');
 await expect(nav.getByRole('link')).toHaveCount(1);
 await page.screenshot({ path: testInfo.outputPath('directory-returns.png') });
 await nav.getByRole('link', { name: 'Tax Returns', exact: true }).press('Enter');
 await expect(page).toHaveURL('/ebirforms/taxpayers');
 await page.goBack();
 await expect(nav.locator('[aria-current="page"]')).toHaveText('001-234-563-0008');
});

test('returns opened from taxpayer details keep the taxpayer link', async ({ page }, testInfo) => {
 await page.setViewportSize({ width: 1440, height: 960 });
 await seedWorkspace(page);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}`);
 await page.getByRole('link', { name: 'Tax returns', exact: true }).click();
 const nav = page.getByRole('navigation', { name: 'Breadcrumb' });
 await expect(nav).toBeVisible({ timeout: 15000 });
 await expect(nav).not.toContainText('TaxMate');
 await expect(nav.locator('[aria-current="page"]')).toHaveText('Tax Returns');
 await expect(nav.getByRole('link', { name: 'Taxpayers', exact: true })).toHaveAttribute('href', '/ebirforms/taxpayers');
 const taxpayer = nav.locator(`a[href="/ebirforms/taxpayers/${taxpayerId}"]`);
 await expect(taxpayer).toHaveText('001-234-563-0008');
 await expect(nav).not.toContainText('Example Services Corporation');
 await page.screenshot({ path: testInfo.outputPath('tax-returns-breadcrumbs.png') });
 await taxpayer.click();
 await expect(page).toHaveURL(new RegExp(`/taxpayers/${taxpayerId}$`));
 await expect(page.getByRole('region', { name: 'Registration' })).toContainText('example@example.com');
 await nav.getByRole('link', { name: 'Tax Returns', exact: true }).click();
 await expect(page).toHaveURL(/\/ebirforms\/taxpayers$/);
 await expect(page).toHaveTitle('Tax Returns');
});

test('Alphalist TIN breadcrumb opens the taxpayer details page', async ({ page }, testInfo) => {
 const id = '00123456300008';
 const profile = {
  id, tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
  taxpayerName: 'Example Withholding Agent', rdoCode: '040', email: 'agent@example.test',
  taxpayerClassification: 'I', civilStatus: 'Single', citizenship: 'Filipino'
 };
 await page.setViewportSize({ width: 1440, height: 960 });
 await page.addInitScript(profile => {
  localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
 }, profile);
 const detailsPath = `/alphalist/taxpayers/${id}`;
 await page.goto(`${detailsPath}/filings`);
 await page.getByRole('navigation', { name: 'Breadcrumb' })
  .getByRole('link', { name: '001-234-563-0008', exact: true }).press('Enter');
 await expect(page).toHaveURL(detailsPath);
 const main = page.getByRole('main');
 await expect(main.getByRole('heading', { name: profile.taxpayerName, exact: true })).toBeVisible();
 await expect(main.getByRole('region', { name: 'Registration' })).toContainText(profile.email);
 await expect(main.getByRole('region', { name: 'Personal details' })).toContainText(profile.citizenship);
 const edit = main.getByRole('link', { name: 'Edit profile' });
 await edit.click();
 await expect(page).toHaveURL(`${detailsPath}/edit`);
 await expect(main.getByRole('heading', { name: 'Edit taxpayer', exact: true })).toBeVisible();
 await page.goBack();
 await expect(page).toHaveURL(detailsPath);
 await expect(edit).toBeVisible();
 await page.screenshot({ path: testInfo.outputPath('alphalist-taxpayer-details-desktop.png') });

 await page.setViewportSize({ width: 390, height: 844 });
 await page.emulateMedia({ colorScheme: 'dark' });
 await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
 await expect(edit).toBeVisible();
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
 await page.screenshot({ path: testInfo.outputPath('alphalist-taxpayer-details-narrow.png') });
 await main.getByRole('link', { name: 'Alphalist filings', exact: true }).click();
 await expect(page).toHaveURL(`${detailsPath}/filings`);
});

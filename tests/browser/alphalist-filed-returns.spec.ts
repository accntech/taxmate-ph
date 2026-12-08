import { expect, test, type Page } from '@playwright/test';
import type { SubmittedReturn } from '../../src/lib/tauri/return-history';

const filed = (id: string, formCode: string, returnPeriod: string, amended = false): SubmittedReturn => ({
  id, formCode, returnPeriod, amended, taxpayerName: 'Cedar Trading', tin: '9990011110012',
  submittedAt: 1794441600000, savePath: 'submitted.xml', amountDue: '0.00'
});

async function openEditor(page: Page) {
  await page.addInitScript(returns => {
    const profile = {
      id: 'cedar', taxpayerName: 'Cedar Trading', taxpayerClassification: 'N',
      tin1: '999', tin2: '001', tin3: '111', branchCode: '00012', rdoCode: '039',
      address: '', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
    };
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1,
        async invoke(command: string, args?: { data: unknown }) {
          if (command === 'desktop_platform') return 'macos';
          if (command === 'list_taxpayer_profiles') return [profile];
          if (command === 'list_submitted_returns') return returns;
          if (command === 'alphalist_load_workspace') return JSON.parse(localStorage.getItem('alpha-test') ?? 'null');
          if (command === 'alphalist_save_workspace') localStorage.setItem('alpha-test', JSON.stringify(args?.data));
          return null;
        }
      }
    });
  }, [
    filed('eq', '1601EQ', '2025Q2', true),
    filed('income', '1701Qv2018', '2025Q3'),
    filed('corporate', '1702Qv2018C', '2025Q1'),
    filed('unsupported', '0619E', '202506'),
    { ...filed('other-branch', '1601FQ', '2025Q4'), tin: '9990011110000' }
  ]);
  await page.goto('/alphalist/taxpayers/cedar/filings/new');
  return page.getByRole('combobox', { name: 'Filed return' });
}

test('opens a matching Alphalist after loading the same filed return again', async ({ page }) => {
  const picker = await openEditor(page);
  await expect(picker).toBeVisible({ timeout: 15_000 });
  await picker.press('Enter');
  await expect(page.getByRole('option')).toHaveCount(3);
  await page.getByRole('option', { name: /1601EQ.*2025Q2.*Amended/ }).click();
  await page.getByRole('button', { name: 'Open Alphalist' }).click();
  await expect(page).toHaveURL(/\/filings\/(?!new)[^/]+$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /1601EQ/ })).toBeVisible();
  await expect(page.getByText('Q2 · Jun 2025 · Amended', { exact: true })).toBeVisible();
  const filing = page.url();
  await page.goto('/alphalist/taxpayers/cedar/filings/new');
  await picker.click();
  await page.getByRole('option', { name: /1601EQ/ }).click();
  await page.getByRole('button', { name: 'Open Alphalist' }).click();
  await expect(page).toHaveURL(filing);
});

test('opens SAWT for a supported filed return revision on a narrow dark screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const picker = await openEditor(page);
  await expect(picker).toBeVisible({ timeout: 15_000 });
  await picker.press('Enter');
  await page.getByRole('option', { name: /1701Qv2018.*2025Q3.*SAWT/ }).click();
  await page.getByRole('button', { name: 'Open Alphalist' }).click();
  await expect(page.getByRole('heading', { name: /SAWT/ })).toBeVisible();
  await expect(page.getByText('1701Q · Sep 2025 · Original', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Return form')).toHaveValue('1701Q');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('asks for the fiscal year-end when the filed corporate quarter only has a quarter number', async ({ page }) => {
  const picker = await openEditor(page);
  await expect(picker).toBeVisible({ timeout: 15_000 });
  await picker.press('Enter');
  await page.getByRole('option', { name: /1702Qv2018C/ }).click();
  const open = page.getByRole('button', { name: 'Open Alphalist' });
  await expect(open).toBeDisabled();
  await page.getByRole('combobox', { name: 'Tax year-end month' }).click();
  await page.getByRole('option', { name: 'February', exact: true }).click();
  await open.click();
  await expect(page.getByText('1702Q · May 2024 · Original', { exact: true })).toBeVisible();
});

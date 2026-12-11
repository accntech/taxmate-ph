import { expect, test } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

test('shows the form skeleton while an editor module loads', async ({ page }) => {
 test.setTimeout(90_000);
 await seedWorkspace(page);
 const editorRequest = Promise.withResolvers<void>();
 const releaseEditor = Promise.withResolvers<void>();
 await page.route('**/income-editor.svelte*', async route => {
  editorRequest.resolve();
  await releaseEditor.promise;
  await route.continue();
 });
 await page.goto(`${formsPath}/1701A?new=true`, { waitUntil: 'domcontentloaded' });
 await editorRequest.promise;
 const skeleton = page.locator('[data-slot="form-skeleton"]');
 try {
  await expect(skeleton).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toHaveCount(0);
 } finally {
  releaseEditor.resolve();
 }
 await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled({ timeout: 60_000 });
 await expect(skeleton).toHaveCount(0);
});

test('opening 1601EQ skips the income and generic withholding editor modules', async ({ page }) => {
 const unrelatedEditors: string[] = [];
 page.on('request', request => {
  const path = new URL(request.url()).pathname;
  if (path.endsWith('/income-editor.svelte') || path.endsWith('/withholding-editor.svelte')) {
   unrelatedEditors.push(path);
  }
 });
 await seedWorkspace(page);
 await page.goto(formsPath);
 await openSavedReturn(page);
 await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toHaveValue('2026', { timeout: 15_000 });
 expect(unrelatedEditors).toEqual([]);
});

for (const action of ['open', 'create'] as const) {
 test(`${action} a form from the list without reloading saved returns and taxpayers`, async ({ page }) => {
  await seedWorkspace(page);
  await page.goto(formsPath);
  await expect(page.getByRole('button', { name: /^More actions for BIR Form / })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(async () => {
   const tauri = (window as typeof window & {
    __TAURI_INTERNALS__: { invoke: (command: string, ...args: unknown[]) => Promise<unknown> };
   }).__TAURI_INTERNALS__;
   const invoke = tauri.invoke;
   tauri.invoke = (command, ...args) => {
    if (command === 'load_working_returns' || command === 'list_taxpayer_profiles') {
     performance.mark(command);
    }
    return invoke(command, ...args);
   };
   const getItem = Storage.prototype.getItem;
   Storage.prototype.getItem = function (key) {
    if (key === 'ebirforms-created-returns-v1') performance.mark('load_working_returns');
    return getItem.call(this, key);
   };
   // Prove both observers are installed before measuring the navigation.
   await tauri.invoke('list_taxpayer_profiles');
   localStorage.getItem('ebirforms-created-returns-v1');
   if (!performance.getEntriesByName('list_taxpayer_profiles').length || !performance.getEntriesByName('load_working_returns').length) {
    throw new Error('Storage reads were not observed');
   }
   performance.clearMarks('list_taxpayer_profiles');
   performance.clearMarks('load_working_returns');
  });

  if (action === 'create') {
   await page.getByRole('button', { name: 'Create return', exact: true }).click();
   await page.getByRole('option').filter({ hasText: '1601EQ' }).click();
  } else {
   await openSavedReturn(page);
  }
  await expect(page.getByRole('textbox', { name: 'Year', exact: true })).toHaveValue('2026', { timeout: 15_000 });
  const storageReads = await page.evaluate(() => performance.getEntriesByName('load_working_returns').length +
   performance.getEntriesByName('list_taxpayer_profiles').length);
  expect(storageReads).toBe(0);
 });
}

for (const exit of ['Cancel', 'Back'] as const) {
 test(`new form ${exit} leaves saved forms unchanged`, async ({ page }) => {
  await seedWorkspace(page);
  await page.goto(formsPath);
  const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
  await page.getByRole('button', { name: 'Create return', exact: true }).click();
  await page.getByRole('option').filter({ hasText: '1601EQ' }).click();
  await expect(page.getByRole('heading', { name: /^Quarterly Remittance Return/ })).toBeVisible();
  if (exit === 'Cancel') await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  else await page.getByRole('link', { name: '← Back to forms', exact: true }).click();
  await expect(page).toHaveURL(formsPath);
  expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
 });
}

test('Save creates a new form and updates it only when saved again', async ({ page }) => {
 await seedWorkspace(page);
 await page.goto(formsPath);
 const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
 await page.getByRole('button', { name: 'Create return', exact: true }).click();
 await page.getByRole('option').filter({ hasText: '1601EQ' }).click();
 await expect(page.getByRole('heading', { name: /^Quarterly Remittance Return/ })).toBeVisible();
 expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
 await page.getByRole('button', { name: 'Save draft', exact: true }).click();
 await expect(page).toHaveURL(formsPath);
 const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
 expect(records).toHaveLength(2);
 const id = records.find((record: { id: string }) => record.id !== 'review-return').id;
 const savedRow = page.getByRole('row').filter({ has: page.locator(`a[href*="return=${id}"]`) });
 await openSavedReturn(savedRow);
 await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
 await page.getByRole('button', { name: 'Save draft', exact: true }).click();
 await expect(page).toHaveURL(formsPath);
 const updated = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
 expect(updated).toHaveLength(2);
 expect(updated.find((record: { id: string }) => record.id === id).values['frm1601EQ:txtYear']).toBe('2025');
});

test('canceling edits preserves the saved BIR form', async ({ page }) => {
 await seedWorkspace(page);
 await page.goto(formPath);
 const before = await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'));
 await page.getByRole('textbox', { name: 'Year', exact: true }).fill('2025');
 await page.getByRole('button', { name: 'Cancel', exact: true }).click();
 await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
 await expect(page).toHaveURL(formsPath);
 expect(await page.evaluate(() => localStorage.getItem('ebirforms-created-returns-v1'))).toBe(before);
});

test('editing a saved draft sends only the changed return to native storage', async ({ page }) => {
 await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
 await page.goto(formPath);
 const year = page.getByRole('textbox', { name: 'Year', exact: true });
 await expect(year).toHaveValue('2026', { timeout: 20_000 });
 await page.evaluate(() => {
  const native = Reflect.get(window, '__TAURI_INTERNALS__');
  const commands: { command: string; args: unknown }[] = [];
  Reflect.set(window, 'draftSaveCalls', commands);
  const invoke = native.invoke;
  native.invoke = (command: string, args: unknown) => {
   if (command.startsWith('save_working_return')) commands.push({ command, args });
   return invoke(command, args);
  };
 });
 await year.fill('2025');
 await page.getByRole('button', { name: 'Save draft', exact: true }).click();
 await expect(page).toHaveURL(formsPath);
 expect(await page.evaluate(() => Reflect.get(window, 'draftSaveCalls'))).toEqual([{
  command: 'save_working_return',
  args: {
   previous: expect.objectContaining({ id: 'review-return', returnPeriod: '2026Q2' }),
   record: expect.objectContaining({ id: 'review-return', returnPeriod: '2025Q2' }),
  },
 }]);
});

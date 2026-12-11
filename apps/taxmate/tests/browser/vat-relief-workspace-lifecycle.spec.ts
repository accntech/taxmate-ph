import { expect, test } from '@playwright/test';

test('VAT Relief reloads a restored page, prints escaped names, cancels a dialog and discards it on history navigation', async ({ page }) => {
  const profileId = '00123456300008';
  const listings = '/vat-relief/taxpayers/' + profileId + '/listings';
  await page.addInitScript(id => {
    window.print = () => document.body.setAttribute('data-vat-printed', 'true');
    if (localStorage.getItem('taxmate.taxpayer-profiles.v1')) return;
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([{
      id, tin1: '001', tin2: '234', tin3: '563', branchCode: '00008', taxpayerName: 'Tax & Co',
      taxpayerClassification: 'N', rdoCode: '040', address: 'Street', address2: '', zipCode: '1000', category: 'P'
    }]));
    localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
      version: 1,
      owners: [{ id, tin: '001234563', registered: 'Tax & Co', rdo: '040', address1: 'Street', start: '1' }],
      months: { [id + ':2025-03:S']: {
        archived: false, noncreditable: '0.00', rows: [{ id: crypto.randomUUID(), registered: 'A & B', taxable: '100', vat: '12' }]
      } }
    }));
  }, profileId);
  await page.goto(listings);
  await page.getByRole('link', { name: /Sales.*March 2025/i }).first().click();
  await expect(page).toHaveURL(listings + '/2025-03/sales');
  const menu = page.getByRole('button', { name: 'More listing actions', exact: true });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Print listing', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-vat-printed', 'true');
  await expect(page.locator('#print-report')).toContainText('A & B');
  expect(await page.locator('#print-report').innerHTML()).toContain('A &amp; B');

  await page.evaluate(id => {
    const key = 'taxmate.vat-relief.v1';
    const data = JSON.parse(localStorage.getItem(key)!);
    data.months[id + ':2025-03:S'].rows[0].registered = 'Restored row';
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  }, profileId);
  await expect(page.getByRole('cell', { name: 'Restored row', exact: true })).toBeVisible();
  const confirmation = page.getByRole('dialog', { name: 'Archive listing', exact: true });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Archive listing', exact: true }).click();
  await expect.poll(() => confirmation.evaluate(dialog => dialog.dispatchEvent(new Event('cancel', { cancelable: true })))).toBe(true);
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmation).toBeHidden();
  await menu.click();
  await page.getByRole('menuitem', { name: 'Archive listing', exact: true }).click();
  await page.evaluate(() => history.back());
  const discard = page.getByRole('dialog', { name: 'Discard unfinished changes?', exact: true });
  // The native archive dialog still owns pointer capture. Dispatch the pending
  // navigation's discard action directly to check its close-and-leave contract.
  await expect(discard).toBeAttached();
  await page.getByText('Discard changes', { exact: true }).dispatchEvent('click');
  await expect(page).toHaveURL(listings);
  await expect(page.getByRole('row').filter({ hasText: 'Sales' })).toContainText('Saved');
});

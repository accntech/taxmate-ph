import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const formsPath = '/ebirforms/taxpayers/' + taxpayerId + '/forms';

async function openDraft(page: Page, formCode: string, values: Record<string, string> = {}) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'tin-draft', formCode, taxpayerId, returnPeriod: '', status: 'Draft',
		finalFlag: '0', updatedAt: 1794441600000, values
	}]);
	await page.goto(formsPath + '/' + formCode + '?return=tin-draft');
	await expect(page.locator('.business-tax-paper')).toBeVisible({ timeout: 20_000 });
}

test.describe.configure({ mode: 'parallel' });

for (const [form, values, labels] of [
	['1706', {}, [/Buyer’s TIN/]],
	['1707', {}, [/Buyer’s TIN/]],
	['2000', {}, [/First party TIN/, /Other party TIN/]],
	['2000v2018', { 'frm2000:optParty': '1' }, [/Other party TIN/]],
	['2000OT', { 'frm2000OT:NatureOfTrans': 'shares' }, [/Seller or transferor TIN/, /Buyer or transferee TIN/, /Issuing corporation TIN/]],
	['2000OTv2018', {}, [/Other party TIN/]]
] as const) {
	test(form + ' formats editable party TINs with the shared numeric input', async ({ page }) => {
		await openDraft(page, form, values);
		for (const label of labels) {
			const tin = page.getByRole('textbox', { name: label });
			await expect(tin).toHaveAttribute('inputmode', 'numeric');
			await tin.fill('00432156700009');
			await tin.blur();
			await expect(tin).toHaveValue('004-321-567-00009');
		}
	});
}

for (const form of ['1707v2018', '1707v2021', '1800v2018']) {
	test(form + ' formats a party TIN in its drawer', async ({ page }) => {
		await openDraft(page, form);
		const roles = form === '1800v2018' ? ['donee'] : ['seller', 'buyer'];
		for (const role of roles) {
			await page.getByRole('button', { name: 'Add ' + role, exact: true }).click();
			const drawer = page.getByRole('dialog', { name: 'Add ' + role });
			const tin = drawer.getByRole('textbox', { name: /^(Donee )?TIN$/ });
			await expect(tin).toHaveAttribute('inputmode', 'numeric');
			await tin.fill('00432156700009');
			await tin.blur();
			await expect(tin).toHaveValue('004-321-567-00009');
			await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
		}
	});
}

for (const form of ['1801', '1801v2018']) {
	test(form + ' preserves an incomplete split executor TIN across edit and save', async ({ page }) => {
		const prefix = form === '1801' ? 'frm1801:' : 'frm1801v2018:';
		const ids = ['txtTINE1', 'txtTINE2', 'txtTINE3', 'txtBranchCodeE'].map(key => prefix + key);
		await openDraft(page, form, { [ids[0]]: '004', [ids[2]]: '567', [ids[3]]: '00009' });
		const tin = page.getByRole('textbox', { name: 'Executor TIN and branch code', exact: true });
		await expect(tin).toHaveAttribute('inputmode', 'numeric');
		await expect(tin).toHaveValue('004--567-00009');
		await page.getByRole('button', { name: 'Validate', exact: true }).click();
		await page.locator(`a[href="#${encodeURIComponent(ids[1])}"]`).press('Enter');
		await expect(tin).toBeFocused();
		await tin.fill('004-032-567-00009');
		await tin.blur();
		await page.getByRole('button', { name: 'Save draft', exact: true }).click();
		await expect(page).toHaveURL(formsPath);
		const segments = await page.evaluate((fieldIds) => {
			const draft = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') ?? '{}').returns[0];
			return fieldIds.map(id => draft.values[id]);
		}, ids);
		expect(segments).toEqual(['004', '032', '567', '00009']);
		await openSavedReturn(page);
		await expect(tin).toHaveValue('004-032-567-00009');
	});
}

test('the formatted filer TIN stays on one line at 390 and 320 pixels', async ({ page }, info) => {
	await openDraft(page, '1706');
	const tin = page.locator('.business-tax-paper [data-profile-key="tin"] dd').first();
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await expect(tin).toContainText('001-234-563-00008');
		const geometry = await tin.evaluate(element => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return {
				lines: range.getClientRects().length,
				fits: range.getBoundingClientRect().right <= element.getBoundingClientRect().right,
				viewport: window.innerWidth,
				document: document.documentElement.scrollWidth
			};
		});
		expect(geometry.lines).toBe(1);
		expect(geometry.fits).toBe(true);
		expect(geometry.document).toBeLessThanOrEqual(geometry.viewport);
		if (process.env.EBIRFORMS_CAPTURE_TEST_PDFS === '1') {
			await tin.locator('..').screenshot({
				path: info.outputPath(`1706-seller-tin-${width}.png`),
				animations: 'disabled'
			});
		}
	}
});

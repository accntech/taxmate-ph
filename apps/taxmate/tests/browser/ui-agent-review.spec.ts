import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace } from './fixtures';

const id = '00123456300008';
const listingPath = `/vat-relief/taxpayers/${id}/listings`;
const filingPath = `/alphalist/taxpayers/${id}/filings`;

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	const profile = { id, branchCode: '00008' };
	await seedWorkspace(page, 'light', 'loaded', profile, undefined, { uiAgent: true });
	await page.addInitScript(profileId => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = async (command: string, ...args: unknown[]) => {
			if (command === 'relief_load_workspace') {
				return { revision: 'fixture', data: {
					version: 1,
					owners: [{ id: profileId, tin: '001234563', branch: '00008', registered: 'Example Services Corporation',
						rdo: '040', address1: '123 Example Street', start: '1' }],
					months: {
						[`${profileId}:2025-03:S`]: { archived: false, noncreditable: '0.00', rows: [{
							id: 'a507b09e-93c3-4178-a3ca-4723178c1b03', registered: 'SAMPLE CUSTOMER', taxable: '100.00', vat: '12.00'
						}] }
					}
				} };
			}
			if (command === 'alphalist_load_workspace') {
				return { revision: 'fixture', data: {
					version: 1,
					profiles: [{ id: profileId, name: 'Example Services Corporation', tin: '001234563', branch: '00008',
						rdo: '040', classification: 'N', address: '123 Example Street', signatory: 'TEST SIGNER', phone: '',
						firstName: '', lastName: '', middleName: '' }],
					filings: [{ id: 'annual-filing', profileId, form: '1604E', year: 2025, month: 12, amended: false },
						{ id: 'related-filing', profileId, form: '1601EQ', year: 2025, month: 3, amended: false }],
					entries: [{ id: 'related-payee', filingId: 'related-filing', schedule: 'D1', values: {
						tin: '999002222', branch_code: '0000', registered_name: 'RELATED PAYEE', atc_code: 'WI010',
						income_payment: '1000', tax_rate: '2', actual_amt_wthld: '20'
					} }],
					recipients: []
				} };
			}
			if (command === 'load_tin_library') return { data: null, revision: 'empty' };
			return invoke(command, ...args);
		};
	}, id);
});

async function request(page: Page, input: object) {
	await page.waitForFunction(() => Reflect.get(window, 'uiAgentReady'));
	return page.evaluate(input => Reflect.get(window, 'sendUiAgentRequest')(input), input);
}

const read = (page: Page, text: string) => request(page, { method: 'query', text, read: true });
const controls = (page: Page, text: string) => request(page, { method: 'query', text });
const press = (page: Page, target: string) => request(page, { method: 'act', target, action: 'press' });

test('MCP reads VAT totals and amounts from the active listing', async ({ page }) => {
	await page.goto(`${listingPath}/2025-03/sales`);
	await expect(page.getByRole('heading', { name: 'Monthly totals' })).toBeVisible();
	await expect(read(page, 'monthly totals output vat')).resolves.toMatchObject({
		ok: true, result: { data: [{ label: 'Monthly totals · Output VAT', text: '₱12.00' }] }
	});
	await expect(read(page, 'VAT entry sample customer')).resolves.toMatchObject({
		ok: true, result: { data: expect.arrayContaining([
			{ label: 'VAT entry · SAMPLE CUSTOMER · Net amount', text: '₱100.00' },
			{ label: 'VAT entry · SAMPLE CUSTOMER · VAT', text: '₱12.00' }
		]) }
	});
});

test('MCP reads the TIN Library result after searching', async ({ page }) => {
	await page.goto('/tin-library');
	await page.getByPlaceholder('Search name or TIN').fill('Example Services');
	await expect(page.getByRole('cell', { name: 'Example Services Corporation', exact: true })).toBeVisible();
	await expect(read(page, 'TIN Library Example Services TIN / branch')).resolves.toMatchObject({
		ok: true, result: { data: [{ label: 'TIN Library · Example Services Corporation · TIN / branch', text: '001-234-563-00008' }] }
	});
});

test('VAT listing delete exposes the impact and requires a direct user confirmation', async ({ page }) => {
	await page.goto(listingPath);
	await page.getByRole('button', { name: 'More actions for Sales for March 2025' }).click();
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Delete listing' });
	await expect(dialog).toBeVisible();
	await expect(controls(page, 'Delete listing')).resolves.toMatchObject({
		ok: true, result: { screen: 'Delete listing', controls: [
			{ target: 'Delete listing', actions: [], requiresUserConsent: true }
		] }
	});
	await expect(read(page, '')).resolves.toMatchObject({
		ok: true, result: { screen: 'Delete listing', data: [
			{ label: 'Confirmation details', text: 'Permanently delete Sales · March 2025 and all its entries?' }
		] }
	});
	await expect(controls(page, 'Create listing')).resolves.toMatchObject({
		ok: true, result: { screen: 'Delete listing', controls: [] }
	});
	await expect(press(page, 'Delete listing')).resolves.toMatchObject({ ok: false });
	await expect(dialog).toBeVisible();
});

test('Alphalist filing delete exposes the impact and requires a direct user confirmation', async ({ page }) => {
	await page.goto(filingPath);
	await page.getByRole('button', { name: /More actions for 1604E/ }).click();
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Delete filing?' });
	await expect(dialog).toBeVisible();
	await expect(controls(page, 'Delete permanently')).resolves.toMatchObject({
		ok: true, result: { screen: 'Delete filing?', controls: [
			{ target: 'Delete permanently', actions: [], requiresUserConsent: true }
		] }
	});
	await expect(read(page, 'confirmation details')).resolves.toMatchObject({
		ok: true, result: { data: [{ label: 'Confirmation details', text: expect.stringContaining('This cannot be undone.') }] }
	});
	await expect(press(page, 'Delete permanently')).resolves.toMatchObject({ ok: false });
	await expect(dialog).toBeVisible();
});

test('Alphalist related filing review exposes amounts before import', async ({ page }) => {
	await page.goto(`${filingPath}/annual-filing`);
	await page.getByRole('button', { name: 'Use related filings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Review related filing records' });
	await expect(dialog.getByText('RELATED PAYEE')).toBeVisible();
	await expect(read(page, 'related filing review RELATED PAYEE Income Withheld')).resolves.toMatchObject({
		ok: true, result: { data: [{ label: 'Related filing review · RELATED PAYEE',
			text: expect.stringMatching(/RELATED PAYEE.*Income 1000\.00.*Withheld 20\.00/) }] }
	});
});

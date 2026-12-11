import { expect, test } from '@playwright/test';
import type { CreatedReturn } from '../../src/lib/ebirforms/created-returns';
import { seedWorkspace, taxpayerId } from './fixtures';

const profile = {
	lineOfBusiness: 'Accounting and advisory services',
	psicCode: '47913',
	taxpayerClassification: 'N' as const,
	taxpayerSize: 'small' as const
};
const returnPath = (code: string, id = `info-${code}`) => `/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=${id}`;
const draft: Omit<CreatedReturn, 'id' | 'formCode'> = {
	taxpayerId, returnPeriod: '2025', status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values: {}
};

const taxpayerLabels: Partial<Record<string, string[]>> = {
	'1601EQ': ['6 TIN and branch code', '7 RDO code', '8 Taxpayer name', '9 Registered address'],
	'0605': ['9 TIN and branch code', '10 RDO code', '11 Taxpayer classification', '12 Line of business / occupation', '13 Taxpayer name', '14 Telephone number', '15 Registered address', '16 ZIP code'],
	'0619E': ['7 TIN and branch code', '8 RDO code', '9 Withholding agent’s name', '10 Registered address', '10A ZIP code', '11 Contact number', '12 Category of withholding agent', '13 Email address'],
	'0619F': ['6 TIN and branch code', '7 RDO code', '8 Withholding agent’s name', '9 Registered address', '9A ZIP code', '10 Contact number', '11 Category of withholding agent', '12 Email address'],
	'1701MS': ['6 TIN and branch code', '7 RDO code', '8 Taxpayer name', '9 Email address', '10 Contact number']
};

const ownGroups = new Set(['Withholding Tax', 'Individual Income Tax', 'Corporate Income Tax', 'Excise Tax']);
for (const group of [...ownGroups, 'Other returns']) {
	test(`all supported returns show their taxpayer information · ${group}`, async ({ page }) => {
		test.setTimeout(60_000);
		await page.routeWebSocket('**/*', socket => socket.close());
		await page.goto('/');
		await expect(page.getByRole('heading', { name: 'Tax workspaces', exact: true })).toBeVisible({ timeout: 15_000 });
		// Vite handles the form catalog's JSON imports in the browser.
		const supported = await page.evaluate(async () => {
			const root = '/src/lib/forms';
			const { listForms } = await import(`${root}/index.ts`) as typeof import('../../src/lib/forms');
			const { getWithholdingPaperLayout } = await import(`${root}/withholding/withholding-paper-layout.ts`) as typeof import('../../src/lib/forms/withholding/withholding-paper-layout');
			return listForms().filter(form => form.status === 'ready').map(({ code, category }) => ({
				code, category,
				corporate: category === 'Corporate Income Tax',
				taxpayer: category === 'Withholding Tax' && !['1601EQ', '0619E', '0619F'].includes(code)
					? getWithholdingPaperLayout(code).taxpayer
					: null
			}));
		});
		const forms = supported.filter(form => group === 'Other returns' ? !ownGroups.has(form.category) : form.category === group);
		expect(forms.length).toBeGreaterThan(0);
		test.setTimeout(60_000 + forms.length * 5_000);
		const registeredName = 'Example Services Corporation, Operations, North Division';
		const registeredAddress = '123 Example Street, Example City, Building 2';
		await seedWorkspace(page, 'light', 'loaded', {
			...profile, taxpayerName2: 'Operations', taxpayerName3: 'North Division', address3: 'Building 2'
		}, forms.map(({ code }) => ({
			...draft, id: `info-${code}`, formCode: code
		})));
		for (const form of forms) {
			await test.step(form.code, async () => {
				await page.goto(returnPath(form.code));
				const information = form.corporate
					? page.getByRole('region', { name: /background information/i })
					: page.getByRole('region', { name: 'Taxpayer information', exact: true });
				await expect(information).toBeVisible({ timeout: 30_000 });
				await expect(information.getByRole('link', { name: 'Edit taxpayer information' })).toHaveAttribute('href', `/ebirforms/taxpayers/${taxpayerId}/edit`);
				if (form.corporate) {
					for (const [label, value] of [
						['TIN and branch code', '001-234-563-00008'],
						['RDO code', '040'],
						['Registered name', registeredName],
						['Registered address', registeredAddress]
					]) {
						await expect(information.getByRole('status', { name: label, exact: true })).toContainText(value);
					}
					return;
				}
				// Form 1801 collects the executor's address separately from the estate identity.
				const contact = form.code === '1801' ? [] : form.code === '1801v2018' || form.code === '1701MS'
					? ['example@example.com', '09171234567']
					: [registeredAddress];
				const propertyRdo = form.code === '2000OTv2018';
				if (propertyRdo) await expect(information.getByRole('textbox', { name: /RDO of property location/i })).toHaveValue('');
				for (const value of [registeredName, '001-234-563-00008', ...(propertyRdo ? [] : ['040']), ...contact]) {
					await expect(information).toContainText(value);
				}
				const labels = taxpayerLabels[form.code];
				if (labels) await expect(information.locator('dt')).toHaveText(labels);
				else if (form.taxpayer) {
					await expect(information.getByText(`${form.taxpayer.tin} TIN and branch code`, { exact: true })).toBeVisible();
					await expect(information.getByText(`${form.taxpayer.rdoCode} RDO code`, { exact: true })).toBeVisible();
				} else {
					await expect(information.getByText(/TIN and branch code$/).first()).toBeVisible();
					if (!propertyRdo) await expect(information.getByText(/RDO code$/)).toBeVisible();
				}
			});
		}
	});
}

test('1601-EQ displays five branch digits on a reopened submitted return', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'loaded', {}, [{
		...draft, id: 'info-1601EQ', formCode: '1601EQ', status: 'Submitted', finalFlag: '1',
		values: { 'frm1601EQ:txtBranchCode': '0123' }
	}]);
	await page.goto(returnPath('1601EQ'));
	await expect(page.getByRole('region', { name: 'Taxpayer information', exact: true }))
		.toContainText('001-234-563-00123', { timeout: 15_000 });
});

test('taxpayer information fits narrow light and dark return editors', async ({ page }) => {
	const forms = ['1601EQ', '0605', '0619E', '1601FQ', '1701A'];
	await page.setViewportSize({ width: 390, height: 900 });
	await seedWorkspace(page, 'light', 'loaded', profile, forms.map(code => ({
		...draft, id: `info-${code}`, formCode: code
	})));

	for (const code of forms) {
		await page.goto(returnPath(code));
		const information = page.getByRole('region', { name: 'Taxpayer information', exact: true });
		await expect(information).toBeVisible({ timeout: 15_000 });
		for (const theme of ['light', 'dark']) {
			await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${code} in ${theme}`).toBe(true);
		}
	}
});

test('final returns show their saved identity and preserve blank saved fields', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', profile, [{
		...draft, id: 'final-info', formCode: '0605', status: 'Final', finalFlag: '1',
		values: {
			'frm0605:txtTaxpayerName': 'Original Filed Name',
			'frm0605:txtBranchCode': '0123',
			'frm0605:txtAddress': '',
			'frm0605:txtClassification': 'I'
		}
	}]);
	await page.goto(returnPath('0605', 'final-info'));
	const information = page.getByRole('region', { name: 'Taxpayer information', exact: true });
	await expect(information).toContainText('Original Filed Name', { timeout: 15_000 });
	await expect(information).toContainText('001-234-563-00123');
	await expect(information).not.toContainText('Example Services Corporation');
	await expect(information.locator('div').filter({ has: page.locator('dt', { hasText: /^15 Registered address$/ }) }).locator('dd')).toHaveText('Example City');
	await expect(information.locator('div').filter({ has: page.locator('dt', { hasText: /^11 Taxpayer classification$/ }) }).locator('dd')).toHaveText('Individual');
});

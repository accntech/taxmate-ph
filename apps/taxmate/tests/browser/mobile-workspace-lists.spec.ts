import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('home groups full-row workspace and directory links on phones', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const workspaces = page.getByRole('region', { name: 'Available workspaces' });
	const forms = workspaces.getByRole('link', { name: 'Open Tax Returns', exact: true });
	await expect(forms).toBeVisible({ timeout: 15_000 });
	const linkBounds = await forms.boundingBox();
	const sectionBounds = await workspaces.boundingBox();
	expect(linkBounds!.width).toBeGreaterThanOrEqual(sectionBounds!.width - 2);
	const directories = page.getByRole('region', { name: 'Directories' });
	const tin = directories.getByRole('link', { name: 'TIN Library', exact: true });
	const agents = directories.getByRole('link', { name: 'Top Withholding Agents', exact: true });
	await expect(tin).toBeVisible();
	await expect(agents).toBeVisible();
	await expect(tin).toHaveCSS('border-bottom-left-radius', '0px');
	await expect(agents).toHaveCSS('border-top-left-radius', '0px');
	const first = await tin.boundingBox();
	const second = await agents.boundingBox();
	expect(second!.y).toBeCloseTo(first!.y + first!.height - 1, 0);
	await page.setViewportSize({ width: 1280, height: 844 });
	await expect(page.getByRole('main').getByRole('link', { name: 'TIN Library', exact: true })).toBeHidden();
	await expect(forms).toHaveAccessibleName('Open Tax Returns');
	await expect(forms).toHaveAttribute('href', '/ebirforms/taxpayers');
});

test('mobile taxpayer rows show identity and actions without horizontal scrolling', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto('/ebirforms/taxpayers');
	const panel = page.getByRole('region', { name: 'Taxpayers', exact: true });
	const row = panel.getByRole('row').filter({ hasText: 'Example Services Corporation' });
	await expect(row).toBeVisible({ timeout: 15_000 });
	await expect(row.getByText('001-234-563-0008', { exact: true })).toBeInViewport();
	await expect(row.getByRole('button', { name: /More actions/ })).toBeInViewport();
	await expect(row.getByText('example@example.com', { exact: true })).toBeHidden();
	await panel.getByRole('button', { name: 'Show table view' }).click();
	await expect(row.getByText('example@example.com', { exact: true })).toBeVisible();
	await panel.getByRole('button', { name: 'Show list view' }).click();
	await expect(row.getByText('example@example.com', { exact: true })).toBeHidden();
	await page.setViewportSize({ width: 1280, height: 844 });
	await expect(row.getByText('example@example.com', { exact: true })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Show table view' })).toBeHidden();
});

test('a return opens directly from its mobile record row', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const row = page.getByRole('region', { name: 'Tax returns', exact: true }).getByRole('row').filter({ hasText: 'BIR Form 1601EQ' });
	await expect(row).toBeVisible({ timeout: 15_000 });
	await row.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2' }).click({ timeout: 3000 });
	await expect(page).toHaveURL(/\/forms\/1601EQ\?return=review-return/);
});

test('mobile Tax Returns goes back to the directory when opened from a taxpayer row', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const directory = '/ebirforms/taxpayers';
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await page.goto(directory);
	await page.getByRole('link', { name: 'Example Services Corporation', exact: true }).click();
	await expect(page).toHaveURL(`${directory}/${taxpayerId}/forms`);

	const back = header.locator('a.parent');
	await expect(back).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('back-button.png'), animations: 'disabled' });
	const backHref = await back.getAttribute('href');
	await expect(page.getByRole('main').getByRole('link', { name: /Back to taxpayers/ })).toBeHidden();
	await back.click();
	await expect(page).toHaveURL(backHref!);
	await page.screenshot({ path: testInfo.outputPath('back-destination.png'), animations: 'disabled' });
	expect(backHref).toBe(directory);
	await expect(page).toHaveURL(directory);
});

test('mobile Tax Returns can go back to an explicitly opened taxpayer profile', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const profile = `/ebirforms/taxpayers/${taxpayerId}`;
	await page.goto(profile);
	await page.getByRole('link', { name: 'Tax returns', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Tax Returns', exact: true })).toBeVisible();
	const back = page.getByRole('banner', { name: 'Mobile navigation' })
		.getByRole('link', { name: '001-234-563-0008', exact: true });
	await back.click();
	await expect(page).toHaveURL(profile);
});

test('mobile Back unwinds the return editor to its original Tax Returns visit', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page);
	const profile = `/ebirforms/taxpayers/${taxpayerId}`;
	const header = page.getByRole('banner', { name: 'Mobile navigation' });
	await page.goto(profile);
	await page.getByRole('link', { name: 'Tax returns', exact: true }).click();
	await page.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2' }).click();
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
	await header.getByRole('link', { name: 'Tax Returns', exact: true }).click();
	await expect(page).toHaveURL(profile + '/forms');
	await page.reload();
	await expect(header.getByRole('link', { name: '001-234-563-0008', exact: true })).toHaveAttribute('href', profile);
	await page.goBack();
	await expect(page).toHaveURL(profile);
});

test('mobile VAT listings return to the profile they were opened from', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const profile = {
		id: '00123456300008', tin1: '001', tin2: '234', tin3: '563', branchCode: '00008',
		taxpayerName: 'EXAMPLE CORPORATION', taxpayerClassification: 'N', rdoCode: '040',
		address: '123 TEST STREET', address2: 'TEST CITY', zipCode: '1000', category: 'P'
	};
	await page.addInitScript(profile => localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile])), profile);
	const details = `/vat-relief/taxpayers/${profile.id}`;
	await page.goto(details);
	await page.getByRole('link', { name: 'VAT listings', exact: true }).click();
	await expect(page).toHaveURL(details + '/listings');
	await page.getByRole('banner', { name: 'Mobile navigation' }).locator('a.parent').click();
	await expect(page).toHaveURL(details, { timeout: 4000 });
});

test('mobile Alphalist filings return to the profile they were opened from', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(() => localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
		version: 1,
		profiles: [{ id: 'agent', name: 'EXAMPLE AGENT', tin: '123456789', branch: '0000', rdo: '039', classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: '' }],
		filings: [{ id: 'filing', profileId: 'agent', form: '1601EQ', year: 2026, month: 6, amended: false }],
		entries: [], recipients: []
	})));
	const details = '/alphalist/taxpayers/agent';
	await page.goto(details);
	await page.getByRole('link', { name: 'Alphalist filings', exact: true }).click();
	await expect(page).toHaveURL(details + '/filings');
	await page.getByRole('banner', { name: 'Mobile navigation' }).locator('a.parent').click();
	await expect(page).toHaveURL(details, { timeout: 4000 });
});

for (const { path, heading, action } of [
	{ path: `/ebirforms/taxpayers/${taxpayerId}/forms`, heading: 'Tax Returns', action: 'Create return' },
	{ path: '/ebirforms/taxpayers', heading: 'Tax Returns', action: 'New taxpayer' },
	{ path: '/alphalist', heading: 'Alphalist', action: 'New taxpayer' },
	{ path: '/tin-library', heading: 'TIN Library', action: 'Add Taxpayer' },
	{ path: '/vat-relief', heading: 'VAT Relief', action: 'New taxpayer' }
]) {
	test(`${heading} primary action (${action}) fills its row on phones`, async ({ page }, testInfo) => {
		await seedWorkspace(page, 'dark', 'loaded', {}, []);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(path);
		const header = page.getByRole('heading', { name: heading, exact: true }).locator('xpath=ancestor::header');
		const primary = header.getByRole(action === 'Create return' ? 'button' : 'link', { name: action, exact: true });
		await expect(primary).toBeVisible();
		const mobileHeader = (await header.boundingBox())!;
		const mobileAction = (await primary.boundingBox())!;
		await page.screenshot({ path: testInfo.outputPath('mobile.png'), animations: 'disabled' });
		expect(mobileAction.x).toBeCloseTo(mobileHeader.x, 0);
		expect(mobileAction.width).toBeCloseTo(mobileHeader.width, 0);

		for (const width of [320, 411, 480]) {
			await page.setViewportSize({ width, height: 800 });
			expect((await primary.boundingBox())!.width, `${width}px viewport`).toBeCloseTo((await header.boundingBox())!.width, 0);
		}

		await page.setViewportSize({ width: 1440, height: 960 });
		expect((await primary.boundingBox())!.width).toBeLessThan((await header.boundingBox())!.width / 2);
	});
}

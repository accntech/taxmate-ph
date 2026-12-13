import { expect, test } from '@playwright/test';

const asset = '**/tamp-data/taxpayers.json';
const row = { name: 'ALPHA TRADING', type: 'Non-Individual', date: '2023-06-22', state: 'added', rdo: '01 - Example' };
const records = [
	row, { ...row, state: 'removed', date: '2019-12-16', rdo: 'LTS - Sample' },
	{ ...row, name: 'ZULU COMPANY', state: 'existing' }
];

test('shows table skeletons until the first download finishes and keeps the search', async ({ page }, info) => {
	const download = Promise.withResolvers<void>();
	await page.route(asset, async route => {
		if (route.request().method() === 'HEAD') return route.fulfill({ headers: { etag: 'v1' } });
		await download.promise;
		return route.fulfill({ json: records });
	});
	await page.goto('/tamp');
	const region = page.getByRole('region', { name: 'Top Withholding Agents table' });
	const skeletons = region.locator('tbody tr[aria-hidden="true"]');
	await expect(region).toHaveAttribute('aria-busy', 'true');
	await expect(region.getByRole('columnheader')).toHaveCount(5);
	await expect(skeletons.first().locator('.cell-skeleton:visible')).toHaveCount(5);
	await expect(page.getByText(/first download is about 35 MB/)).toBeVisible();
	await expect(page.locator('.taxmate-pagination')).toBeHidden();
	await page.screenshot({ path: info.outputPath('loading.png'), animations: 'disabled' });
	const search = page.getByRole('searchbox');
	await search.fill('zulu');
	download.resolve();
	await expect(region).toHaveAttribute('aria-busy', 'false');
	await expect(skeletons).toHaveCount(0);
	await expect(region.locator('tbody tr')).toHaveCount(1);
	await expect(region.locator('tbody')).toContainText('ZULU COMPANY');
	await expect(search).toBeFocused();
});

test('searches and filters locally and keeps the last valid release after a failed refresh', async ({ page }, info) => {
	let downloads = 0;
	let version = 'v1';
	let checks = 0;
	await page.route(asset, route => {
		if (route.request().method() === 'HEAD') {
			checks++;
			return route.fulfill({ headers: { etag: version } });
		}
		return route.fulfill({ json: ++downloads === 1 ? records : [row, {}] });
	});
	await page.goto('/');
	await page.getByRole('complementary', { name: 'Primary' }).getByRole('link', { name: /^Top Withholding Agents\b/ }).click();
	await expect(page.locator('h1 + p')).toContainText('BIR Top Withholding Agents through Jun 22, 2023 · Status as published · Saved offline');
	const search = page.getByRole('searchbox', { name: 'Search top withholding agents' });
	version = 'invalid';
	await search.fill('Alph Tr');
	const rows = page.locator('tbody tr');
	await expect(rows).toHaveCount(2);
	await expect(rows.first().locator('mark').first()).toHaveText('ALPH');
	await page.getByRole('button', { name: 'Add filter' }).click();
	await page.getByRole('dialog', { name: 'Add filter' }).getByRole('button', { name: 'RDO', exact: true }).click();
	await page.getByRole('searchbox', { name: 'Search RDO' }).fill('LTS');
	await page.getByRole('checkbox', { name: 'LTS - Sample' }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('Removed');
	await page.screenshot({ path: info.outputPath('desktop.png') });
	await expect(page.getByRole('alert')).toContainText('last available list');
	await expect(rows).toContainText('Removed');
	version = 'v1';
	await page.reload();
	await expect(page.getByText(/Saved offline/)).toBeVisible();
	await expect(rows).toHaveCount(3);
	await expect.poll(() => checks).toBe(3);
	expect(downloads).toBe(2);
	await page.unroute(asset);
	await page.context().setOffline(true);
	await search.fill('zulu');
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('ZULU COMPANY');
	await expect(page.getByRole('alert')).toContainText('last available list');
	await expect(rows).toContainText('ZULU COMPANY');
	expect(downloads).toBe(2);
});

test('groups all five fields in the mobile table during retry and after loading, with an optional list view', async ({ page }, info) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.route(asset, route => route.fulfill({ status: 503 }), { times: 2 });
	await page.goto('/');
	await page.getByRole('button', { name: 'More', exact: true }).click();
	await page.getByRole('dialog').getByRole('link', { name: /^Top Withholding Agents\b/ }).click();
	await expect(page.getByRole('alert')).toContainText('Connect to the internet');
	const retry = Promise.withResolvers<void>();
	await page.route(asset, async route => {
		await retry.promise;
		return route.fulfill({ json: records });
	});
	await page.getByRole('button', { name: 'Retry' }).click();
	const firstRow = page.locator('tbody tr').first();
	const headers = page.getByRole('columnheader');
	await expect(headers).toHaveText(['Taxpayer name', 'Status']);
	await expect(firstRow.locator('.cell-skeleton:visible')).toHaveCount(2);
	await page.screenshot({ path: info.outputPath('mobile-loading.png'), animations: 'disabled' });
	await page.getByRole('button', { name: 'Show list view' }).click();
	await expect(headers).toHaveCount(0);
	await expect(firstRow.locator('.cell-skeleton:visible')).toHaveCount(2);
	await page.getByRole('button', { name: 'Show table view' }).click();
	retry.resolve();
	await expect(page.getByText(/Saved offline/)).toBeVisible();
	await expect(headers).toHaveText(['Taxpayer name', 'Status']);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
	await page.screenshot({ path: info.outputPath('mobile.png') });
	await expect(firstRow.getByRole('cell')).toHaveText([/ALPHA TRADING.*RDO 01 - Example.*Non-Individual/s, /Added.*Jun 22, 2023/s]);
	await expect(firstRow.locator('.summary-date')).toBeInViewport({ ratio: 1 });
	await page.getByRole('button', { name: 'Show list view' }).click();
	await expect(headers).toHaveCount(0);
	await expect(page.locator('.summary-date').first()).toHaveText('Jun 22, 2023');
	await expect(page.locator('.summary-date').first()).toBeVisible();
	const cells = firstRow.getByRole('cell');
	expect((await cells.last().boundingBox())!.y).toBeCloseTo((await cells.first().boundingBox())!.y, 0);
	await page.getByRole('button', { name: 'Show table view' }).click();
	await expect(headers).toHaveCount(2);
});

test('keeps long directory records inside the table when rotating a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route(asset, route => route.fulfill({ json: [
		{ ...row, name: 'ANDERSON INTERNATIONAL CORPORATION PHILIPPINES INC.', rdo: '06 - Urdaneta, Pangasinan' },
		{ ...row, name: 'Z'.repeat(50), state: 'removed' }
	] }));
	await page.goto('/tamp');
	const region = page.getByRole('region', { name: 'Top Withholding Agents table' });
	await expect(region).toHaveAttribute('aria-busy', 'false');
	const headers = region.getByRole('columnheader');
	for (const [width, height, count] of [[390, 844, 2], [320, 700, 2], [844, 390, 2], [1280, 800, 5], [390, 844, 2]]) {
		await page.setViewportSize({ width, height });
		await expect(headers).toHaveCount(count);
		await expect.poll(() => region.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
	}
	await headers.first().getByRole('button').click();
	await headers.first().getByRole('button').click();
	await expect(region.locator('tbody tr').first()).toContainText('Z'.repeat(50));
});

test('auto-refreshes after typing and changing pages without downloading an unchanged file', async ({ page }) => {
	const methods: string[] = [];
	let version = 'v1';
	const release = Array.from({ length: 15 }, (_, i) => ({ ...row, name: 'ALPHA ' + String(i).padStart(2, '0') }));
	await page.route(asset, route => {
		const method = route.request().method();
		methods.push(method);
		if (method === 'HEAD') return route.fulfill({ headers: { etag: version } });
		return route.fulfill({ json: release });
	});
	await page.goto('/tamp');
	await expect(page.getByText(/Saved offline/)).toBeVisible();
	const search = page.getByRole('searchbox');
	await search.pressSequentially('alpha');
	await expect.poll(() => methods.slice()).toEqual(['HEAD', 'GET', 'HEAD']);
	release.push({ ...row, name: 'ALPHA 99' });
	version = 'v2';
	await page.getByRole('button', { name: 'Next page' }).click();
	await expect(page.locator('tbody')).toContainText('ALPHA 99');
	await expect(search).toHaveValue('alpha');
	expect(methods).toEqual(['HEAD', 'GET', 'HEAD', 'HEAD', 'GET']);
	await page.reload();
	await expect.poll(() => methods.length).toBe(6);
	await expect(page.locator('.taxmate-pagination .summary')).toContainText('of 16');
	expect(methods.at(-1)).toBe('HEAD');
});

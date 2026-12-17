import { expect, test } from '@playwright/test';

test('publishes the same milestone on both pages and the README badge without JavaScript', async ({ page, request }) => {
	for (const path of ['./', './download/']) {
		await page.setViewportSize({ width: 320, height: 720 });
		await page.goto(path);
		await expect(page.getByText('100 downloads', { exact: true })).toBeVisible();
		await expect(page.getByText(/download clicks/i)).toHaveCount(0);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	}
	const badge = await request.get('./downloads.svg');
	expect(badge.headers()['content-type']).toContain('image/svg+xml');
	expect(await badge.text()).toContain('100 downloads');
});

test('keeps totals below 100 and invalid values private', async () => {
	const { publicDownloadCount } = await import('../src/download-count');
	for (const input of [undefined, '', 0, 99, '99', -5, 100.1, '1e5', '100 downloads', NaN, Infinity, 2 ** 53]) {
		expect(publicDownloadCount(input)).toBeNull();
	}
	expect(publicDownloadCount('100')).toBe(100);
	expect(publicDownloadCount(12345)).toBe(12345);
});

test('reads only the overall download event since tracking began', async () => {
	const { readDownloadCount } = await import('../scripts/read-download-count');
	const requests: Request[] = [];
	const count = await readDownloadCount('taxmate-test', 'example', async (input, init) => {
		requests.push(new Request(input, init));
		return Response.json({ total_events: 1234, total: 1234, stats: [] });
	});
	expect(count).toBe(1234);
	expect(requests).toHaveLength(1);
	const url = new URL(requests[0].url);
	expect(url.origin + url.pathname).toBe('https://taxmate-test.goatcounter.com/api/v0/stats/total');
	expect(url.searchParams.get('include_paths')).toBe('download');
	expect(url.searchParams.get('path_by_name')).toBe('true');
	expect(url.searchParams.get('start')).toBe('2026-12-16T00:00:00Z');
	expect(requests[0].headers.get('Authorization')).toBe('Bearer example');
	expect(requests[0].redirect).toBe('error');
});

test('withholds small totals, ignores missing credentials and rejects invalid stats', async () => {
	const { readDownloadCount } = await import('../scripts/read-download-count');
	const disabled = async () => { throw new Error('unexpected request'); };
	expect(await readDownloadCount('taxmate-test', '', disabled)).toBeNull();
	expect(await readDownloadCount('other.example/test', 'example', disabled)).toBeNull();
	expect(await readDownloadCount('taxmate-test', 'example', async () => Response.json({ total_events: 99 }))).toBeNull();
	for (const response of [new Response(null, { status: 403 }), Response.json({ total: 150 }), Response.json({ total_events: '150' })]) {
		await expect(readDownloadCount('taxmate-test', 'example', async () => response)).rejects.toThrow();
	}
});

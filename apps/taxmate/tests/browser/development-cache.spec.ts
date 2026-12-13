import { expect, test } from '@playwright/test';

test('serves optimized UI modules from the test cache with revalidation', async ({ page }) => {
	const optimizedModule = page.waitForResponse(response =>
		new URL(response.url()).pathname.endsWith('/@ui-sdk_svelte_tooltip.js')
	);
	await page.goto('/');
	const response = await optimizedModule;
	expect(response.ok()).toBe(true);
	const url = new URL(response.url());
	expect(url.pathname).toContain(`/node_modules/.vite-browser-test-${url.port}/deps/`);
	expect(response.headers()['cache-control']).toBe('no-cache');
	await expect(page.getByRole('link', { name: 'Open Tax Returns', exact: true })).toBeVisible();
});

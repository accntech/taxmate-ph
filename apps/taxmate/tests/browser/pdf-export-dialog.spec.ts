import { expect, test } from '@playwright/test';
import { openSavedReturn, seedWorkspace, taxpayerId } from './fixtures';

test('Android hides unsupported PDF exports on the list and editor', async ({ page }) => {
	await seedWorkspace(page);
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'userAgent', { value: 'Android' });
	});
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const actions = page.getByRole('button', { name: /^More actions for BIR Form/ });
	await expect(actions).toBeVisible({ timeout: 15_000 });
	await actions.click();
	await expect(page.getByRole('menuitem', { name: 'Print PDF' })).toHaveCount(0);

	await openSavedReturn(page);
	await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole('button', { name: 'Print PDF', exact: true, includeHidden: true })).toHaveCount(0);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole('button', { name: 'More return actions' }).click();
	await expect(page.getByRole('menuitem', { name: 'Print PDF' })).toHaveCount(0);
});

test('Sending settings omit the workpaper email form', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.getByRole('link', { name: 'Settings', exact: true }).click();
	await expect(page.getByText('Submission method', { exact: true })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Workpaper email' })).toHaveCount(0, { timeout: 1500 });
});

test('Print PDF uses bundled legacy artwork and asks only where to save', async ({ page }) => {
	await seedWorkspace(page);
	const loadedArtwork = new Set<string>();
	page.on('response', response => {
		const { pathname } = new URL(response.url());
		if (response.ok() && pathname.startsWith('/forms/')) loadedArtwork.add(pathname);
	});
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const actions = page.getByRole('button', { name: /^More actions for BIR Form/ });
	await expect(actions).toBeVisible({ timeout: 15_000 });
	await page.evaluate(() => {
		const state = window as any;
		Object.assign(state, { isTauri: true, pdfDialogs: [] });
		const native = state.__TAURI_INTERNALS__;
		native.transformCallback = () => 1;
		native.unregisterCallback = () => {};
		const invoke = native.invoke;
		native.invoke = async (command: string, args: any) => {
			if (command === 'plugin:dialog|open' || command === 'plugin:dialog|save') {
				state.pdfDialogs.push(command);
				return command === 'plugin:dialog|save' ? '/tmp/synthetic-return.pdf' : null;
			}
			if (command === 'export_form_pdf') {
				state.exportedPdfHtml = args.request.html;
				state.exportedPdfJobId = args.request.jobId;
				return { path: '/tmp/synthetic-return.pdf' };
			}
			if (command === 'open_generated_pdf') {
				state.openedPdfJobId = args.jobId;
				return;
			}
			return invoke(command, args);
		};
	});
	await actions.click();
	await page.getByRole('menuitem', { name: 'Print PDF' }).click();
	await expect.poll(() => page.evaluate(() => (window as any).pdfDialogs), { timeout: 1500 })
		.toEqual(['plugin:dialog|save']);
	const dialog = page.getByRole('dialog', { name: 'Open generated PDF?' });
	await expect(dialog.getByRole('button', { name: 'Not now' })).toBeVisible({ timeout: 15_000 });
	await expect(dialog.getByRole('button', { name: 'Email PDF' })).toHaveCount(0, { timeout: 1500 });
	const html = await page.evaluate(() => (window as any).exportedPdfHtml as string);
	expect(html).toContain('Machine Validation/Revenue Official Receipt Details');
	expect(html).toContain('data:image/png;base64,');
	expect(loadedArtwork.size).toBeGreaterThan(0);
	await dialog.getByRole('button', { name: 'Open PDF', exact: true }).click();
	await expect.poll(() => page.evaluate(() => (window as any).openedPdfJobId))
		.toBe(await page.evaluate(() => (window as any).exportedPdfJobId));
});

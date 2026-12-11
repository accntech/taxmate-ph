import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { printSavedReturn } from './helpers/return-pdf';

test('a failed PDF write closes the temporary print page', async ({ page }, testInfo) => {
	await page.setContent('<div role="dialog" aria-label="Open generated PDF?">Saved</div>');
	await page.evaluate(() => {
		Object.assign(window, {
			__TAURI_INTERNALS__: {},
			returnPdfReport: '<h1>Print preview</h1>'
		});
	});

	// A directory cannot receive PDF bytes, so Chromium's real file write fails.
	const directory = testInfo.outputPath('directory');
	await mkdir(directory, { recursive: true });
	const originalPages = page.context().pages();
	await expect(printSavedReturn(page, '0605', directory, () => Promise.resolve())).rejects.toMatchObject({ code: 'EISDIR' });
	expect(page.context().pages()).toEqual(originalPages);
});

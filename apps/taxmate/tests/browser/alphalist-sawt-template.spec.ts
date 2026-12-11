import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readWorkbook } from 'minkexcel';

async function downloadSawtTemplate(page: Page, returnCode: string) {
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import records', exact: true });
	expect(await dialog.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter)).toBe('blur(2px)');
	await expect(dialog.getByRole('button', { name: /^(Download 2307 template|(Change|Set) return form)$/ })).toHaveCount(0);
	const pending = page.waitForEvent('download');
	await dialog.getByRole('button', { name: `Download ${returnCode} SAWT template`, exact: true }).click();
	const download = await pending;
	expect(download.suggestedFilename()).toBe(`${returnCode}-template.xlsx`);
	const workbook = await readWorkbook(await readFile(await download.path()));
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	const guide = workbook.getWorksheet('Instructions')!;
	const rows: string[][] = [];
	guide.eachRow(row => rows.push(row.values.slice(1).map(String)));
	return rows;
}

for (const { code, atc } of [{ code: '1701', atc: 'WI010' }, { code: '2550Q', atc: 'WV010' }] as const) {
	test(`downloads the ${code} SAWT template from Alphalist`, async ({ page }) => {
		await page.addInitScript(code => {
			localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
				version: 1, recipients: [], entries: [],
				profiles: [{
					id: 'agent', name: 'Example Services Corporation', tin: '001234563', branch: '0008', rdo: '040',
					classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
				}],
				filings: [{ id: 'sawt', profileId: 'agent', form: 'SAWT', sawtReturn: code, year: 2025, month: 3, amended: false }]
			}));
		}, code);
		await page.goto('/alphalist/filings/sawt');
		const guide = await downloadSawtTemplate(page, code);
		expect(guide.flat().join(' ')).toContain(`BIR Form ${code}`);
		expect(guide.some(row => row[0] === 'ATC' && row[2] === atc)).toBe(true);
	});
}

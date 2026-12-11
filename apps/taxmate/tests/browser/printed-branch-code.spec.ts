import { expect, test } from '@playwright/test';

test('June 2013 branch codes preserve significant digits in four printed boxes', async ({ page }) => {
	await page.goto('/');
	const results = await page.evaluate(async () => {
		const path = '/src/lib/printing/branch-code-boxes.ts';
		const { fillFourBranchCodeBoxes } = await import(/* @vite-ignore */ path) as typeof import('../../src/lib/printing/branch-code-boxes');
		const output: Array<{ input: string; cells: (string | null)[]; pair: boolean }> = [];
		for (const dynamic of [false, true]) {
			const field = document.createElement('div');
			if (dynamic) field.setAttribute('data-print-branch-boxes','');
			else for (let index = 0; index < 4; index++) field.append(document.createElement('i'));
			for (const input of ['123','0008','01234','12345','12x']) {
				fillFourBranchCodeBoxes(field,input);
				output.push({input,cells:Array.from(field.children, e => e.textContent),pair:field.firstElementChild!.classList.contains('print-branch-box-pair')});
			}
		}
		return output;
	});
	const cells = [['0','1','2','3'],['0','0','0','8'],['1','2','3','4'],['12','3','4','5'],['','','','']];
	expect(results.map(row => row.cells)).toEqual([...cells,...cells]);
	expect(results.filter(row => row.pair).map(row => row.input)).toEqual(['12345']);
});

import { expect, test, type Page } from '@playwright/test';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { captureTestPdfs, seedWorkspace, taxpayerId } from './fixtures';

async function printDraft(page: Page, code: string, draft: Record<string, string>) {
	const values = Object.fromEntries(Object.entries(draft).map(([key, value]) => [`frm${code}:${key}`, value]));
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'structured-excise',
		taxpayerId,
		formCode: code,
		returnPeriod: '',
		status: 'Draft',
		finalFlag: '0',
		updatedAt: 1794441600000,
		values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=structured-excise`);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = bridge.invoke;
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-structured-excise-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'structuredExcisePrint', args.request);
				return { status: 'exported', path: '/tmp/taxmate-structured-excise-test.pdf' };
			}
			return invoke(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'structuredExcisePrint') as PdfExportRequest);
	const print = await page.context().newPage();
	await print.setContent(html);
	await print.emulateMedia({ media: 'print' });
	return print;
}

const slot = (page: Page, id: string) => page.locator(`[id="${id}"]`);

test('2200Av2020 binds consolidated same-period removals to the dated row and the original total', async ({ page }, info) => {
	const print = await printDraft(page, '2200Av2020', {
		returnDate: '2024-01-31', paymentManner: 'actual', 'schedule1-3:count': '2',
		'schedule1-3:1:atc': 'XA056', 'schedule1-3:1:taxableQuantity': '10',
		'schedule1-3:2:atc': 'XA056', 'schedule1-3:2:taxableQuantity': '2'
	});
	await expect(print.getByText('Fermented liquor — upper price bracket', { exact: true })).toBeVisible();
	await expect(slot(print, 'frm2200Av2020:txtSched1_3A_2024B_Taxable')).toHaveValue('12');
	await expect(slot(print, 'frm2200Av2020:txtSched1_3A_2024B_Due')).toHaveValue('516.00');
	await expect(slot(print, 'frm2200Av2020:txtSched1_TotalDue')).toHaveValue('516.00');
	await expect(print.locator('.return-workpaper')).toHaveCount(0);
	if (captureTestPdfs) await print.pdf({ path: info.outputPath('2200Av2020-populated.pdf'), preferCSSPageSize: true });
});

test('2200Tv2020 puts tobacco quantity in its applicable year and carries the same amount to page 3', async ({ page }, info) => {
	const print = await printDraft(page, '2200Tv2020', {
		returnDate: '2022-03-10', paymentManner: 'actual', 'schedule1-2:count': '1',
		'schedule1-2:1:atc': 'XT155', 'schedule1-2:1:taxableQuantity': '10'
	});
	await expect(slot(print, 'frm2200Tv2020:txtSched1_4B_2022_Taxable')).toHaveValue('10');
	await expect(slot(print, 'frm2200Tv2020:txtSched1_4B_2022_Due')).toHaveValue('550.00');
	await expect(slot(print, 'frm2200Tv2020:txtSched1_4B_2021_Due')).toHaveValue('0.00');
	await expect(slot(print, 'frm2200Tv2020:txtSched1_TotalDue')).toHaveValue('550.00');
	await expect(print.locator('.return-workpaper')).toHaveCount(0);
	if (captureTestPdfs) await print.pdf({ path: info.outputPath('2200Tv2020-populated.pdf'), preferCSSPageSize: true });
});

test('2200ANv2018 prints units and basis in the matching ATC rows', async ({ page }, info) => {
	const print = await printDraft(page, '2200ANv2018', {
		returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1a:count': '1',
		'schedule1a:1:atc': 'XG022', 'schedule1a:1:taxableUnits': '1', 'schedule1a:1:taxableValue': '700000',
		'schedule1b:count': '1', 'schedule1b:1:atc': 'XG110',
		'schedule1b:1:taxableUnits': '2', 'schedule1b:1:taxableValue': '1000'
	});
	await expect(slot(print, 'frm2200ANv2018:txtXG022Taxable1')).toHaveValue('1');
	await expect(slot(print, 'frm2200ANv2018:txtXG022Taxable2')).toHaveValue('700,000.00');
	await expect(slot(print, 'frm2200ANv2018:txtXG110TaxDue')).toHaveValue('200.00');
	await expect(slot(print, 'frm2200ANv2018:txtSchedule1C')).toHaveValue('70,200.00');
	await expect(print.locator('.return-workpaper')).toHaveCount(0);
	const front = print.locator('[data-packaged-code="2200ANv2018"][data-source-page="1"] #formPaper');
	const schedule = print.locator('[data-packaged-code="2200ANv2018"][data-source-page="2"]');
	await expect(schedule.getByRole('img', { name: '2200-AN 01/18ENCS P2' })).toBeVisible();
	const frame = schedule.locator('#formPaper');
	const [frontBounds, scheduleBounds] = await Promise.all([front.boundingBox(), frame.boundingBox()]);
	expect(scheduleBounds!.x).toBeCloseTo(frontBounds!.x, 0);
	expect(scheduleBounds!.width).toBeCloseTo(frontBounds!.width, 0);
	const metrics = await schedule.evaluate(section => {
		const paper = section.querySelector('#formPaper')!;
		const bounds = paper.getBoundingClientRect();
		const controls = ['txtXG022TaxDue', 'txtBasicExciseTaxDue', 'txtXG110TaxDue', 'txtBasicExciseTaxDueNonEssentialGoods', 'txtSchedule1C'];
		const edges = controls.map(id => section.querySelector(`[id="frm2200ANv2018:${id}"]`)!.getBoundingClientRect());
		const sections = [...section.querySelectorAll('[data-package-root="Page2"] > table > tbody > tr > td > table')];
		return {
			border: getComputedStyle(paper, '::after').borderRightStyle,
			inset: bounds.right - Math.max(...sections.map(table => table.getBoundingClientRect().right)),
			dueOffset: Math.max(...edges.map(box => box.left)) - Math.min(...edges.map(box => box.left))
				+ Math.max(...edges.map(box => box.right)) - Math.min(...edges.map(box => box.right))
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.inset).toBeGreaterThan(1);
	expect(metrics.dueOffset).toBeLessThan(1);
	if (captureTestPdfs) await print.pdf({ path: info.outputPath('2200ANv2018-populated.pdf'), preferCSSPageSize: true });
});

test('2200Pv2020 keeps both petroleum quantity bands and the excise due together', async ({ page }, info) => {
	const print = await printDraft(page, '2200Pv2020', {
		returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1:count': '1',
		'schedule1:1:atc': 'XP010', 'schedule1:1:place': 'Training Terminal C',
		'schedule1:1:local': '100', 'schedule1:1:imported': '20', 'schedule1:1:exports': '30'
	});
	await expect(slot(print, 'frm2200P:txtSched1PlaceOfRemoval1')).toHaveValue('Training Terminal C');
	await expect(slot(print, 'frm2200P:txtSched1LocalManuProd1')).toHaveValue('100');
	await expect(slot(print, 'frm2200P:txtSched1Imported1')).toHaveValue('20');
	await expect(slot(print, 'frm2200P:txtSched1Exports1')).toHaveValue('30');
	await expect(slot(print, 'frm2200P:txtSched1BasicExciseTaxDue1')).toHaveValue('1,200.00');
	await expect(print.locator('.return-workpaper')).toHaveCount(0);
	if (captureTestPdfs) await print.pdf({ path: info.outputPath('2200Pv2020-populated.pdf'), preferCSSPageSize: true });
});

test('2200AN references an overflow subtotal and prints the base row only once', async ({ page }, info) => {
	const print = await printDraft(page, '2200AN', {
		returnDate: '2015-03-10', paymentManner: 'actual', 'schedule1:count': '2',
		'schedule1:1:atc': 'XG022', 'schedule1:1:taxableUnits': '2', 'schedule1:1:taxableValue': '1400000',
		'schedule1:2:atc': 'XG021', 'schedule1:2:taxableUnits': '1', 'schedule1:2:taxableValue': '500000'
	});
	await expect(slot(print, 'frm2200AN:sched1Atc0')).toHaveValue('XG022');
	await expect(slot(print, 'frm2200AN:totalTaxDue')).toHaveValue('74,000.00');
	await expect(print.getByText(/includes 10,000\.00 on the Schedule 1 continuation/i)).toBeVisible();
	const schedule = print.locator('[data-packaged-code="2200AN"][data-source-page="2"]');
	const metrics = await schedule.evaluate(section => {
		const frame = section.querySelector('#formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const front = document.querySelector('[data-packaged-code="2200AN"][data-source-page="1"] #formPaper')!.getBoundingClientRect();
		const code = section.querySelector<HTMLInputElement>('[id="frm2200AN:sched1Atc0"]')!;
		const context = document.createElement('canvas').getContext('2d')!;
		context.font = getComputedStyle(code).font;
		const due = section.querySelector('[id="frm2200AN:sched1ExciseTaxDue0"]')!.getBoundingClientRect();
		const total = section.querySelector('[id="frm2200AN:totalTaxDue"]')!.getBoundingClientRect();
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			railOffset: Math.max(Math.abs(front.left - bounds.left), Math.abs(front.right - bounds.right)),
			atcSpace: code.clientWidth - context.measureText(code.value).width,
			totalOffset: Math.abs(due.left - total.left) + Math.abs(due.right - total.right)
		};
	});
	expect(metrics.border).toBe('solid');
	expect(metrics.railOffset).toBeLessThan(1);
	expect(metrics.atcSpace).toBeGreaterThan(6);
	expect(metrics.totalOffset).toBeLessThan(1);
	const attachment = print.locator('.packaged-schedule-continuation');
	const attachmentPage = print.locator('.return-workpaper[data-workpaper-code="2200AN"]').filter({ has: attachment });
	await expect(attachmentPage.locator('header')).toBeHidden();
	await expect(attachment.getByRole('heading', { name: /^SCHEDULE 1 SUMMARY OF REMOVALS/ })).toBeVisible();
	await expect(attachment).toContainText('XG021');
	await expect(attachment).not.toContainText('XG022');
	await expect(attachment.getByText('Subtotal of entries on this attachment', { exact: true })).toBeVisible();
	await expect(attachment.locator('[data-package-total]')).toHaveText('10,000.00');
	const attachmentMetrics = await attachment.evaluate(section => {
		const frame = section.closest('.return-workpaper')!;
		const previous = document.querySelector('[data-packaged-code="2200AN"][data-source-page="2"] #formPaper')!;
		const bounds = frame.getBoundingClientRect();
		const schedule = previous.getBoundingClientRect();
		const due = section.querySelector('[data-package-column="8"]')!.getBoundingClientRect();
		const primaryDue = previous.querySelector('[id="frm2200AN:sched1ExciseTaxDue0"]')!.parentElement!.getBoundingClientRect();
		const subtotal = section.querySelector('[data-package-total]')!.getBoundingClientRect();
		return {
			border: getComputedStyle(frame, '::after').borderRightStyle,
			frameOffset: Math.max(Math.abs(bounds.left - schedule.left), Math.abs(bounds.right - schedule.right)),
			dueOffset: Math.abs(primaryDue.left - due.left),
			subtotalOffset: Math.abs(subtotal.left - due.left) + Math.abs(subtotal.right - due.right)
		};
	});
	expect(attachmentMetrics.border).toBe('solid');
	expect(attachmentMetrics.frameOffset).toBeLessThan(1);
	expect(attachmentMetrics.dueOffset).toBeLessThan(1);
	expect(attachmentMetrics.subtotalOffset).toBeLessThan(1);
	if (captureTestPdfs) await print.pdf({ path: info.outputPath('2200AN-populated.pdf'), preferCSSPageSize: true });
});

test('2200Av2020 preserves an unmatched rate as a separately identified amount', async ({ page }) => {
	const print = await printDraft(page, '2200Av2020', {
		returnDate: '2024-01-31', paymentManner: 'actual', 'schedule1-3:count': '2',
		'schedule1-3:1:atc': 'XA056', 'schedule1-3:1:taxableQuantity': '10',
		'schedule1-3:2:atc': 'XA056', 'schedule1-3:2:taxableQuantity': '2', 'schedule1-3:2:rateOverride': '44'
	});
	await expect(slot(print, 'frm2200Av2020:txtSched1_3A_2024B_Due')).toHaveValue('430.00');
	await expect(slot(print, 'frm2200Av2020:txtSched1_TotalDue')).toHaveValue('518.00');
	await expect(print.getByText(/includes 88\.00 on the Schedule 1 continuation/i)).toBeVisible();
	const attachment = print.locator('.packaged-schedule-continuation');
	await expect(attachment.locator('tr[data-packaged-schedule-record]')).toHaveCount(1);
	await expect(attachment.getByText('Subtotal of entries on this attachment', { exact: true })).toBeVisible();
	await expect(attachment.locator('[data-package-total]')).toHaveText('88.00');
});

test('2200Pv2020 retains site and product details for an ATC outside the fixed grid', async ({ page }) => {
	const print = await printDraft(page, '2200Pv2020', {
		returnDate: '2024-03-10', paymentManner: 'actual', 'schedule1:count': '2',
		'schedule1:1:atc': 'XP010', 'schedule1:1:local': '100',
		'schedule1:2:atc': 'other', 'schedule1:2:otherAtc': 'XP999',
		'schedule1:2:otherDescription': 'Sample petroleum product', 'schedule1:2:otherUnit': 'Litre',
		'schedule1:2:place': 'Training Terminal Z', 'schedule1:2:local': '20',
		'schedule1:2:rateOverride': '2.5'
	});
	await expect(slot(print, 'frm2200P:txtSched1BasicExciseTaxDue1')).toHaveValue('1,000.00');
	await expect(slot(print, 'frm2200P:txtSched1TotalTaxDue')).toHaveValue('1,050.00');
	await expect(print.getByText(/includes 50\.00 on the Schedule 1 continuation/i)).toBeVisible();
	const attachment = print.locator('.packaged-schedule-continuation');
	await expect(attachment.locator('tr[data-packaged-schedule-record]')).toHaveCount(1);
	await expect(attachment).toContainText('XP999');
	await expect(attachment).toContainText('Sample petroleum product');
	await expect(attachment).toContainText('Training Terminal Z');
	await expect(attachment.locator('[data-package-total]')).toHaveText('50.00');
});

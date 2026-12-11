import { expect, test, type BrowserContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import type { PdfExportRequest } from '../../src/lib/tauri/pdf-export';
import { seedWorkspace, taxpayerId } from './fixtures';

const printTaxpayer = {
	tin1: taxpayerId.slice(0, 3),
	tin2: taxpayerId.slice(3, 6),
	tin3: taxpayerId.slice(6, 9),
	branchCode: taxpayerId.slice(9),
	taxpayerName: 'Example Services Corporation'
};
const { tin1, tin2, tin3, branchCode } = printTaxpayer;
const printedTin = new RegExp([tin1, tin2, tin3, branchCode.padStart(5, '0')].join('[\\s/-]*'));

async function printDraft(context: BrowserContext, code: string, values: Record<string, string>) {
	const page = await context.newPage();
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', printTaxpayer, [{
		id: 'print-review', taxpayerId, formCode: code, status: 'Draft', finalFlag: '0',
		returnPeriod: '', updatedAt: 1794441600000, values
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?return=print-review`);
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		const original = bridge.invoke;
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		bridge.invoke = async (command: string, args: { request: PdfExportRequest }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-print-review.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'printReviewRequest', args.request);
				return { status: 'exported', path: '/tmp/taxmate-print-review.pdf' };
			}
			return original(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const { html } = await page.evaluate(() => Reflect.get(window, 'printReviewRequest') as PdfExportRequest);
	const print = await context.newPage();
	try {
		await print.setContent(html);
		const pdf = await print.pdf({ preferCSSPageSize: true, printBackground: true });
		return execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' }).split('\f');
	} finally {
		await print.close();
		await page.close();
	}
}

const capitalCases = [
	['1706', 'II420', 'IC420', {
		transactionDate: '2017-08-15', transactionKind: 'cash', sellingPrice: '420000',
		propertyLocation: 'Sample City', classification: 'commercial'
	}],
	['1707', 'II030', 'IC110', {
		transactionDate: '2017-08-15', transactionKind: 'cash', stockRows: '1', stockName1: 'Sample Shares',
		stockQuantity1: '10', stockValue1: '300000'
	}],
	['1707v2018', 'II030', 'IC110', {
		transactionDate: '2019-08-15', transactionKind: 'cash', stockRows: '1', stockName1: 'Sample Shares',
		stockQuantity1: '10', stockValue1: '300000'
	}],
	['1707v2021', 'II030', 'IC110', {
		transactionDate: '2024-08-15', transactionKind: 'cash', stockRows: '1', stockName1: 'Sample Shares',
		stockQuantity1: '10', stockValue1: '300000'
	}],
	['1707Av2021', 'II030', 'IC110', {
		yearEnded: '2024-12-31', gainsRows: '1', gainsDate1: '2024-08-15', gainsStock1: 'Sample Shares',
		gainsPrice1: '300000', gainsCost1: '120000'
	}]
] as const;

for (const [code, individual, corporation, draft] of capitalCases) {
	test(`${code} prints both fixed ATCs on the populated return`, async ({ context }) => {
		const values = Object.fromEntries(Object.entries({ ...draft, atc: corporation }).map(([field, value]) => [`frm${code}:${field}`, value]));
		const [first] = await printDraft(context, code, values);
		const compact = first.replace(/\s+/g, '');
		expect.soft(compact).toContain(individual);
		expect.soft(compact).toContain(corporation);
		if (code === '1707Av2021') {
			expect.soft(first).toMatch(/15\s*%(?!\s*%)/);
			expect.soft(first).not.toMatch(/15\s*%\s*%/);
		}
	});
}

const exciseCases = [
	['2200ANv2018', '2200-AN', 1, '2024-03-10', '70,000.00', {
		'schedule1a:count': '1', 'schedule1a:1:atc': 'XG022', 'schedule1a:1:taxableUnits': '1',
		'schedule1a:1:taxableValue': '700000'
	}],
	['2200Cv2018', '2200-C', 1, '2024-03-10', '75.00', {
		'schedule1:count': '1', 'schedule1:1:excisableReceipts': '1000', 'schedule1:1:vatExemptReceipts': '500'
	}],
	['2200Mv2018', '2200-M', 1, '2019-03-10', '200.00', {
		'schedule1:count': '1', 'schedule1:1:atc': 'XM010', 'schedule1:1:taxableVolume': '2'
	}],
	['2200Pv2020', '2200-P', 1, '2024-03-10', '1,200.00', {
		'schedule1:count': '1', 'schedule1:1:atc': 'XP010', 'schedule1:1:local': '100',
		'schedule1:1:imported': '20', 'schedule1:1:exports': '30'
	}],
	['2200Tv2020', '2200-T', 2, '2022-03-10', '550.00', {
		'schedule1-2:count': '1', 'schedule1-2:1:atc': 'XT155', 'schedule1-2:1:taxableQuantity': '10'
	}]
] as const;

for (const [code, form, scheduleCount, returnDate, due, draft] of exciseCases) {
	test(`${code} prints the taxpayer identity on each populated base schedule`, async ({ context }) => {
		const values = Object.fromEntries(Object.entries({ ...draft, returnDate, paymentManner: 'actual' })
			.map(([field, value]) => [`frm${code}:${field}`, value]));
		const [first, ...pages] = await printDraft(context, code, values);
		expect(first).toContain(due);
		expect(pages.length).toBeGreaterThanOrEqual(scheduleCount);
		for (const sheet of pages.slice(0, scheduleCount)) {
			expect(sheet).toContain(form);
			const identity = sheet.slice(0, sheet.indexOf('Part V') > 0 ? sheet.indexOf('Part V') : 1600);
			expect.soft(identity).toContain(printTaxpayer.taxpayerName);
			expect.soft(identity).toMatch(printedTin);
		}
		if (code === '2200Mv2018') {
			const rateMatches = pages[0].match(/P\s*(?:50|100|150)\s*\/\s*MT/g) ?? [];
			expect.soft(rateMatches).toHaveLength(6);
			expect.soft(pages[0]).toMatch(/\b4%/);
			expect.soft(pages[0]).toMatch(/\b6%/);
			expect.soft(pages[0]).toMatch(/\b0%/);
		}
		if (code === '2200Cv2018') expect.soft(first).not.toMatch(/Select (?:Region|Province|City)/i);
	});
}

test('2000 excludes the ATC entry instruction from a populated PDF', async ({ context }) => {
	const [first] = await printDraft(context, '2000', {
		'frm2000:txtMonth1': '06', 'frm2000:txtDate': '30', 'frm2000:txtForYr': '2017',
		'frm2000:optSection': 'A', 'frm2000:txtATC': 'DS101', 'frm2000:txt12B': '10000'
	});
	expect(first).toContain('10,000.00');
	expect(first).not.toMatch(/click on the ATC link/i);
});

test('2000OTv2018 labels its second populated page as page 2', async ({ context }) => {
	const [, second] = await printDraft(context, '2000OTv2018', {
		'frm2000OT:txtTransactionDate': '2024-06-30', 'frm2000OT:ATC': 'DO122',
		'frm2000OT:txtRDOCode': '040', 'frm2000OT:optParty': '2',
		'frm2000OT:txtOtherName': 'Example Buyer', 'frm2000OT:txtOtherTIN': '002-345-678-00009',
		'frm2000OT:rbTransNature': 'capital', 'frm2000OT:txtRealLocation': 'Example Street, Example City',
		dstOnceRealRows: '1', 'frm2000OT:sched1A:txtLoc0': 'Example Street',
		'frm2000OT:sched1A:txtFMVCol10': '100000', 'frm2000OT:sched1A:txtFMVCol20': '150001',
		'frm2000OT:Sched2:txtGrossSellingPrice': '130000'
	});
	expect(second).toContain('Example Street');
	expect(second).toMatch(/^ +Page 2(?: +|$)/m);
	expect(second).not.toMatch(/^ +Page 1(?: +|$)/m);
});

import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readWorkbook } from 'minkexcel';
import { seedWorkspace, taxpayerId } from './fixtures';

type Response = {
	ok: boolean;
	result?: { controls?: { target: string; controlId: string; actions: string[] }[]; fileId?: string; status?: string; filename?: string; base64?: string; nextOffset?: number };
	error?: string;
};

function request(page: Page, payload: Record<string, unknown>) {
	return page.evaluate(payload => Reflect.get(window, 'sendUiAgentRequest')(payload) as Promise<Response>, payload);
}

async function setup(page: Page, workspaces: Record<string, unknown>) {
	await page.routeWebSocket('**/*', socket => socket.close());
	await page.setViewportSize({ width: 1440, height: 840 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, undefined, { uiAgent: true });
	await page.addInitScript(data => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = async (command: string, ...args: unknown[]) => {
			if (['alphalist_load_workspace', 'relief_load_workspace', 'load_tin_library'].includes(command)) {
				return { data: data[command] ?? null, revision: 'test-revision' };
			}
			return invoke(command, ...args);
		};
	}, workspaces);
}

async function exportFile(page: Page, label: string) {
	const query = await request(page, { method: 'query', text: label });
	expect(query.result?.controls).toEqual(expect.arrayContaining([
		expect.objectContaining({ target: label, actions: expect.arrayContaining(['export_file']) })
	]));
	const controlId = query.result?.controls?.find(control => control.target === label)?.controlId;
	expect(controlId).toEqual(expect.any(String));
	const started = await request(page, { method: 'act', target: label, action: 'export_file', args: { controlId } });
	expect(started).toMatchObject({ ok: true, result: { fileId: expect.any(String), status: 'pending' } });
	const fileId = started.result!.fileId!;
	const read = (offset: number) => request(page, {
		method: 'act', target: 'Read exported file', action: 'read_file', args: { fileId, offset }
	});
	let result: Response | undefined;
	await expect.poll(async () => (result = await read(0)).result?.status).toMatch(/^(ready|failed)$/);
	expect(result).toMatchObject({ ok: true, result: { status: 'ready' } });
	const filename = result?.result?.filename;
	const chunks = [];
	while (true) {
		expect(result?.result?.base64).toEqual(expect.any(String));
		chunks.push(Buffer.from(result!.result!.base64!, 'base64'));
		const nextOffset = result!.result!.nextOffset;
		if (nextOffset === undefined) break;
		result = await read(nextOffset);
	}
	await expect(request(page, {
		method: 'act', target: 'Read exported file', action: 'release_file', args: { fileId }
	})).resolves.toMatchObject({ ok: true, result: { status: 'released' } });
	return { filename, bytes: Buffer.concat(chunks) };
}

test('the agent receives VAT DAT, template, and quarterly ZIP bytes', async ({ page }) => {
	await setup(page, { relief_load_workspace: {
		version: 1,
		owners: [{ id: taxpayerId, tin: '001234563', branch: '0008', registered: 'Example Services Corporation', rdo: '040', address1: '123 Example Street', start: '1' }],
		months: { [taxpayerId + ':2025-03:S']: {
			archived: false, noncreditable: '0.00',
			rows: [{ id: '517d9a2e-58b5-4e04-8e92-fd9ffae6054d', tin: '999002222', registered: 'Synthetic Customer', taxable: '100.00', vat: '12.00' }]
		} }
	} });
	await page.goto(`/vat-relief/taxpayers/${taxpayerId}/listings/2025-03/sales`);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.getByRole('button', { name: 'More listing actions', exact: true }).click();
	await expect(page.getByRole('menuitem', { name: 'Export DAT', exact: true })).toBeVisible();
	const result = await exportFile(page, 'Export DAT');
	expect(result.filename).toBe('001234563S032025.DAT');
	expect(result.bytes.toString()).toContain('D,S,"999002222","Synthetic Customer"');

	await page.getByRole('menuitem', { name: 'Import Excel', exact: true }).click();
	const template = await exportFile(page, 'Download blank template');
	expect(template.filename).toBe('sales-template.xlsx');
	expect((await readWorkbook(template.bytes)).getWorksheet('Sales')).toBeDefined();

	await page.goto(`/vat-relief/taxpayers/${taxpayerId}/listings`);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.getByRole('button', { name: 'Generate', exact: true }).click();
	const quarter = await exportFile(page, 'Download ZIP');
	expect(quarter.filename).toBe('vat-relief-2025-01-2025-03.zip');
	const files = unzipSync(quarter.bytes);
	expect(Buffer.from(files['vat-relief-output/DAT Files/001234563S032025.DAT']).toString())
		.toContain('D,S,"999002222","SYNTHETIC CUSTOMER"');
	expect(Object.keys(files)).toContainEqual(expect.stringMatching(/\.xlsx$/));
});

test('the agent receives the correct Alphalist template and filing ZIP bytes', async ({ page }) => {
	await setup(page, { alphalist_load_workspace: {
		version: 1, recipients: [],
		entries: [{ id: 'recipient', filingId: 'sawt', schedule: 'D1', values: {
			tin: '999002222', branch_code: '0005', registered_name: 'Synthetic Customer', atc_code: 'WI010',
			tax_rate: '2.00', income_payment: '10000.00', actual_amt_wthld: '200.00'
		} }],
		profiles: [{
			id: taxpayerId, name: 'Example Services Corporation', tin: '001234563', branch: '0008',
			rdo: '040', classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
		}],
		filings: [{ id: 'sawt', profileId: taxpayerId, form: 'SAWT', sawtReturn: '1701', year: 2025, month: 3, amended: false }]
	} });
	await page.goto('/alphalist/filings/sawt');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const label = 'Download 1701 SAWT template';
	await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
	const result = await exportFile(page, label);
	expect(result.filename).toBe('1701-template.xlsx');
	const workbook = await readWorkbook(result.bytes);
	const rows: string[] = [];
	workbook.getWorksheet('Instructions')!.eachRow(row => rows.push(row.values.slice(1).map(String).join(' ')));
	expect(rows.join(' ')).toContain('BIR Form 1701');

	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Import records' })).toBeHidden();
	const filing = await exportFile(page, 'Generate');
	expect(filing.filename).toMatch(/^alphalist-1701-0012345630008-2025.*\.zip$/);
	const files = unzipSync(filing.bytes);
	const dat = Object.entries(files).find(([name]) => name.endsWith('.dat'));
	expect(Buffer.from(dat![1]).toString()).toContain('"SYNTHETIC CUSTOMER"');
	expect(Object.keys(files)).toContainEqual(expect.stringMatching(/\.xlsx$/));
});

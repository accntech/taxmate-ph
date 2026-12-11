import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

function agentRequest(page: Page, request: Record<string, unknown>) {
	return page.evaluate(request => Reflect.get(window, 'sendUiAgentRequest')(request), request);
}

test('the agent retrieves return PDF and XML without opening a save dialog', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const calls: string[] = [];
		Reflect.set(window, 'agentExportCalls', calls);
		native.unregisterCallback = () => {};
		native.invoke = (command: string, args: { request?: { html: string; outputPath?: string } }) => {
			if (command === 'plugin:dialog|save') {
				calls.push(command);
				return Promise.resolve(null);
			}
			if (command === 'export_form_pdf_bytes') {
				calls.push(command);
				if (args.request?.outputPath || !args.request?.html.includes('Machine Validation/Revenue Official Receipt Details')) {
					throw new Error('Expected the existing TaxMate report with no caller-supplied destination.');
				}
				return Promise.resolve(new TextEncoder().encode('%PDF-test report').buffer);
			}
			return invoke(command, args);
		};
	});
	const actions = page.getByRole('button', { name: /^More actions for BIR Form/ });
	async function exportFile(label: string) {
		await actions.click();
		const query = await agentRequest(page, { method: 'query', text: label });
		expect(query).toMatchObject({
			result: { controls: [expect.objectContaining({ target: label, controlId: expect.any(String), actions: expect.arrayContaining(['export_file']), requiresNativeDialogOnPress: true })] }
		});
		const reply = await agentRequest(page, { method: 'act', target: label, action: 'export_file', args: { controlId: query.result.controls[0].controlId } });
		expect(reply).toMatchObject({ ok: true, result: { status: 'pending', fileId: expect.any(String) } });
		const read = () => agentRequest(page, {
			method: 'act', target: 'Read exported file', action: 'read_file', args: { fileId: reply.result.fileId, offset: 0 }
		});
		await expect.poll(read).toMatchObject({ ok: true, result: { status: 'ready' } });
		return (await read()).result;
	}

	const pdf = await exportFile('Print PDF');
	expect(pdf.filename).toMatch(/1601EQ.*\.pdf$/);
	expect(Buffer.from(pdf.base64, 'base64').toString()).toBe('%PDF-test report');
	const xml = await exportFile('Download XML');
	expect(xml.filename).toMatch(/\.xml$/i);
	expect(Buffer.from(xml.base64, 'base64').toString()).toContain('frm1601EQ');
	expect(await page.evaluate(() => Reflect.get(window, 'agentExportCalls'))).toEqual(['export_form_pdf_bytes']);
});

test('each prepared XML revision is selectable through the agent export action', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'prepared-return', taxpayerId, formCode: '1601EQ', returnPeriod: '2026Q2',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values: { 'frm1601EQ:txtYear': '2026' },
		preparedXml: [
			{ id: 'old', version: 1, preparedAt: 1794441600000, filename: 'old.xml', values: { 'frm1601EQ:txtTaxBase13': '1000.00' } },
			{ id: 'new', version: 1, preparedAt: 1794441700000, filename: 'new.xml', values: { 'frm1601EQ:txtTaxBase13': '2000.00' } }
		]
	}], { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.getByRole('button', { name: /^More actions for BIR Form/ }).click();
	const chooserPress = await agentRequest(page, { method: 'act', target: 'Download prepared XML', action: 'press' });
	expect(chooserPress).toMatchObject({ ok: true, result: { pressed: 'Download prepared XML' } });
	expect(chooserPress.result.status).toBeUndefined();
	const choices = await agentRequest(page, { method: 'query', text: 'Revision' });
	expect(choices.result.controls).toMatchObject([
		{ target: expect.stringMatching(/^Revision 2 /), actions: ['press', 'export_file'] },
		{ target: expect.stringMatching(/^Revision 1 /), actions: ['press', 'export_file'] }
	]);
	const start = (controlId: string) => agentRequest(page, { method: 'act', target: choices.result.controls[1].target,
		action: 'export_file', args: { controlId } });
	await expect(start(choices.result.controls[0].controlId)).resolves.toMatchObject({ ok: false });
	const exportReply = await start(choices.result.controls[1].controlId);
	expect(exportReply).toMatchObject({ ok: true, result: { status: 'pending' } });
	const read = () => agentRequest(page, {
		method: 'act', target: 'Read exported file', action: 'read_file', args: { fileId: exportReply.result.fileId, offset: 0 }
	});
	await expect.poll(read).toMatchObject({ ok: true, result: { status: 'ready', filename: 'old.xml' } });
	expect(Buffer.from((await read()).result.base64, 'base64').toString()).toContain('frm1601EQ:txtTaxBase13=1000.00frm1601EQ:txtTaxBase13=');
});

test('backup labels the native destination handoff and keeps a revealed passphrase private', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command === 'export_app_backup') return Promise.resolve(false);
			return invoke(command, args);
		};
	});
	await page.getByRole('button', { name: 'Create backup', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Create encrypted backup' });
	await expect(agentRequest(page, { method: 'query', text: 'Backup passphrase' })).resolves.toMatchObject({
		result: { controls: [expect.objectContaining({
			target: expect.stringMatching(/^Backup passphrase/),
			actions: [],
			requiresUserConsent: true
		})] }
	});
	await dialog.getByLabel('Backup passphrase').fill('synthetic-private-passphrase');
	await dialog.getByRole('button', { name: 'Show password' }).click();
	const reply = await agentRequest(page, { method: 'query', text: '' });
	expect(JSON.stringify(reply)).not.toContain('synthetic-private-passphrase');
	expect(reply).toMatchObject({
		result: { controls: expect.arrayContaining([
			expect.objectContaining({ target: 'Choose destination', requiresNativeDialog: true })
		]) }
	});
	await expect(agentRequest(page, { method: 'act', target: 'Choose destination', action: 'press' })).resolves.toMatchObject({
		ok: true,
		result: { status: 'requires_native_dialog' }
	});
	await expect(dialog).toBeVisible();
	await expect(page.getByText('Encrypted backup saved.', { exact: true })).toHaveCount(0);
});

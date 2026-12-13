import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

function agentRequest(page: Page, request: Record<string, unknown>) {
	return page.evaluate(request => Reflect.get(window, 'sendUiAgentRequest')(request), request);
}

test('the agent retrieves a return PDF without opening a save dialog', async ({ page }) => {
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
	await actions.click();
	await expect(agentRequest(page, { method: 'query', text: 'XML' })).resolves.toMatchObject({
		result: { controls: [] }
	});
	const label = 'Print PDF';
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
	const pdf = (await read()).result;
	expect(pdf.filename).toMatch(/1601EQ.*\.pdf$/);
	expect(Buffer.from(pdf.base64, 'base64').toString()).toBe('%PDF-test report');
	expect(await page.evaluate(() => Reflect.get(window, 'agentExportCalls'))).toEqual(['export_form_pdf_bytes']);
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

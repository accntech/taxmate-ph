import { expect, test, type Page } from '@playwright/test';
import { formPath, seedWorkspace, taxpayerId } from './fixtures';

test.beforeEach(async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
});

function request(page: Page, request: Record<string, unknown>) {
	return page.evaluate(request => (window as unknown as {
		sendUiAgentRequest: (request: unknown) => Promise<unknown>;
	}).sendUiAgentRequest(request), request);
}

test('the native UI agent opens a taxpayer and saves a new 0605 through the editor', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [], { uiAgent: true });
	await page.goto('/');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady')), { timeout: 15000 }).toBe(true);

	async function press(target: string) {
		await expect(request(page, { method: 'act', target, action: 'press' })).resolves.toMatchObject({ ok: true });
	}

	await press('eBIRForms');
	await expect(page.getByRole('link', { name: 'Example Services Corporation', exact: true })).toBeVisible();
	await expect(request(page, { method: 'query', text: 'Example Services' })).resolves.toMatchObject({
		ok: true,
		result: { controls: expect.arrayContaining([expect.objectContaining({ target: 'Example Services Corporation', actions: ['press'] })]) }
	});
	await press('Example Services Corporation');
	await expect(page.getByRole('button', { name: 'Create return', exact: true })).toBeEnabled();
	await press('Create return');
	await expect(page.getByRole('option').filter({ hasText: 'BIR Form 0605' })).toBeVisible();
	await press('BIR Form 0605');
	await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
	await expect(request(page, { method: 'act', target: 'Submit', action: 'press' })).resolves.toMatchObject({ ok: false });
	await press('Save draft');
	await expect(page).toHaveURL(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: /^Edit BIR Form 0605,/ }) });
	await expect(row.getByRole('cell', { name: 'Draft', exact: true })).toBeVisible();
	const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
	expect(records).toMatchObject([{ formCode: '0605', taxpayerId, status: 'Draft' }]);
});

test('the UI agent updates the latest saved 0605 draft across table pages', async ({ page }) => {
	const draft = {
		taxpayerId,
		formCode: '0605',
		returnPeriod: '2026',
		status: 'Draft' as const,
		finalFlag: '0',
		values: { 'frm0605:txtTax19': '75', 'frm0605:txtTax20A': '25' }
	};
	await seedWorkspace(page, 'light', 'loaded', {}, [
		...Array.from({ length: 22 }, (_, index) => ({ ...draft, id: `earlier-${index}`, updatedAt: index })),
		{ ...draft, id: 'latest-0605', updatedAt: 23 },
		{ ...draft, id: 'archived-0605', updatedAt: 24, archived: true },
		{ ...draft, id: 'final-0605', updatedAt: 25, status: 'Final', finalFlag: '1' }
	], { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect(page.getByRole('heading', { name: 'Tax Returns' })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);

	const query = (text: string) => request(page, { method: 'query', text });
	const act = (target: string, action: string, args?: Record<string, unknown>) =>
		request(page, { method: 'act', target, action, args });
	const target = 'Edit BIR Form 0605 Draft (latest-0605)';
	await expect(query('0605 draft')).resolves.toMatchObject({
		ok: true,
		result: {
			controls: expect.arrayContaining([expect.objectContaining({ target, actions: ['press'], formCode: '0605', status: 'Draft', returnPeriod: '2026', updatedAt: 23 })]),
			more: 3
		}
	});
	await expect(query('draft final-0605')).resolves.toMatchObject({ result: { controls: [] } });
	await expect(query('archived-0605')).resolves.toMatchObject({ result: { controls: [] } });
	const result = await query('0605 draft') as { result: { controls: { target: string }[] } };
	expect(result.result.controls[0].target).toBe(target);
	await expect(request(page, { method: 'query', text: '0605 draft', offset: 20 })).resolves.toMatchObject({
		result: {
			controls: [0, 1, 2].reverse().map(index => ({ target: `Edit BIR Form 0605 Draft (earlier-${index})` })),
			more: 0
		}
	});

	await expect(act(target, 'press')).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
	await expect(query('Basic tax')).resolves.toMatchObject({
		result: { controls: [{ target: 'Basic tax', actions: ['set_value'], args: { value: 'string' }, value: '75.00' }] }
	});
	await expect(query('Total penalties')).resolves.toMatchObject({
		result: { controls: [{ target: 'Total penalties', actions: [], value: '₱25.00' }] }
	});
	await expect(act('Total amount payable', 'set_value', { value: '500' })).resolves.toMatchObject({ ok: false });
	await expect(act('Basic tax', 'set_value', { value: 'malformed' })).resolves.toMatchObject({ ok: false });
	await expect(act('Basic tax', 'set_value', { value: '475' })).resolves.toMatchObject({ ok: true });
	await expect(query('Total amount payable')).resolves.toMatchObject({
		result: { controls: [{ target: 'Total amount payable', actions: [], value: '₱500.00' }] }
	});
	await expect(act('Save draft', 'press')).resolves.toMatchObject({ ok: true });
	await expect(page).toHaveURL(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect.poll(() => query('draft latest-0605')).toMatchObject({
		result: { controls: [{ target, amountDue: '500.00' }] }
	});
	await expect(act(target, 'press')).resolves.toMatchObject({ ok: true });
	await expect.poll(() => query('Total amount payable')).toMatchObject({
		result: { controls: [{ value: '₱500.00' }] }
	});
	const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns);
	expect(records).toHaveLength(25);
	expect(records).toEqual(expect.arrayContaining([
		expect.objectContaining({ id: 'latest-0605', status: 'Draft', values: expect.objectContaining({ 'frm0605:txtTax19': '475', 'frm0605:txtTax20A': '25' }) }),
		expect.objectContaining({ id: 'earlier-0', values: draft.values })
	]));
});

test('the UI agent can search and navigate ordinary controls while deletion requires a human click', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect(page.getByRole('heading', { name: 'Tax Returns' })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);

	const query = (text: string) => request(page, { method: 'query', text });
	const act = (target: string, action: string, args?: Record<string, unknown>) =>
		request(page, { method: 'act', target, action, args });
	await expect(query('Search tax returns')).resolves.toMatchObject({
		result: { controls: [{ target: 'Search tax returns', actions: ['set_value'], value: '' }] }
	});
	await expect(act('Search tax returns', 'set_value', { value: 'nonexistent' })).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2', exact: true })).toHaveCount(0);
	await expect(act('Search tax returns', 'set_value', { value: '' })).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2', exact: true })).toBeVisible();

	await expect(act('More actions for BIR Form 1601EQ, 2026Q2', 'press')).resolves.toMatchObject({ ok: true });
	await expect(query('Delete…')).resolves.toMatchObject({ result: { controls: [{ target: 'Delete…', actions: ['press'] }] } });
	await expect(act('Delete…', 'press')).resolves.toMatchObject({ ok: true });
	await expect(query('Delete return')).resolves.toMatchObject({
		result: { controls: [{ target: 'Delete return', actions: [], requiresUserConsent: true }] }
	});
	await expect(act('Delete return', 'press')).resolves.toMatchObject({ ok: false });
	await page.getByRole('button', { name: 'Delete return', exact: true }).evaluate(button => (button as HTMLElement).click());
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.getByRole('button', { name: 'Delete return', exact: true }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Edit BIR Form 1601EQ, 2026Q2', exact: true })).toHaveCount(0);
});

test('the UI agent reorders line items and leaves removal to the user', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'review-return', taxpayerId, formCode: '1601EQ', returnPeriod: '2026Q2',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0',
		values: {
			'frm1601EQ:optTaxesWithheld': 'Y', 'frm1601EQ:txtYear': '2026', 'frm1601EQ:optQuarter': 'Q2',
			'frm1601EQ:txtATC13': 'WI120', 'frm1601EQ:txtTaxBase13': '100000',
			'frm1601EQ:txtATC14': 'WI010', 'frm1601EQ:txtTaxBase14': '20000'
		}
	}], { uiAgent: true });
	await page.goto(formPath);
	await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled({ timeout: 15000 });
	const rows = page.getByRole('list', { name: 'ATC line items', exact: true }).getByRole('listitem');
	await expect(rows).toHaveCount(2);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);

	const target = 'Drag line item 1';
	await expect(request(page, { method: 'query', text: target })).resolves.toMatchObject({
		result: { controls: [{ target, actions: ['key'], args: { key: ['ArrowUp', 'ArrowDown', 'Home', 'End'] } }] }
	});
	await expect(request(page, { method: 'act', target, action: 'key', args: { key: 'Delete' } })).resolves.toMatchObject({ ok: false });
	await expect(request(page, { method: 'act', target, action: 'key', args: { key: 'ArrowDown' } })).resolves.toMatchObject({ ok: true });
	await expect(rows.last()).toContainText('WI120');

	await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
	const remove = 'Delete item';
	await expect(request(page, { method: 'query', text: remove })).resolves.toMatchObject({
		result: { controls: [{ target: remove, actions: [], requiresUserConsent: true }] }
	});
	await expect(request(page, { method: 'act', target: remove, action: 'press' })).resolves.toMatchObject({ ok: false });
	await expect(rows).toHaveCount(2);
});

test('the agent bridge is off by default and its desktop setting requires a direct click', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const setting = page.getByRole('switch', { name: 'Enable agent bridge', exact: true });
	await expect(setting).toHaveAttribute('aria-checked', 'false', { timeout: 15000 });
	await setting.evaluate(button => (button as HTMLElement).click());
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	const thumb = setting.locator('[data-slot="switch-thumb"]');
	await expect(thumb).toBeVisible();
	const offPosition = (await thumb.boundingBox())!.x;
	await setting.press('Space');
	await expect(setting).toHaveAttribute('aria-checked', 'true');
	await expect.poll(async () => (await thumb.boundingBox())?.x).toBeGreaterThan(offPosition);
	await page.reload();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady')), { timeout: 15000 }).toBe(true);
	await expect(setting).toHaveAttribute('aria-checked', 'true');
	await expect(request(page, { method: 'query', text: 'Enable agent bridge' })).resolves.toMatchObject({
		result: { controls: [{ actions: [], requiresUserConsent: true }] }
	});
	await expect(request(page, { method: 'act', target: 'Enable agent bridge', action: 'press' })).resolves.toMatchObject({ ok: false });
	await expect(setting).toHaveAttribute('aria-checked', 'true');
	await setting.click();
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	await page.reload();
	await expect(setting).toHaveAttribute('aria-checked', 'false');
});

test('MCP setup copies an authenticated server URL and protects access-token copying', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const menu = page.getByRole('button', { name: 'Connect an agent' });
	const copy = page.getByRole('menuitem', { name: 'Copy access token', exact: true });
	const copyUrl = page.getByRole('button', { name: 'Copy server URL', exact: true });
	const setting = page.getByRole('switch', { name: 'Enable agent bridge', exact: true });
	const copyCount = () => page.evaluate(() => Reflect.get(window, 'agentTokenCopyCount') ?? 0);

	await expect(setting).toBeVisible();
	await expect(copy).toHaveCount(0);
	await expect(copyUrl).toHaveCount(0);
	await setting.click();
	await expect(copyUrl).toBeEnabled();
	await expect(page.getByText('http://127.0.0.1:42171/mcp', { exact: true })).toBeVisible();
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command !== 'taxmate_ui_agent_copy_server_url') return invoke(command, args);
			Reflect.set(window, 'serverUrlCopyCount', (Reflect.get(window, 'serverUrlCopyCount') ?? 0) + 1);
			return Promise.resolve();
		};
	});
	const urlCopyCount = () => page.evaluate(() => Reflect.get(window, 'serverUrlCopyCount') ?? 0);
	await copyUrl.evaluate(button => (button as HTMLElement).click());
	await expect.poll(urlCopyCount).toBe(0);
	await copyUrl.click();
	await expect.poll(urlCopyCount, { timeout: 5000 }).toBe(1);
	await expect(page.getByRole('status').filter({ hasText: 'Server URL copied.' })).toBeVisible();
	await expect(page.getByText('access_token=', { exact: false })).toHaveCount(0);
	await expect.poll(copyCount).toBe(0);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await menu.press('ArrowDown');
	await expect(copy).toBeVisible({ timeout: 5000 });
	await expect(request(page, { method: 'query', text: 'Copy access token' })).resolves.toMatchObject({
		result: { controls: [{ actions: [], requiresUserConsent: true }] }
	});
	await expect(request(page, { method: 'act', target: 'Copy access token', action: 'press' })).resolves.toMatchObject({ ok: false });
	await copy.evaluate(button => (button as HTMLElement).click());
	await expect.poll(copyCount).toBe(0);

	await page.evaluate(() => Reflect.set(window, 'failAgentTokenCopy', true));
	await page.getByRole('menuitem', { name: 'Connect to Claude Desktop' }).press('ArrowDown');
	const copyConfig = page.getByRole('menuitem', { name: 'Copy MCP configuration' });
	await expect(copyConfig).toBeFocused();
	await copyConfig.press('ArrowDown');
	await expect(copy).toBeFocused();
	await copy.press('Enter');
	await expect(page.getByRole('alert')).toHaveText('Could not copy the access token. Try again.');
	await page.evaluate(() => Reflect.set(window, 'failAgentTokenCopy', false));
	await menu.click();
	await copy.click();
	await expect(page.getByRole('status').filter({ hasText: 'Access token copied.' })).toBeVisible();
	await expect.poll(copyCount).toBe(2);
	await expect(page.getByRole('alert')).toHaveCount(0);
	await setting.click();
	await menu.click();
	await expect(copy).toHaveCount(0);
	await expect(copyUrl).toHaveCount(0);
	await expect(page.getByText('http://127.0.0.1:42171/mcp', { exact: true })).toHaveCount(0);
});


test('Connect to Codex is a direct user action and handles native approval outcomes', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const setting = page.getByRole('switch', { name: 'Enable agent bridge' });
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: unknown) => {
			if (command !== 'taxmate_ui_agent_connect_codex') return invoke(command, args);
			const attempts = (Reflect.get(window, 'codexConnectionAttempts') ?? 0) + 1;
			Reflect.set(window, 'codexConnectionAttempts', attempts);
			if (attempts === 2) return Promise.reject('Could not save Codex settings.');
			return Promise.resolve(attempts === 3 ? { enabled: true, running: true, mcp_url: 'http://127.0.0.1:42171/mcp' } : null);
		};
	});
	const open = page.getByRole('button', { name: 'Connect an agent', exact: true });
	const picker = page.getByRole('menu', { name: 'Connect an agent' });
	const connect = picker.getByRole('menuitem', { name: 'Connect to Codex', exact: true });
	const attempts = () => page.evaluate(() => Reflect.get(window, 'codexConnectionAttempts') ?? 0);
	await expect(open).toBeVisible({ timeout: 5000 });
	await expect(page.getByRole('button', { name: 'Connect to Codex', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Connect another agent', exact: true })).toHaveCount(0);
	await open.click();
	await expect(connect).toBeVisible({ timeout: 5000 });
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await expect(request(page, { method: 'act', target: 'Connect to Codex', action: 'press' })).resolves.toMatchObject({ ok: false });
	await connect.evaluate(button => {
		(button as HTMLElement).click();
		button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
	});
	await expect.poll(attempts).toBe(0);

	await connect.press('Enter');
	await expect.poll(attempts).toBe(1);
	await expect(page.getByText('TaxMate was added to Codex.')).toHaveCount(0);
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	await open.click();
	await connect.click();
	await expect(page.getByRole('alert')).toHaveText('Could not save Codex settings.');
	await open.click();
	await connect.click();
	await expect(page.getByRole('status').filter({ hasText: 'TaxMate was added to Codex.' })).toBeVisible();
	await expect.poll(attempts).toBe(3);
	await expect(setting).toHaveAttribute('aria-checked', 'true');
	await expect(page.getByRole('button', { name: 'Copy server URL' })).toBeVisible();
});

test('another local agent can copy the token-free setup after approval', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const setting = page.getByRole('switch', { name: 'Enable agent bridge' });
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		const requests: string[] = [];
		Reflect.set(window, 'agentSetupRequests', requests);
		native.invoke = (command: string, args: { client?: string }) => {
			if (command !== 'taxmate_ui_agent_connect_client') return invoke(command, args);
			requests.push(args.client ?? '');
			if (requests.length === 1) return Promise.resolve(null);
			if (requests.length === 2) return Promise.reject('Could not copy the MCP configuration.');
			sessionStorage.setItem('taxmate-test-agent-enabled', 'true');
			return Promise.resolve({ enabled: true, running: true, mcp_url: 'http://127.0.0.1:42171/mcp' });
		};
	});
	const connect = page.getByRole('button', { name: 'Connect an agent' });
	await expect(connect).toBeVisible({ timeout: 5000 });
	await connect.click();
	const picker = page.getByRole('menu', { name: 'Connect an agent' });
	const copied = picker.getByRole('menuitem', { name: 'Copy MCP configuration' });
	await expect(picker).toBeVisible({ timeout: 5000 });
	await copied.click();
	await expect(picker).toHaveCount(0);
	await expect(setting).toHaveAttribute('aria-checked', 'false');
	await connect.click();
	await copied.click();
	await expect(page.getByRole('alert')).toHaveText('Could not copy the MCP configuration.');
	await connect.click();
	await copied.evaluate(button => (button as HTMLElement).click());
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'agentSetupRequests'))).toEqual(['clipboard', 'clipboard']);
	await copied.click();
	await expect(picker).toHaveCount(0);
	await expect(setting).toHaveAttribute('aria-checked', 'true');
	await expect(page.getByRole('status').filter({ hasText: 'MCP configuration copied.' })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'agentSetupRequests'))).toEqual(['clipboard', 'clipboard', 'clipboard']);
	await page.reload();
	await expect(setting).toHaveAttribute('aria-checked', 'true');
});

test('Claude Desktop has a branded menu entry and uses the native approval flow', async ({ page }) => {
	await seedWorkspace(page, 'dark', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	const trigger = page.getByRole('button', { name: 'Connect an agent' });
	await expect(trigger).toBeVisible();
	await page.evaluate(() => {
		const native = Reflect.get(window, '__TAURI_INTERNALS__');
		const invoke = native.invoke;
		native.invoke = (command: string, args: { client?: string }) => {
			if (command !== 'taxmate_ui_agent_connect_client') return invoke(command, args);
			Reflect.set(window, 'claudeSetupClient', args.client);
			return Promise.resolve({ enabled: true, running: true, mcp_url: 'http://127.0.0.1:42171/mcp' });
		};
	});
	await trigger.press('ArrowDown');
	const claude = page.getByRole('menuitem', { name: 'Connect to Claude Desktop' });
	await expect(claude).toBeVisible({ timeout: 5000 });
	const menu = page.getByRole('menu', { name: 'Connect an agent' });
	await expect(menu.getByRole('menuitem', { name: /VS Code|Cursor/ })).toHaveCount(0, { timeout: 5000 });
	await expect(claude.locator('svg')).toHaveAttribute('fill', 'none');
	const codexIcon = menu.getByRole('menuitem', { name: 'Connect to Codex' }).locator('svg');
	await expect(codexIcon).toHaveAttribute('data-agent-icon', 'codex', { timeout: 5000 });
	await expect(codexIcon).toHaveAttribute('fill', 'none');
	await claude.press('Enter');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'claudeSetupClient'))).toBe('claude');
	await expect(page.getByRole('status').filter({ hasText: 'TaxMate was added to Claude Desktop.' })).toBeVisible();
});

test('HTTP setup has one compact URL field and inline copy icon across widths', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, undefined, { uiAgent: true });
	await page.goto('/settings');
	await page.getByRole('switch', { name: 'Enable agent bridge', exact: true }).click();
	const url = page.getByText('http://127.0.0.1:42171/mcp', { exact: true });
	const copyUrl = page.getByRole('button', { name: 'Copy server URL', exact: true });
	const urlHint = page.getByText('The copied URL includes its access token.', { exact: true });
	await expect(copyUrl).toHaveText('');
	await expect(page.getByText('Access token', { exact: true })).toHaveCount(0, { timeout: 5000 });
	await expect(page.getByRole('button', { name: 'Copy access token', exact: true })).toHaveCount(0);
	for (const width of [390, 760, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		const [urlBox, copyUrlBox, hintBox] = await Promise.all([url.boundingBox(), copyUrl.boundingBox(), urlHint.boundingBox()]);
		expect(urlBox).not.toBeNull();
		expect(copyUrlBox).not.toBeNull();
		expect(copyUrlBox!.x).toBeGreaterThanOrEqual(urlBox!.x + urlBox!.width);
		expect(copyUrlBox!.x - (urlBox!.x + urlBox!.width)).toBeLessThan(40);
		expect(copyUrlBox!.y).toBeLessThan(urlBox!.y + urlBox!.height);
		expect(hintBox!.y).toBeGreaterThan(copyUrlBox!.y + copyUrlBox!.height);
		expect(copyUrlBox!.x + copyUrlBox!.width).toBeLessThanOrEqual(width);
	}
	const trigger = page.getByRole('button', { name: 'Connect an agent' });
	const menu = page.getByRole('menu', { name: 'Connect an agent' });
	const first = menu.getByRole('menuitem', { name: 'Connect to Codex' });
	for (const width of [390, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		await trigger.press('ArrowDown');
		await expect(first).toBeFocused();
		await expect(menu).toHaveCSS('transition-property', 'opacity, scale');
		await expect(menu).toHaveCSS('scale', '1');
		await expect(menu).toHaveCSS('transform-origin', /^0px /);
		const [menuBox, triggerBox, firstBox] = await Promise.all([
			menu.boundingBox(), trigger.boundingBox(), first.boundingBox()
		]);
		expect(firstBox!.height).toBeGreaterThanOrEqual(32);
		expect(Math.abs(menuBox!.x - triggerBox!.x)).toBeLessThanOrEqual(1);
		await first.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(trigger).toBeFocused();
		const atRest = await trigger.boundingBox();
		await page.mouse.move(atRest!.x + atRest!.width / 2, atRest!.y + atRest!.height / 2);
		await page.mouse.down();
		const pressed = await trigger.boundingBox();
		await page.mouse.up();
		await expect(menu).toBeVisible();
		expect(Math.abs(pressed!.x - atRest!.x)).toBeLessThanOrEqual(0.5);
		expect(Math.abs(pressed!.width - atRest!.width)).toBeLessThanOrEqual(0.5);
		const animatedPositions = await menu.evaluate(async (node) => {
			const positions = [node.getBoundingClientRect().left];
			for (let frame = 0; frame < 5; frame++) {
				await new Promise(requestAnimationFrame);
				positions.push(node.getBoundingClientRect().left);
			}
			return positions;
		});
		for (const x of animatedPositions) {
			expect(Math.abs(x - atRest!.x)).toBeLessThanOrEqual(1);
		}
		await first.press('Escape');
		await expect(menu).toHaveCount(0);
	}
});

test('bulk draft deletion is previewed and confirmed only through the agent', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	const draft = { taxpayerId, formCode: '1601EQ', status: 'Draft' as const,
		updatedAt: 1794441600000, finalFlag: '0', values: {} };
	await seedWorkspace(page, 'light', 'loaded', {}, [
		{ ...draft, id: 'first', returnPeriod: '2026Q1' },
		{ ...draft, id: 'second', returnPeriod: '2026Q2' },
		{ ...draft, id: 'changed', returnPeriod: '2026Q3' },
		{ ...draft, id: 'other', returnPeriod: '2026Q4', taxpayerId: 'other-taxpayer' },
		{ ...draft, id: 'archived', returnPeriod: '2025Q1', archived: true }
	], { uiAgent: true });
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady'))).toBe(true);
	await page.getByRole('searchbox', { name: 'Search tax returns' }).fill('no matching returns');
	const trigger = page.getByRole('button', { name: 'Delete all drafts', exact: true });
	await expect(trigger).toHaveCount(0);
	const query = (text: string) => request(page, { method: 'query', text });
	const press = (target: string) => request(page, { method: 'act', target, action: 'press' });
	const confirm = (confirmationId: string, approved: boolean) => request(page, {
		method: 'act', target: 'Confirm draft deletion', action: 'confirm', args: { confirmationId, approved }
	});
	const prepare = async () => {
		const reply = await press('Delete all drafts') as { result?: { confirmationId: string } };
		expect(reply).toMatchObject({
			ok: true,
			result: {
				taxpayerName: 'Example Services Corporation', draftCount: 3,
				confirmationId: expect.any(String), confirmationLocation: 'agent'
			}
		});
		return reply.result!.confirmationId;
	};
	const readIds = () => page.evaluate(() => JSON.parse(localStorage.getItem('ebirforms-created-returns-v1')!).returns
		.map((record: { id: string }) => record.id));
	const original = ['first', 'second', 'changed', 'other', 'archived'];
	await expect(query('Delete all drafts')).resolves.toMatchObject({
		result: { controls: [{ target: 'Delete all drafts', actions: ['press'] }] }
	});
	await expect(confirm('missing', true)).resolves.toMatchObject({ ok: false });
	const canceled = await prepare();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(query('Confirm draft deletion')).resolves.toMatchObject({
		result: { controls: [{
			target: 'Confirm draft deletion', actions: ['confirm'], requiresUserConsent: true, confirmationLocation: 'agent'
		}] }
	});
	expect(JSON.stringify(await query('Confirm draft deletion'))).not.toContain(canceled);
	await expect(request(page, {
		method: 'act', target: 'Confirm draft deletion', action: 'confirm', args: { confirmationId: canceled }
	})).resolves.toMatchObject({ ok: false });
	await expect(confirm('wrong-id', true)).resolves.toMatchObject({ ok: false });
	await expect(confirm(canceled, false)).resolves.toMatchObject({ ok: true, result: { canceled: true } });
	await expect(confirm(canceled, true)).resolves.toMatchObject({ ok: false });
	expect(await readIds()).toEqual(original);

	const stale = await prepare();
	await expect(press('Returns')).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('link', { name: 'Example Services Corporation', exact: true })).toBeVisible();
	await expect(press('Example Services Corporation')).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('searchbox', { name: 'Search tax returns' })).toBeVisible();
	await expect(confirm(stale, true)).resolves.toMatchObject({ ok: false });
	expect(await readIds()).toEqual(original);

	const approved = await prepare();
	await page.evaluate(() => {
		const key = 'ebirforms-created-returns-v1';
		const data = JSON.parse(localStorage.getItem(key)!);
		data.returns.find((record: { id: string }) => record.id === 'changed').status = 'Final';
		localStorage.setItem(key, JSON.stringify(data));
	});
	await expect(confirm(approved, true)).resolves.toMatchObject({ ok: true, result: { deletedCount: 2 } });
	await expect(confirm(approved, true)).resolves.toMatchObject({ ok: false });
	await expect(page.getByRole('dialog')).toHaveCount(0);
	expect(await readIds()).toEqual(['changed', 'other', 'archived']);
	await expect(query('Delete all drafts')).resolves.toMatchObject({ result: { controls: [] } });
	await expect(trigger).toHaveCount(0);
});

test('the agent lists and selects only enabled native options', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', {}, [], { uiAgent: true });
	await page.goto('/');
	await expect.poll(() => page.evaluate(() => Reflect.get(window, 'uiAgentReady')), { timeout: 15000 }).toBe(true);
	const target = 'Test filing period';
	await page.evaluate(label => {
		const select = document.createElement('select');
		select.setAttribute('aria-label', label);
		select.innerHTML = '<option value="one">First</option><option value="two">Second</option><option value="three" disabled>Third</option><optgroup disabled><option value="four">Fourth</option></optgroup>';
		document.body.prepend(select);
	}, target);
	await expect(request(page, { method: 'query', text: target })).resolves.toMatchObject({
		result: { controls: [{ target, options: [{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }] }] }
	});
	for (const value of ['three', 'four']) {
		await expect(request(page, { method: 'act', target, action: 'select', args: { value } })).resolves.toMatchObject({ ok: false });
	}
	await expect(request(page, { method: 'act', target, action: 'select', args: { value: 'two' } })).resolves.toMatchObject({ ok: true });
	await expect(page.getByRole('combobox', { name: target })).toHaveValue('two');
});

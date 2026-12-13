import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

const directory = '/ebirforms/taxpayers';
const path = `${directory}/legacy-id/checklist`;
const profile = {
	id: 'legacy-id', taxpayerName: 'Example Services', tin1: '001', tin2: '234', tin3: '563',
	branchCode: '0008', category: 'P', rdoCode: '040'
};

test.beforeEach(async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-12T05:00:00Z'));
	await page.addInitScript(profile => {
		localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([
			profile, { ...profile, id: 'another', branchCode: '0009', taxpayerName: 'Other branch' }
		]));
	}, profile);
});

async function openFilings(page: Page) {
	await page.getByRole('button', { name: 'Add filings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add filings' });
	// Playwright can click the trigger while the dialog is still transparent.
	await expect(dialog).toHaveCSS('opacity', '1');
	await expect(dialog.getByRole('combobox')).toHaveCount(1);
	return dialog;
}

async function addReturn(page: Page) {
	const dialog = await openFilings(page);
	await dialog.getByRole('combobox', { name: 'Filing type', exact: true }).click();
	await dialog.getByRole('combobox', { name: 'Search by code, name or category' }).fill('1601EQ');
	await dialog.getByRole('option', { name: /1601EQ/ }).click();
	await page.keyboard.press('Escape');
	await dialog.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(dialog).toBeHidden();
}

for (const [width, theme] of [[1280, 'light'], [390, 'dark']] as const) {
	test(`checklist keeps its grid while loading at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 850 });
		await seedWorkspace(page, theme, 'loaded', {}, [], { uiAgent: true });
		await page.addInitScript(() => {
			const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
			const invoke = bridge.invoke;
			bridge.invoke = async (command: string, args: unknown) => {
				if (command === 'load_filing_checklist') {
					await new Promise<void>(resolve => window.addEventListener('release-checklist', () => resolve(), { once: true }));
				}
				return invoke(command, args);
			};
		});
		await page.goto(`${directory}/${taxpayerId}/checklist`);
		const grid = page.getByRole('table', { name: 'Filing checklist for 2026' });
		await expect(grid).toHaveAttribute('aria-busy', 'true');
		const placeholders = grid.locator('tbody tr[aria-hidden="true"]');
		await expect(placeholders.first().locator('td > div:visible')).toHaveCount(12);
		await expect(page.getByText('Loading filing checklist…')).toHaveCSS('clip-path', 'inset(50%)');
		await expect(page.getByRole('button', { name: 'Add filings' })).toBeDisabled();
		await expect(page.getByText('No filings for 2026')).toHaveCount(0);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		await page.evaluate(() => window.dispatchEvent(new Event('release-checklist')));
		await expect(page.getByText('No filings for 2026')).toBeVisible();
		await expect(grid).toHaveAttribute('aria-busy', 'false');
		await expect(placeholders).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Add filings' })).toBeEnabled();
	});
}

test('the directory opens a per-taxpayer year with editable filing dates and isolated drafts', async ({ page }) => {
	await page.goto(directory);
	await page.getByRole('button', { name: 'More actions for Example Services' }).click();
	await page.getByRole('menuitem', { name: 'Filing checklist' }).click();
	await expect(page).toHaveURL(path);
	await expect(page.getByRole('columnheader')).toHaveCount(13);
	await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Filing checklist');
	await addReturn(page);
	const cell = page.getByRole('button', { name: /^1601EQ, February 2026/ });
	await cell.press('Enter');
	const editor = page.getByRole('dialog', { name: 'February 2026' });
	await expect(editor).toHaveAccessibleDescription('1601EQ');
	await expect(editor).toHaveCSS('opacity', '1');
	const bounds = (await editor.boundingBox())!;
	const viewport = page.viewportSize()!;
	expect(Math.abs(bounds.x + bounds.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
	expect(Math.abs(bounds.y + bounds.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
	await expect(editor).toHaveCSS('box-shadow', 'none');
	const deadline = editor.getByRole('textbox', { name: 'Deadline day' });
	const save = editor.getByRole('button', { name: 'Save dates' });
	await deadline.fill('29');
	await expect(save).toBeDisabled();
	await deadline.fill('28');
	await editor.getByRole('spinbutton', { name: 'Month' }).fill('03');
	await expect(save).toBeDisabled();
	await editor.getByRole('spinbutton', { name: 'Day' }).fill('02');
	await editor.getByRole('spinbutton', { name: 'Year' }).fill('2027');
	await expect(save).toBeDisabled();
	await expect(editor.getByText('The submission date cannot be in the future.')).toBeVisible();
	await editor.getByRole('spinbutton', { name: 'Year' }).fill('2026');
	await save.click();
	await expect(cell).toBeFocused();
	await expect(cell.locator('span')).toHaveText(['28', '03/02']);
	await cell.click();
	await editor.getByRole('button', { name: 'Clear date', exact: true }).click();
	await deadline.clear();
	await editor.getByRole('button', { name: 'Cancel' }).click();
	await expect(cell.locator('span')).toHaveText(['28', '03/02']);
	await page.getByRole('button', { name: 'Next year' }).click();
	await expect(page.getByText('No filings for 2027')).toBeVisible();
	await addReturn(page);
	await page.getByRole('button', { name: 'Previous year' }).click();
	await expect(cell.locator('span')).toHaveText(['28', '03/02']);
	await page.reload();
	await expect(cell).toHaveAccessibleName(/Deadline 2026-02-28. Submission date 2026-03-02/);
	await page.goto(`${directory}/another/checklist`);
	await expect(page.getByText('No filings for 2026')).toBeVisible();
	await page.goto(path);
	await cell.click();
	await editor.getByRole('button', { name: 'Clear date', exact: true }).click();
	await deadline.clear();
	await save.click();
	await expect(cell.locator('span')).toHaveText(['–', '–']);
	const remove = page.getByRole('button', { name: 'Remove 1601EQ' });
	await expect(remove).toHaveAttribute('data-button-variant', 'destructive');
	await expect(remove).toHaveAttribute('data-button-size', 'icon');
	await remove.click();
	await page.getByRole('button', { name: 'Remove filing' }).click();
	await expect(page.getByText('No filings for 2026')).toBeVisible();
	await page.getByRole('button', { name: 'Next year' }).click();
	await expect(page.getByRole('rowheader')).toContainText('1601EQ');
});

test('clearing a submission date keeps the deadline and resets partial entries', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1, years: { 2026: [{ code: '1601EQ', months: {} }] }
	})));
	await page.goto(path);
	const cell = page.getByRole('button', { name: /^1601EQ, February 2026/ });
	await cell.click();
	const editor = page.getByRole('dialog', { name: 'February 2026' });
	const month = editor.getByRole('spinbutton', { name: 'Month' });
	await expect(editor.getByRole('button', { name: 'Clear dates', exact: true })).toHaveCount(0);
	const clear = editor.getByRole('button', { name: 'Clear date', exact: true });
	const save = editor.getByRole('button', { name: 'Save dates' });
	await editor.getByRole('textbox', { name: 'Deadline day' }).fill('28');
	await expect(clear).toHaveCount(0);
	await month.fill('03');
	await expect(save).toBeDisabled();
	await clear.press('Enter');
	await expect(month).toBeFocused();
	await expect(month).toHaveValue('');
	await expect(save).toBeEnabled();
	await page.keyboard.type('03022026');
	await save.click();
	await expect(cell.locator('span')).toHaveText(['28', '03/02']);
	await cell.click();
	await editor.getByRole('button', { name: 'Open calendar' }).click();
	const calendar = page.getByRole('dialog', { name: 'Choose date' });
	await expect(calendar).toBeVisible();
	await clear.click();
	await expect(calendar).toBeHidden();
	await expect(month).toBeFocused();
	await expect(clear).toHaveCount(0);
	for (const segment of await editor.getByRole('spinbutton').all()) {
		await expect(segment).toHaveValue('');
	}
	await save.click();
	await expect(cell.locator('span')).toHaveText(['28', '–']);
});

test('a failed write leaves the editor available for retry and a narrow calendar scrolls internally', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.goto(path);
	await addReturn(page);
	const cell = page.getByRole('button', { name: /^1601EQ, December 2026/ });
	await cell.click();
	await page.getByRole('textbox', { name: 'Deadline day' }).fill('15');
	await page.evaluate(() => {
		const write = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key.startsWith('taxmate.filing-checklist.')) {
				Storage.prototype.setItem = write;
				throw new Error('Storage unavailable');
			}
			write.call(this, key, value);
		};
	});
	const save = page.getByRole('button', { name: 'Save dates' });
	await save.click();
	await expect(page.getByText('Storage unavailable')).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Deadline day' })).toHaveValue('15');
	await save.click();
	await expect(cell).toHaveAccessibleName(/Deadline 2026-12-15/);
	await expect(page.getByRole('rowheader')).toBeInViewport();
	await expect(cell).toBeInViewport();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('missing profiles and unreadable checklist data never expose another taxpayer’s rows', async ({ page }) => {
	await page.goto(`${directory}/missing/checklist`);
	await expect(page.getByRole('heading', { name: 'Taxpayer not found' })).toBeVisible();
	await page.evaluate(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', '{"version":1,"years":{"2026":"broken"}}'));
	await page.goto(path);
	await expect(page.getByText('Could not load filing checklist')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add filings' })).toHaveCount(0);
	await page.evaluate(() => localStorage.removeItem('taxmate.filing-checklist.v1.legacy-id'));
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByText('No filings for 2026')).toBeVisible();
});

test('custom rows survive archiving, remain read-only and support a submission in another year', async ({ page }) => {
	await page.goto(`${directory}/legacy-id`);
	await page.getByRole('link', { name: 'Filing checklist' }).click();
	const dialog = await openFilings(page);
	await dialog.getByRole('combobox', { name: 'Filing type', exact: true }).click();
	await dialog.getByRole('combobox', { name: 'Search by code, name or category' }).fill('Custom return');
	await dialog.getByText('"Custom return"', { exact: true }).click();
	await dialog.getByRole('button', { name: 'Add', exact: true }).click();
	const cell = page.getByRole('button', { name: /^Custom return, January 2026/ });
	await cell.click();
	await page.getByRole('textbox', { name: 'Deadline day' }).fill('05');
	await page.getByRole('spinbutton', { name: 'Month' }).fill('12');
	await page.getByRole('spinbutton', { name: 'Day' }).fill('31');
	await page.getByRole('spinbutton', { name: 'Year' }).fill('2025');
	await page.getByRole('button', { name: 'Save dates' }).click();
	await expect(cell.locator('span')).toHaveText(['05', '12/31/25']);
	await page.evaluate(() => localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
		version: 1, returns: [], archivedTaxpayerIds: ['legacy-id']
	})));
	await page.reload();
	await expect(cell).toBeDisabled();
	await expect(cell).toHaveAccessibleName(/2025-12-31/);
	await expect(page.getByRole('button', { name: 'Add filings' })).toHaveCount(0);
});

test('checklist Back follows the entry page on desktop and in the mobile header', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
	page.on('pageerror', error => errors.push(error.message));
	const details = `${directory}/legacy-id`;
	await page.goto(path);
	await page.getByRole('link', { name: '← Back to taxpayers' }).click();
	await expect(page).toHaveURL(directory);

	await page.goto(`${details}/forms`);
	await page.getByRole('link', { name: 'Open checklist' }).click();
	const back = page.getByRole('link', { name: '← Back to tax returns' });
	await expect(back).toBeVisible();
	await back.click();
	await expect(page).toHaveURL(`${details}/forms`);

	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(details);
	await page.getByRole('link', { name: 'Filing checklist' }).click();
	await expect(page.getByRole('heading', { name: 'Filing checklist' })).toBeVisible();
	await expect(page.getByRole('main').getByRole('link', { name: /Back to/ })).toBeHidden();
	await page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: 'Taxpayer details' }).click();
	await expect(page).toHaveURL(details);
	await expect(page.getByRole('heading', { name: profile.taxpayerName })).toBeVisible();
	expect(errors).toEqual([]);
});

test('Tax Returns shows only the selected taxpayer’s open deadlines and refreshes after a checklist edit', async ({ page }) => {
	const forms = `${directory}/legacy-id/forms`;
	await page.goto(directory);
	await page.evaluate(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1, years: {
			2025: [{ code: 'Prior year', months: { 12: { deadline: '2025-12-31', submitted: '' } } }],
			2026: [
				{ code: '1601EQ', months: { 12: { deadline: '2026-12-15', submitted: '' } } },
				{ code: '0619E', months: { 12: { deadline: '2026-12-12', submitted: '' } } },
				{ code: 'Custom return', months: { 12: { deadline: '2026-12-11', submitted: '' } } },
				{ code: 'Already filed', months: { 12: { deadline: '2026-12-01', submitted: '2026-12-02' } } },
				{ code: 'Not scheduled', months: {} }
			],
			2027: [{ code: 'Next year', months: { 1: { deadline: '2027-01-01', submitted: '' } } }]
		}
	})));
	await page.goto(forms);
	const card = page.getByRole('region', { name: 'Filing deadlines' });
	await expect(card.getByRole('heading', { name: 'Upcoming 3' })).toBeVisible();
	await expect(card.getByRole('heading', { name: 'Overdue 2' })).toBeVisible();
	await expect(card.getByRole('listitem')).toHaveText([
		/0619E.*Dec 12.*Due today/, /1601EQ.*Dec 15.*In 3 days/,
		/Prior year.*Dec 31, 2025.*days late/, /Custom return.*Dec 11.*1 day late/
	]);
	await card.getByRole('button', { name: 'Show all 3 upcoming filings' }).click();
	await expect(card.getByText('Jan 1, 2027')).toBeVisible();
	await card.getByRole('link', { name: 'Open checklist' }).click();
	await page.getByRole('button', { name: /^0619E, December 2026/ }).click();
	await page.getByRole('spinbutton', { name: 'Month' }).focus();
	await page.keyboard.type('12122026');
	await page.getByRole('button', { name: 'Save dates' }).click();
	await expect(page.getByRole('button', { name: /^0619E, December 2026/ })).toHaveAccessibleName(/Submission date 2026-12-12/);
	await page.getByRole('link', { name: '← Back to tax returns' }).click();
	await expect(card.getByRole('heading', { name: 'Upcoming 2' })).toBeVisible();
	await expect(card).not.toContainText('0619E');
	await page.setViewportSize({ width: 320, height: 700 });
	expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
	await page.goto(`${directory}/another/forms`);
	await expect(card).toContainText('Add deadlines');
	await expect(card).not.toContainText('Prior year');
});

test('a checklist read error leaves the returns page usable and supports retry', async ({ page }) => {
	await page.goto(directory);
	await page.evaluate(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', 'bad data'));
	await page.goto(`${directory}/legacy-id/forms`);
	const card = page.getByRole('region', { name: 'Filing deadlines' });
	await expect(card.getByText('Could not load deadlines.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Create return' })).toBeEnabled();
	await page.evaluate(() => localStorage.removeItem('taxmate.filing-checklist.v1.legacy-id'));
	await card.getByRole('button', { name: 'Retry' }).click();
	await expect(card).toContainText('Add deadlines');
});

test('returns and grouped BIR submissions save together and report deadlines reach the returns card', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(path);
	const dialog = await openFilings(page);
	const picker = dialog.getByRole('combobox', { name: 'Filing type', exact: true });
	const search = dialog.getByRole('combobox', { name: 'Search by code, name or category' });
	await picker.click();
	await expect(dialog.getByText('Tax returns', { exact: true })).toBeVisible();
	await search.fill('1601EQ');
	await dialog.getByRole('option', { name: /1601EQ/ }).click();
	await search.fill('SAWT');
	await expect(dialog.getByText('Alphalists', { exact: true })).toBeVisible();
	await dialog.getByRole('option', { name: 'SAWT', exact: true }).click();
	await search.fill('RELIEF');
	await expect(dialog.getByText('VAT Reports (RELIEF)', { exact: true })).toBeVisible();
	await dialog.getByRole('option', { name: 'Summary List of Purchases' }).click();
	await search.fill('eAFS');
	await dialog.getByRole('option', { name: 'Related Party Transactions (1709)' }).click();
	await search.fill('Annex C');
	const declaration = "Withholding Agent's Declaration (Annex C)";
	await dialog.getByRole('option', { name: declaration }).click();
	await page.keyboard.press('Escape');
	await dialog.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('rowheader')).toHaveText([
		'1601EQ', 'SAWT', 'Summary List of Purchases', 'Related Party Transactions (1709)', declaration
	], { useInnerText: true });
	const cell = page.getByRole('button', { name: declaration + ', December 2026' });
	await cell.click();
	await page.getByRole('textbox', { name: 'Deadline day' }).fill('11');
	await page.getByRole('button', { name: 'Save dates' }).click();
	await expect(cell).toHaveAccessibleName(/2026-12-11, overdue/);
	await page.reload();
	await expect(cell).toHaveAccessibleName(/2026-12-11, overdue/);
	await openFilings(page);
	await picker.click();
	await search.fill('SAWT');
	await expect(dialog.getByRole('option', { name: 'SAWT', exact: true })).toBeDisabled();
	await page.keyboard.press('Escape');
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await page.goto(directory + '/legacy-id/forms');
	const card = page.getByRole('region', { name: 'Filing deadlines' });
	await expect(card.getByRole('listitem')).toContainText(declaration);
	await expect(card.getByRole('listitem')).toContainText('1 day late');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('an existing custom report keeps its dates and blocks duplicate names regardless of case', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1, years: { 2026: [{ code: 'sawt', months: { 1: { deadline: '2026-01-15', submitted: '2026-01-13' } } }] }
	})));
	await page.goto(path);
	const dialog = await openFilings(page);
	await dialog.getByRole('combobox', { name: 'Filing type', exact: true }).click();
	await dialog.getByRole('combobox', { name: 'Search by code, name or category' }).fill('SAWT');
	await expect(dialog.getByRole('option', { name: 'SAWT', exact: true })).toBeDisabled();
	for (const [category, report] of [
		['Inventory Reports', 'Annual Inventory List'],
		['Books of Accounts', 'Loose-leaf Books'],
		['Employer Submissions', 'BIR Form 2316'],
		['Other Reports', 'Monthly e-Sales']
	]) {
		await dialog.getByRole('combobox', { name: 'Search by code, name or category' }).fill(category);
		await expect(dialog.getByText(category, { exact: true })).toBeVisible();
		await dialog.getByRole('option', { name: report, exact: true }).click();
	}
	await page.keyboard.press('Escape');
	await dialog.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('rowheader')).toHaveText([
		'sawt', 'Annual Inventory List', 'Loose-leaf Books', 'BIR Form 2316', 'Monthly e-Sales'
	], { useInnerText: true });
	await expect(page.getByRole('button', { name: /^sawt, January 2026/ }).locator('span')).toHaveText(['15', '13']);
});

test('the bell links each outstanding filing to its taxpayer and year, and updates after save', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({ version: 1, years: {
			2025: [{ code: 'SAWT', months: { 12: { deadline: '2025-12-31', submitted: '' } } }],
			2026: [
				{ code: '1601EQ', months: { 12: { deadline: '2026-12-12', submitted: '' } } },
				{ code: 'Filed', months: { 12: { deadline: '2026-12-01', submitted: '2026-12-02' } } },
				{ code: 'Unscheduled', months: {} }
			]
		} }));
		const list = JSON.stringify({ version: 1, years: {
			2026: [{ code: '1601EQ', months: { 12: { deadline: '2026-12-12', submitted: '' } } }]
		} });
		localStorage.setItem('taxmate.filing-checklist.v1.another', list);
		localStorage.setItem('taxmate.filing-checklist.v1.deleted', list);
	});
	await page.goto('/');
	const bell = page.getByRole('button', { name: /^Notifications/ });
	await expect(bell).toHaveAccessibleName('Notifications, 3 filing deadlines, 1 overdue');
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByRole('link')).toHaveCount(3);
	await expect(panel.getByRole('link', { name: /Other branch.*1601EQ/ })).toHaveAttribute('href', directory + '/another/checklist?year=2026');
	await panel.getByRole('link', { name: /Example Services.*SAWT.*Overdue/ }).click();
	await expect(panel).toBeHidden();
	await expect(page).toHaveURL(path + '?year=2025');
	await page.getByRole('button', { name: 'Next year' }).click();
	await expect(page).toHaveURL(path + '?year=2026');
	await expect(page.getByRole('table', { name: 'Filing checklist for 2026' })).toBeVisible();
	await bell.click();
	await panel.getByRole('link', { name: /Example Services.*SAWT.*Overdue/ }).click();
	await page.getByRole('button', { name: /^SAWT, December 2025/ }).click();
	const editor = page.getByRole('dialog', { name: 'December 2025' });
	await editor.getByRole('spinbutton', { name: 'Month' }).fill('12');
	await editor.getByRole('spinbutton', { name: 'Day' }).fill('31');
	await editor.getByRole('spinbutton', { name: 'Year' }).fill('2025');
	await editor.getByRole('button', { name: 'Save dates' }).click();
	await expect(bell).toHaveAccessibleName('Notifications, 2 filing deadlines');
	await bell.click();
	await panel.getByRole('link', { name: /Example Services.*1601EQ/ }).click();
	await expect(page.getByRole('table', { name: 'Filing checklist for 2026' })).toBeVisible();
});

test('the bell skips archived taxpayers and retries invalid checklists without hiding valid filings', async ({ page }) => {
	await page.goto('/');
	await page.evaluate(() => {
		localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({ version: 1, returns: [], archivedTaxpayerIds: ['another'] }));
		localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({ version: 1, years: {
			2026: [{ code: 'SAWT', months: { 12: { deadline: '2026-12-12', submitted: '' } } }]
		} }));
		localStorage.setItem('taxmate.filing-checklist.v1.another', 'broken');
	});
	await page.reload();
	const bell = page.getByRole('button', { name: 'Notifications, 1 filing deadline' });
	await bell.click();
	const panel = page.getByRole('region', { name: 'Notifications' });
	await expect(panel.getByRole('link')).toHaveCount(1);
	await expect(panel.getByRole('alert')).toHaveCount(0);
	await page.evaluate(() => {
		localStorage.removeItem('ebirforms-created-returns-v1');
		window.dispatchEvent(new Event('focus'));
	});
	await expect(panel.getByRole('alert')).toContainText('Could not load all filing deadlines.');
	await expect(panel.getByRole('link', { name: /Example Services.*SAWT/ })).toBeVisible();
	await page.evaluate(() => localStorage.removeItem('taxmate.filing-checklist.v1.another'));
	await panel.getByRole('button', { name: 'Retry' }).click();
	await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('archiving, restoring and deleting a taxpayer refresh the bell without reloading', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1, years: { 2026: [{ code: 'SAWT', months: { 12: { deadline: '2026-12-11', submitted: '' } } }] }
	})));
	await page.goto(directory);
	const bell = page.getByRole('button', { name: /^Notifications/ });
	const menu = page.getByRole('button', { name: 'More actions for Example Services' });
	await expect(bell).toHaveAccessibleName('Notifications, 1 filing deadline, 1 overdue');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
	await expect(bell).toHaveAccessibleName('Notifications');
	await page.getByRole('button', { name: 'Undo archive' }).click();
	await expect(bell).toHaveAccessibleName('Notifications, 1 filing deadline, 1 overdue');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
	await page.getByRole('button', { name: 'Delete taxpayer', exact: true }).click();
	await expect(bell).toHaveAccessibleName('Notifications');
});

for (const { module, records, back, mobile, group } of [
	{ module: 'vat-relief', records: 'listings', back: 'VAT listings', mobile: false, group: '' },
	{ module: 'alphalist', records: 'filings', back: 'Filings', mobile: true, group: '?group=QAP' }
]) {
	test(`${module} shares taxpayer deadlines and returns to the same records after a checklist edit`, async ({ page }) => {
		await page.setViewportSize({ width: mobile ? 390 : 1440, height: 844 });
		const source = `/${module}/taxpayers/legacy-id/${records}${group}`;
		await page.addInitScript(() => {
			const key = 'taxmate.filing-checklist.v1.legacy-id';
			if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
				version: 1, years: { 2026: [
					{ code: 'QAP', months: { 12: { deadline: '2026-12-11', submitted: '' } } },
					{ code: 'Summary List of Sales', months: { 12: { deadline: '2026-12-15', submitted: '' } } }
				] }
			}));
		});
		await page.goto(source);
		const card = page.getByRole('region', { name: 'Filing deadlines' });
		await expect(card.getByRole('listitem')).toHaveText([
			/Summary List of Sales.*Dec 15.*In 3 days/, /QAP.*Dec 11.*1 day late/
		]);
		expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
		await card.getByRole('link', { name: 'Open checklist' }).click();
		await expect(page).toHaveURL(path + '?from=' + module + (group ? '&group=QAP' : ''));
		const cell = page.getByRole('button', { name: /^QAP, December 2026/ });
		await cell.click();
		await page.getByRole('spinbutton', { name: 'Month' }).focus();
		await page.keyboard.type('12122026');
		await page.getByRole('button', { name: 'Save dates' }).click();
		await expect(cell).toHaveAccessibleName(/Submission date 2026-12-12/);
		const link = mobile ? page.getByRole('banner', { name: 'Mobile navigation' }).getByRole('link', { name: back })
			: page.getByRole('link', { name: '← Back to VAT listings' });
		await expect(link).toHaveAttribute('href', source);
		await link.click();
		await expect(page).toHaveURL(source);
		await expect(card.getByRole('listitem')).toHaveText([/Summary List of Sales/]);
		await page.goto(`/${module}/taxpayers/another/${records}`);
		await expect(card).toContainText('Add deadlines');
		await expect(card).not.toContainText('Summary List of Sales');
		if (module === 'alphalist') {
			await page.goto('/alphalist');
			await expect(page.getByRole('heading', { name: 'Alphalist', exact: true })).toBeVisible();
			await expect(card).toHaveCount(0);
		}
	});
}

test('historical VAT and Alphalist records without a shared profile have no checklist link', async ({ page }) => {
	const id = '12345678-1234-1234-1234-123456789012';
	await page.addInitScript(id => {
		const tin = '999003333';
		const name = 'Historical company';
		localStorage.setItem('taxmate.vat-relief.v1', JSON.stringify({
			version: 1, owners: [{ id, tin, registered: name, rdo: '040', address1: 'Street', start: '1' }],
			months: { [id + ':2026-03:S']: { archived: false, noncreditable: '0.00', rows: [] } }
		}));
		localStorage.setItem('taxmate.alphalist.v1', JSON.stringify({
			version: 1, profiles: [{ id, name, tin, branch: '0008', rdo: '040', address: 'Street', phone: '',
				signatory: '', classification: 'N', firstName: '', lastName: '', middleName: '' }],
			filings: [{ id: 'past-filing', profileId: id, form: '1601EQ', year: 2026, month: 3, amended: false }],
			entries: [], recipients: []
		}));
	}, id);
	for (const url of [`/vat-relief/taxpayers/${id}/listings`, `/alphalist/taxpayers/${id}/filings`]) {
		await page.goto(url);
		await expect(page.getByRole('main')).toContainText(/historical company/i);
		await expect(page.getByRole('region', { name: 'Filing deadlines' })).toHaveCount(0);
	}
});

test('checklist hints use shared tooltips for headers and keyboard-accessible dates', async ({ page }) => {
	await page.goto(path);
	await addReturn(page);
	const table = page.getByRole('table', { name: 'Filing checklist for 2026' });
	await expect(table.locator('[title]')).toHaveCount(0);
	const tooltip = page.getByRole('tooltip').and(page.locator('[data-open]'));
	await table.getByRole('rowheader').getByText('1601EQ', { exact: true }).hover();
	await expect(tooltip).toContainText('Quarterly Remittance Return');
	await table.getByRole('columnheader', { name: 'February' }).locator('abbr').hover();
	await expect(tooltip).toHaveText('February');
	const cell = table.getByRole('button', { name: /^1601EQ, February 2026/ });
	await cell.hover();
	await expect(tooltip).toHaveText('1601EQ, February 2026. Deadline not set. Submission date not set.');
	await page.mouse.move(0, 0);
	await expect(tooltip).toBeHidden();
	await page.setViewportSize({ width: 320, height: 720 });
	await table.getByRole('button', { name: /^1601EQ, January 2026/ }).focus();
	await page.keyboard.press('Tab');
	await expect(cell).toBeFocused();
	await expect(tooltip).toBeInViewport({ ratio: 1 });
	await expect(cell).toHaveAccessibleDescription(/Deadline not set/);
	await page.keyboard.press('Escape');
	await expect(tooltip).toBeHidden();
	await expect(cell).toBeFocused();
});

test('deadline icons and hints reflect the five-day window and clear on submission', async ({ page }) => {
	await page.addInitScript(() => {
		const rows = ['2550Qv2024', '1701MS', '1601C', 'QAP', 'SAWT', 'MAP', 'Annual Alphalist of Payees – Expanded']
			.map((code, i) => ({ code, months: { 12: {
				deadline: '2026-12-' + [17, 12, 11, 13, 18, 10, 20][i], submitted: code === 'MAP' ? '2026-12-09' : ''
			} } }));
		localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({ version: 1, years: { 2026: rows } }));
	});
	await page.goto(path);
	const table = page.getByRole('table', { name: 'Filing checklist for 2026' });
	const cell = (code: string) => table.getByRole('button', { name: code + ', December 2026' });
	const hint = page.getByRole('tooltip').and(page.locator('[data-open]'));
	await expect(table.locator('[data-status] svg')).toHaveCount(4);
	for (const [code, tone, message] of [
		['2550Qv2024', 'info', 'due in 5 days'],
		['1701MS', 'warning', 'due today'],
		['1601C', 'error', 'overdue by 1 day'],
		['QAP', 'info', 'due tomorrow']
	]) {
		const icon = cell(code).locator(`[data-status="${tone}"] svg`);
		await expect(icon).toHaveAttribute('aria-hidden', 'true');
		await icon.hover();
		await expect(hint).toContainText(code + ' is ' + message);
	}
	await expect(cell('SAWT').locator('svg')).toHaveCount(0);
	await expect(cell('MAP').locator('svg')).toHaveCount(0);
	const column = table.getByRole('columnheader', { name: 'Filing type' });
	await expect(column).toHaveCSS('width', '200px');
	await page.setViewportSize({ width: 320, height: 740 });
	await page.mouse.move(0, 0);
	await table.getByRole('button', { name: /^2550Qv2024, November/ }).focus();
	await page.keyboard.press('Tab');
	await expect(cell('2550Qv2024')).toBeFocused();
	await expect(hint).toContainText('due in 5 days');
	await expect(hint).toBeInViewport({ ratio: 1 });
	const label = table.getByRole('rowheader').first().getByText('2550Qv2024', { exact: true });
	expect(await label.evaluate(el => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
	expect(await column.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(200);
	await page.keyboard.press('Escape');
	await cell('1601C').click();
	await page.getByRole('spinbutton', { name: 'Month' }).focus();
	await page.keyboard.type('12122026');
	await page.getByRole('button', { name: 'Save dates' }).click();
	await expect(cell('1601C')).toHaveAccessibleName(/Submission date 2026-12-12/);
	await expect(cell('1601C').locator('svg')).toHaveCount(0);
});

test('Manila midnight updates indicators without moving a December edit to a different year', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-31T15:59:59Z'));
	await page.addInitScript(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1, years: { 2026: [{ code: 'MAP', months: { 12: { deadline: '2026-12-31', submitted: '' } } }] }
	})));
	await page.goto(path);
	const cell = page.getByRole('button', { name: /^MAP, December 2026/ });
	await expect(cell).toHaveAccessibleName(/due today/);
	await cell.click();
	await page.clock.setFixedTime(new Date('2026-12-31T16:00:00Z'));
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(page.getByRole('dialog', { name: 'December 2026' })).toBeVisible();
	await page.getByRole('button', { name: 'Save dates' }).click();
	await expect(cell).toHaveAccessibleName(/2026-12-31, overdue by 1 day/);
	await expect(cell.locator('[data-status="error"] svg')).toBeVisible();
});

test('rows reorder by drag handle and keyboard, animate a floating preview, and persist across reload', async ({ page }) => {
	await page.addInitScript(() => {
		const key = 'taxmate.filing-checklist.v1.legacy-id';
		if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
			version: 1,
			years: {
				2026: [
					{ code: '1601C', months: { 12: { deadline: '2026-12-10', submitted: '' } } },
					{ code: '1701MS', months: { 4: { deadline: '2026-04-15', submitted: '2026-04-15' } } },
					{ code: '2550Qv2024', months: { 7: { deadline: '2026-07-25', submitted: '2026-10-08' } } }
				]
			}
		}));
	});
	await page.goto(path);
	const headers = page.getByRole('rowheader');
	await expect(headers).toHaveText(['1601C', '1701MS', '2550Qv2024'], { useInnerText: true });

	// Pointer drag shows floating preview and cancels on Escape without mutating order.
	const grip3 = page.getByRole('button', { name: 'Drag 2550Qv2024', exact: true });
	const grip1 = page.getByRole('button', { name: 'Drag 1601C', exact: true });
	const box3 = (await grip3.boundingBox())!;
	const box1 = (await grip1.boundingBox())!;
	await page.mouse.move(box3.x + box3.width / 2, box3.y + box3.height / 2);
	await page.mouse.down();
	await page.mouse.move(box1.x + box1.width / 2, box1.y + box1.height / 2, { steps: 6 });
	await expect(page.locator('.drag-preview')).toBeVisible();
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await expect(page.locator('.drag-preview')).toHaveCount(0);
	await expect(headers).toHaveText(['1601C', '1701MS', '2550Qv2024'], { useInnerText: true });
	await page.locator('tbody').evaluate(async body => {
		await Promise.all(body.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
	});

	// Pointer drag commits the new order and preserves row dates.
	await grip3.dragTo(grip1);
	await expect(headers).toHaveText(['2550Qv2024', '1601C', '1701MS'], { useInnerText: true });
	await expect(page.getByRole('button', { name: /^2550Qv2024, July 2026/ }).locator('span')).toHaveText(['25', '10/08']);

	// Keyboard reordering keeps focus on the moved row's grip handle.
	const movedGrip = page.getByRole('button', { name: 'Drag 2550Qv2024', exact: true });
	await movedGrip.focus();
	await movedGrip.press('ArrowDown');
	await expect(headers).toHaveText(['1601C', '2550Qv2024', '1701MS'], { useInnerText: true });
	await expect(movedGrip).toBeFocused();
	await movedGrip.press('End');
	await expect(headers).toHaveText(['1601C', '1701MS', '2550Qv2024'], { useInnerText: true });
	await expect(movedGrip).toBeFocused();
	await movedGrip.press('Home');
	await expect(headers).toHaveText(['2550Qv2024', '1601C', '1701MS'], { useInnerText: true });
	await expect(movedGrip).toBeFocused();

	// Reload confirms the reordered sequence was persisted.
	await page.reload();
	await expect(headers).toHaveText(['2550Qv2024', '1601C', '1701MS'], { useInnerText: true });
});

test('failed reorder rolls back and reports an inline error; archived checklists hide drag handles', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('taxmate.filing-checklist.v1.legacy-id', JSON.stringify({
		version: 1,
		years: {
			2026: [
				{ code: '1601C', months: {} },
				{ code: '1701MS', months: {} }
			]
		}
	})));
	await page.goto(path);
	const headers = page.getByRole('rowheader');
	await page.evaluate(() => {
		const write = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (key.startsWith('taxmate.filing-checklist.')) {
				Storage.prototype.setItem = write;
				throw new Error('Disk full');
			}
			write.call(this, key, value);
		};
	});
	const grip = page.getByRole('button', { name: 'Drag 1601C', exact: true });
	await grip.focus();
	await grip.press('ArrowDown');
	await expect(page.getByText('Disk full')).toBeVisible();
	await expect(headers).toHaveText(['1601C', '1701MS'], { useInnerText: true });

	await page.evaluate(() => localStorage.setItem('ebirforms-created-returns-v1', JSON.stringify({
		version: 1, returns: [], archivedTaxpayerIds: ['legacy-id']
	})));
	await page.reload();
	await expect(page.getByRole('button', { name: /^Drag / })).toHaveCount(0);
});

test('dragging near the top or bottom edge force-scrolls a tall checklist and drops in view', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.addInitScript(() => {
		const key = 'taxmate.filing-checklist.v1.legacy-id';
		if (!localStorage.getItem(key)) {
			const rows = Array.from({ length: 12 }, (_, index) => ({
				code: `FORM-${String(index + 1).padStart(2, '0')}`,
				months: {}
			}));
			localStorage.setItem(key, JSON.stringify({ version: 1, years: { 2026: rows } }));
		}
	});
	await page.goto(path);
	const headers = page.getByRole('rowheader');
	const scroller = page.locator('.scroll');
	await expect(headers).toHaveCount(12);
	const scrollBox = (await scroller.boundingBox())!;

	// Drag FORM-01 to the bottom edge to force-scroll down to the end.
	const firstGrip = page.getByRole('button', { name: 'Drag FORM-01', exact: true });
	const firstBox = (await firstGrip.boundingBox())!;
	await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(firstBox.x + firstBox.width / 2, scrollBox.y + scrollBox.height - 8, { steps: 6 });
	await expect.poll(() => scroller.evaluate(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 2)).toBe(true);
	await page.mouse.up();
	await expect(headers.last()).toHaveText('FORM-01', { useInnerText: true });

	// Drag FORM-01 back to the top edge (over thead) to force-scroll up to row 1.
	const movedGrip = page.getByRole('button', { name: 'Drag FORM-01', exact: true });
	await movedGrip.scrollIntoViewIfNeeded();
	const nextScrollBox = (await scroller.boundingBox())!;
	const movedBox = (await movedGrip.boundingBox())!;
	await page.mouse.move(movedBox.x + movedBox.width / 2, movedBox.y + movedBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(movedBox.x + movedBox.width / 2, Math.max(8, nextScrollBox.y + 10), { steps: 6 });
	await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBe(0);
	await page.mouse.up();
	await expect(headers.first()).toHaveText('FORM-01', { useInnerText: true });
});

import { expect, test, type Page } from '@playwright/test';
import { calendar2027 as taxmate2027 } from '../../scripts/build-calendar-2027';

const asset = '**/tax-calendar-data/calendar-*.json';
const filing = { action: 'e-FILING', formNumbers: ['1601-C'], description: 'Test filing' };
const calendar2026 = {
	year: 2026,
	days: [
		{ date: '2026-07-30', deadlines: [filing, filing, filing] },
		{ date: '2026-07-30', deadlines: [filing, { ...filing, description: 'Test eAFS' }] },
		{ date: '2026-12-10', deadlines: [filing, { ...filing, action: 'e-PAYMENT' }] }
	],
	holidays: []
};
const calendar2027 = {
	year: 2027,
	days: [{ date: '2027-01-01', deadlines: [{ ...filing, description: 'Sample 2027 filing' }] }],
	holidays: [{ date: '2027-01-01', name: 'Sample holiday', isSpecialWorkingDay: false }]
};

const release = '**/releases/tags/tax-calendar-data';

async function publishYears(page: Page, ...years: number[]) {
	const assets = years.map(year => ({ name: 'calendar-' + year + '.json', state: 'uploaded', size: 200 }));
	await page.route(release, route => route.fulfill({ json: { assets: [
		...assets,
		{ name: 'calendar-2025.json', state: 'uploaded', size: 200 },
		{ name: 'calendar-2030.json', state: 'starter', size: 200 },
		{ name: 'calendar-2031.json', state: 'uploaded', size: 0 },
		{ name: 'calendar-2032.json.bak', state: 'uploaded', size: 200 }
	] } }));
}

async function yearMenu(page: Page) {
	await page.getByRole('region', { name: 'BIR Tax Calendar' }).getByRole('button', { name: /^Filters/ }).click();
	const menu = page.getByRole('dialog', { name: /^Filters/ });
	await menu.getByRole('button', { name: 'Calendar year' }).click();
	return menu;
}

async function selectYear(page: Page, year: number) {
	const menu = await yearMenu(page);
	await menu.getByRole('checkbox', { name: String(year), exact: true }).click();
	await menu.getByRole('button', { name: 'Apply', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
	await publishYears(page, 2026);
	await page.route(asset, route => route.request().url().endsWith('calendar-2026.json')
		? route.fulfill({ json: calendar2026 }) : route.fulfill({ status: 404 }));
});

test('Home shows BIR deadlines for the selected date and filters individual entries', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-09T02:00:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });

	await expect(calendar.getByRole('heading', { name: 'December 2026' })).toBeVisible({ timeout: 15_000 });
	await expect(calendar.getByRole('button', { name: /December 9, 2026/ })).toHaveAttribute('aria-current', 'date');
	await expect(calendar.getByRole('button', { name: 'Next month' })).toBeDisabled();
	await expect(calendar.getByText(/Accountech/i)).toHaveCount(0);
	await expect(calendar.getByRole('link', { name: 'Official BIR reminders' })).toHaveAttribute('href', 'https://www.bir.gov.ph/Tax-Reminder');

	await calendar.getByRole('button', { name: /^December 10, 2026/ }).click();
	await expect(calendar.getByRole('heading', { name: 'Thursday, December 10' })).toBeVisible();
	await expect(page).toHaveURL(/\?date=2026-12-10$/);
	await page.reload();
	await expect(calendar.getByRole('heading', { name: 'Thursday, December 10' })).toBeVisible();
	await calendar.getByRole('searchbox', { name: 'Search deadlines' }).fill('1601-C');
	await expect(calendar.getByText('1601-C', { exact: true })).toHaveCount(2);
	await calendar.getByRole('button', { name: 'Filters', exact: true }).click();
	await page.getByRole('dialog', { name: 'Filters', exact: true }).getByRole('button', { name: 'Deadline action' }).click();
	await page.getByRole('dialog', { name: 'Filters', exact: true }).getByRole('checkbox', { name: 'Submission', exact: true }).click();
	await page.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(calendar.getByText('No deadlines match your filters.')).toBeVisible();
	await expect(calendar.getByRole('button', { name: /^December 10, 2026/ })).toHaveAccessibleName(/0 matching deadlines/);

	await calendar.getByRole('button', { name: 'Clear filters' }).click();
	await calendar.getByRole('button', { name: 'Previous month' }).click();
	await expect(calendar.getByRole('heading', { name: 'November 2026' })).toBeVisible();
	await calendar.getByRole('button', { name: 'Today', exact: true }).click();
	await expect(calendar.getByRole('button', { name: /December 9, 2026/ })).toHaveAttribute('aria-pressed', 'true');
});

test('today stays on the Manila date when changing calendar years', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-12T16:30:00Z'));
	await publishYears(page, 2026, 2027);
	await page.route('**/calendar-2027.json', route => route.fulfill({ json: taxmate2027 }));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	const current = calendar.locator('[aria-current="date"]');
	const selected = calendar.locator('[aria-pressed="true"]');
	await expect(current).toHaveAccessibleName(/^December 13, 2026/);
	await selectYear(page, 2027);
	await expect(calendar.getByRole('heading', { name: 'December 2027' })).toBeVisible();
	await expect(current).toHaveCount(0);
	await expect(selected).toHaveAccessibleName(/^December 1, 2027/);
	await expect(calendar.getByRole('button', { name: /^December 13, 2027/ })).toHaveAttribute('aria-pressed', 'false');

	await calendar.getByRole('button', { name: 'Today', exact: true }).click();
	await expect(current).toHaveAccessibleName(/^December 13, 2026/);
	await expect(current).toHaveAttribute('aria-pressed', 'true');
	await calendar.getByRole('button', { name: /^December 10, 2026/ }).click();
	await expect(current).toHaveAttribute('aria-pressed', 'false');
	await expect(selected).toHaveAccessibleName(/^December 10, 2026/);
	await selectYear(page, 2027);
	await expect(selected).toHaveAccessibleName(/^December 10, 2027/);
	await expect(current).toHaveCount(0);
});

test('only lists published calendars and removes uncached choices offline', async ({ page, context }) => {
	await publishYears(page, 2026, 2028);
	await page.goto('/?date=2026-12-10');
	const menu = await yearMenu(page);
	await expect(menu.getByRole('checkbox')).toHaveText(['2026', '2028']);
	await expect(menu.getByRole('checkbox', { name: '2026' })).toBeChecked();
	await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
	await context.setOffline(true);
	await expect(menu.getByRole('checkbox')).toHaveText(['2026']);
	await context.setOffline(false);
	await expect(menu.getByRole('checkbox')).toHaveText(['2026', '2028']);
});

test('shows an unpublished year without presenting a blank schedule, and retries', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-31T16:30:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await expect(calendar.getByRole('alert')).toContainText('2027 calendar has not been published');
	await expect(calendar.getByRole('group', { name: 'Days of the month' })).toHaveCount(0);
	const menu = await yearMenu(page);
	await expect(menu.getByRole('checkbox')).toHaveText(['2026']);
	await menu.getByRole('button', { name: 'Cancel' }).click();
	await page.route(asset, route => route.fulfill({ json: calendar2027 }), { times: 1 });
	await calendar.getByRole('button', { name: 'Retry' }).click();
	await expect(calendar.getByText('Sample 2027 filing')).toBeVisible();
	await expect(calendar.getByRole('button', { name: /January 1, 2027.*Sample holiday/ })).toHaveAttribute('aria-current', 'date');
	await selectYear(page, 2026);
	await expect(calendar.getByRole('heading', { name: 'January 2026' })).toBeVisible();
	await expect(calendar.locator('[aria-current="date"]')).toHaveCount(0);
});

test('year and action filters apply independently if a listed file disappears', async ({ page }) => {
	await publishYears(page, 2026, 2027);
	await page.goto('/?date=2026-12-10');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await expect(calendar.getByRole('combobox')).toHaveCount(0);
	await calendar.getByRole('searchbox').fill('1601-C');
	await calendar.getByRole('button', { name: 'Filters', exact: true }).click();
	const menu = page.getByRole('dialog', { name: /^Filters/ });
	await menu.getByRole('button', { name: 'Deadline action' }).click();
	await menu.getByRole('checkbox', { name: 'e-Payment', exact: true }).click();
	await menu.getByRole('button', { name: 'Apply', exact: true }).click();
	await expect(calendar.getByText('1 matching deadline', { exact: true })).toBeVisible();
	await selectYear(page, 2027);
	await expect(calendar.getByRole('alert')).toContainText('2027 calendar has not been published');
	await selectYear(page, 2026);
	await expect(calendar.getByRole('searchbox')).toHaveValue('1601-C');
	await expect(calendar.getByText('1 matching deadline', { exact: true })).toBeVisible();
	await expect(calendar.getByRole('button', { name: 'Filters (1)' })).toBeFocused();
	await expect(page).toHaveURL(/date=2026-12-10/);
	await expect((await yearMenu(page)).getByRole('checkbox')).toHaveText(['2026']);
});

test('July 30 includes deadlines from both source records', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-07-30T02:00:00Z'));
	await page.goto('/');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await expect(calendar.getByRole('button', { name: /July 30, 2026.*5 deadlines/ })).toHaveAttribute('aria-pressed', 'true');
	await expect(calendar.getByText(/eAFS/).first()).toBeVisible();
});

test('crosses December, caches years independently and rejects invalid updates', async ({ page }, info) => {
	await publishYears(page, 2026, 2027, 2028);
	await page.setViewportSize({ width: 360, height: 800 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.route('**/calendar-2027.json', route => route.fulfill({ json: calendar2027 }));
	await page.goto('/?date=2026-12-10');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await calendar.getByRole('button', { name: 'Next month' }).click();
	await expect(page).toHaveURL(/date=2027-01-01/);
	await expect(calendar.getByText('Sample 2027 filing')).toBeVisible();
	await expect(calendar.getByText('Sample holiday', { exact: true })).toBeVisible();
	expect(await calendar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
	await calendar.screenshot({ path: info.outputPath('calendar-mobile.png') });

	await page.route(release, route => route.abort());
	await page.route(asset, route => route.fulfill({ json: calendar2026 }), { times: 1 });
	await page.reload();
	await expect(calendar.getByText(/Showing the saved 2027/)).toBeVisible();
	await expect(calendar.getByText('Sample 2027 filing')).toBeVisible();
	const menu = await yearMenu(page);
	await expect(menu.getByRole('checkbox')).toHaveText(['2026', '2027']);
	await menu.getByRole('button', { name: 'Cancel' }).click();
	await page.route(asset, route => route.abort());
	await calendar.getByRole('button', { name: 'Previous month' }).click();
	await expect(calendar.getByText(/Showing the saved 2026/)).toBeVisible();
	await expect(calendar.getByRole('button', { name: /December 10, 2026, 2 deadlines/ })).toBeVisible();
	await selectYear(page, 2027);
	await expect(calendar.getByText(/Showing the saved 2027/)).toBeVisible();
	await expect(calendar.getByRole('heading', { name: 'December 2027' })).toBeVisible();
});

test('handles leap dates and ignores late responses after changing the year', async ({ page }) => {
	await publishYears(page, 2026, 2027, 2028);
	const delayed = page.waitForRequest('**/calendar-2027.json');
	let resume!: () => void;
	const hold = new Promise<void>(resolve => { resume = resolve; });
	await page.route('**/calendar-2027.json', async route => {
		await hold;
		await route.fulfill({ json: calendar2027 });
	});
	await page.route('**/calendar-2028.json', route => route.fulfill({ json: {
		year: 2028, holidays: [], days: [{ date: '2028-02-29', deadlines: [filing] }]
	} }));
	await page.goto('/?date=2028-02-29');
	await expect(page.getByRole('button', { name: /February 29, 2028, 1 deadline/ })).toHaveAttribute('aria-pressed', 'true');
	await selectYear(page, 2027);
	await delayed;
	const loading = page.getByRole('region', { name: 'BIR Tax Calendar' }).locator('[data-slot="content-skeleton"]');
	await expect(loading).toBeVisible();
	await expect(loading).toHaveText('Loading the 2027 calendar…');
	await expect(page).toHaveURL(/date=2027-02-28/);
	await selectYear(page, 2026);
	await expect(page.getByRole('heading', { name: 'February 2026' })).toBeVisible();
	await expect(loading).toHaveCount(0);
	const late = page.waitForResponse('**/calendar-2027.json');
	resume();
	await late;
	await expect(page.getByRole('button', { name: /February 28, 2026/ })).toHaveAttribute('aria-pressed', 'true');
});

test('the 2027 release keeps holiday types and the standard calendar subtitle offline', async ({ page }) => {
	await publishYears(page, 2026, 2027);
	await page.route('**/calendar-2027.json', route => route.fulfill({ json: taxmate2027 }));
	await page.goto('/?date=2026-02-25');
	const calendar = page.getByRole('region', { name: 'BIR Tax Calendar' });
	await selectYear(page, 2027);
	await expect(calendar.getByText(/EDSA People Power Revolution Anniversary.*Special working day/)).toBeVisible();
	await expect(calendar.getByText('2027 filing, payment, and submission deadlines', { exact: true })).toBeVisible();
	await expect(calendar.getByText('2550Q', { exact: true })).toBeVisible();
	await page.route(asset, route => route.abort());
	await page.route(release, route => route.abort());
	await page.reload();
	await expect(calendar.getByText(/Showing the saved 2027/)).toBeVisible();
	await expect(calendar.getByText('2027 filing, payment, and submission deadlines', { exact: true })).toBeVisible();
	await calendar.getByRole('button', { name: 'Next month' }).click();
	await calendar.getByRole('button', { name: /^March 25, 2027/ }).click();
	await expect(calendar.getByText(/Maundy Thursday.*Regular holiday/)).toBeVisible();
	await expect(calendar.getByRole('note')).toContainText(
		'Deadlines which fall on weekends, holidays, and non-working holidays shall be moved to the next working day.'
	);
	await expect(calendar.getByText(/Quarterly VAT return.*2027-02-28/)).toBeVisible();
	await expect(calendar.getByText(/moved from/)).toHaveCount(0);
	await calendar.getByRole('button', { name: /^March 27, 2027/ }).click();
	await expect(calendar.getByText(/Black Saturday.*Special non-working day/)).toBeVisible();
	await calendar.getByRole('button', { name: /^March 29, 2027/ }).click();
	await expect(calendar.getByText(/Quarterly VAT return/)).toHaveCount(0);
});

import { expect, test, type Locator, type Page } from '@playwright/test';
import { formPath, goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.routeWebSocket('**/*', (socket) => socket.close());
});

async function openVatCreditDrawer(page: Page, theme: 'light' | 'dark' = 'dark', palette = 'catppuccin') {
	await page.setViewportSize({ width: 1440, height: 900 });
	await seedWorkspace(page, theme, 'loaded', { taxpayerClassification: 'N' }, []);
	await page.addInitScript((colorPalette) => localStorage.setItem('taxmate-ph-palette', colorPalette), palette);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/2550Q?new=true`);
	await goToReturnPage(page, 4);
	const title = 'Schedule 6 — Creditable VAT withheld';
	const schedule = page.getByRole('region', { name: title, exact: true });
	const opener = schedule.getByRole('button', { name: 'Add item', exact: true });
	await opener.click();
	const drawer = page.getByRole('dialog', { name: title, exact: true });
	await expect(drawer).toBeVisible();
	return { drawer, opener };
}

async function edges(locator: Locator) {
	return locator.evaluate((element) => {
		const { left, right } = element.getBoundingClientRect();
		return { left, right };
	});
}

test('legacy VAT drawer fields use the available rails on desktop and mobile', async ({ page }) => {
	const { drawer, opener } = await openVatCreditDrawer(page);
	const fields = drawer.locator('.schedule-drawer-fields');
	const agent = drawer.getByRole('textbox', { name: 'Withholding agent', exact: true }).locator('..');
	const applied = drawer.getByRole('textbox', { name: 'Applied in this return', exact: true }).locator('..');
	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 640 });
		await expect.poll(async () => {
			const [rail, name, rightAmount] = await Promise.all([edges(fields), edges(agent), edges(applied)]);
			return Math.max(Math.abs(name.left - rail.left), Math.abs(name.right - rail.right), Math.abs(rightAmount.right - rail.right));
		}).toBeLessThanOrEqual(1);
		await expect(drawer.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport();
	}
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
});

test('required drawer dates expose the requirement on each segment', async ({ page }) => {
	const { drawer } = await openVatCreditDrawer(page);
	const date = drawer.getByRole('group', { name: 'Period covered', exact: true });
	for (const name of ['Month', 'Day', 'Year']) {
		await expect(date.getByRole('spinbutton', { name, exact: true })).toHaveAttribute('aria-required', 'true');
	}
});

test('focused date placeholders use the selected foreground in dark mode', async ({ page }) => {
	const { drawer } = await openVatCreditDrawer(page);
	const date = drawer.getByRole('group', { name: 'Period covered', exact: true });
	const month = date.getByRole('spinbutton', { name: 'Month', exact: true });
	await expect(month).toBeFocused();
	await expect.poll(() => month.evaluate((control) =>
		getComputedStyle(control, '::placeholder').color === getComputedStyle(control).color
	)).toBe(true);
});

test('unfocused date placeholders meet text contrast in Teal light mode', async ({ page }) => {
	const { drawer } = await openVatCreditDrawer(page, 'light', 'teal');
	const date = drawer.getByRole('group', { name: 'Period covered', exact: true });
	await drawer.getByRole('textbox', { name: 'Withholding agent', exact: true }).focus();
	const month = date.getByRole('spinbutton', { name: 'Month', exact: true });
	await expect.poll(() => month.evaluate((control) => {
		function luminance(color: string) {
			const [red, green, blue] = color.match(/\d+/g)!.slice(0, 3).map((part) => {
				const channel = Number(part) / 255;
				return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
		}
		const foreground = luminance(getComputedStyle(control, '::placeholder').color);
		const background = luminance(getComputedStyle(control.closest('[role="group"]')!).backgroundColor);
		return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
	})).toBeGreaterThanOrEqual(4.5);
});

test('withholding drawer separates Delete from Cancel and Update', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await seedWorkspace(page);
	await page.goto(formPath);
	await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });
	const remove = drawer.getByRole('button', { name: 'Delete item', exact: true });
	const cancel = drawer.getByRole('button', { name: 'Cancel', exact: true });
	await expect.poll(async () => {
		const [removeEdge, cancelEdge, sheetEdge] = await Promise.all([edges(remove), edges(cancel), edges(drawer)]);
		return removeEdge.left - sheetEdge.left < 24 && cancelEdge.left - removeEdge.right > 32;
	}).toBe(true);
	await cancel.click();
	await expect(page.getByRole('button', { name: 'Edit line item 1', exact: true })).toBeFocused();
});

test('generic withholding drawer title follows its leading schedule context', async ({ page }) => {
	await seedWorkspace(page);
	await page.goto(formPath);
	await page.getByRole('button', { name: 'Edit line item 1', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Edit line item 1', exact: true });
	const heading = await drawer.getByRole('heading', { name: 'Edit line item 1', exact: true }).boundingBox();
	const context = await drawer.getByText('Taxes withheld', { exact: true }).boundingBox();
	expect(context?.y ?? Infinity).toBeLessThan(heading?.y ?? -Infinity);
	await expect(drawer).toHaveAccessibleDescription(/Taxes withheld/);
});

test('blank corporate fixed-slot entry stays open and points to the description', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1702EX?new=true`);
	await goToReturnPage(page, 4);
	const list = page.locator('.line-list').filter({ has: page.getByRole('heading', { name: /^Amortization \(/ }) });
	await list.getByRole('button', { name: 'Add item', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Add item', exact: true });
	const add = drawer.getByRole('button', { name: 'Add item', exact: true });
	const description = drawer.getByRole('textbox', { name: 'Description', exact: true });
	await add.click();
	await expect(drawer).toBeVisible();
	await expect(description).toBeFocused();
	await expect(description).toHaveAccessibleDescription('Enter a description or an amount.');

	await description.fill('Fully amortized asset');
	await drawer.getByRole('textbox', { name: 'Amount', exact: true }).fill('0');
	await add.click();
	await expect(drawer).toBeHidden();
	await expect(list.getByRole('button', { name: 'Fully amortized asset', exact: true })).toBeVisible();
});

test('January 1701 special deduction identifies Description, Legal basis and a sole Amount as required', async ({ page }) => {
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'I', civilStatus: 'Single' }, [{
		id: 'special-deduction', taxpayerId, formCode: '1701v2018', returnPeriod: '2025', status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			'frm1701:txtPg1I1Year': '2025',
			'frm1701:rdoPg1I7ATC': 'II012',
			'frm1701:rdoPg1I21AMethodDeduction': 'Itemized',
			'frm1701:txtPg3IShed5_1Desc': 'Eligible deduction',
			'frm1701:txtPg3IShed5_1Legal': 'Statutory provision',
			'frm1701:txtPg3IShed5_1Amt': '1200'
		}
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1701v2018?return=special-deduction`);
	await goToReturnPage(page, 3);
	const schedule = page.getByRole('region', { name: 'Schedule 5 · Special deductions · Taxpayer', exact: true });
	await schedule.getByRole('button', { name: 'Edit Item 1', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Schedule 5 · Special deductions · Taxpayer', exact: true });
	for (const label of ['Description', 'Legal basis', 'Amount']) {
		await expect(drawer.getByRole('textbox', { name: label, exact: false })).toHaveJSProperty('required', true);
	}
});

test('January 1701 reconciliation drawer wraps long labels at 320px', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 760 });
	await seedWorkspace(page, 'dark', 'loaded', { taxpayerClassification: 'I', civilStatus: 'Single' }, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1701v2018?new=true`);
	await goToReturnPage(page, 4);
	for (const title of ['Non-deductible expense or other taxable income', 'Non-taxable income or income subject to final tax']) {
		const section = page.locator('[data-income-records]').filter({ has: page.getByRole('heading', { name: new RegExp(`^${title}`) }) });
		await section.getByRole('button', { name: 'Add item', exact: true }).click();
		const drawer = page.getByRole('dialog', { name: 'Add item', exact: true }).and(page.locator('dialog[data-open]'));
		await expect(drawer).toHaveAccessibleDescription(title);
		await page.setViewportSize({ width: 320, height: 640 });
		const overflow = await drawer.locator('.sheet-panel').evaluate((panel) => panel.scrollWidth - panel.clientWidth);
		expect(overflow).toBeLessThanOrEqual(1);
		await expect(drawer.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport();
		await page.keyboard.press('Escape');
		await expect(section.getByRole('button', { name: 'Add item', exact: true })).toBeFocused();
		await page.setViewportSize({ width: 1440, height: 760 });
	}
});

test('June 1701 pairs joint non-operating income amounts and stacks them on mobile', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 760 });
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'I', civilStatus: 'Married' }, [{
		id: 'joint-income', taxpayerId, formCode: '1701', returnPeriod: '2017', status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			'frm1701:txtPg1I1Year': '2017',
			'frm1701:rdoPg1Pt1I14Status': 'Married',
			'frm1701:rdoPg1Pt1I15Income': 'WithIncome',
			'frm1701:rdoPg1Pt1I16FilingStatus': 'Joint'
		}
	}]);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1701?return=joint-income`);
	await goToReturnPage(page, 6);
	const records = page.getByRole('table', { name: /Schedule 5.*Non-Operating Income/i }).locator('[data-income-records]');
	await records.getByRole('button', { name: 'Add item', exact: true }).click();
	const drawer = page.getByRole('dialog', { name: 'Add item', exact: true });
	const taxpayer = drawer.getByRole('textbox', { name: 'Taxpayer amount', exact: true }).locator('..');
	const spouse = drawer.getByRole('textbox', { name: 'Spouse amount', exact: true }).locator('..');
	await drawer.evaluate(async (dialog) => {
		await Promise.allSettled(dialog.getAnimations({ subtree: true }).map((animation) => animation.finished));
	});
	const from = (await taxpayer.boundingBox())!;
	const to = (await spouse.boundingBox())!;
	expect(from.y).toBeCloseTo(to.y, 0);
	expect(from.x + from.width).toBeLessThan(to.x);
	await page.setViewportSize({ width: 320, height: 640 });
	const narrowFrom = (await taxpayer.boundingBox())!;
	const narrowTo = (await spouse.boundingBox())!;
	expect(narrowFrom.y).toBeLessThan(narrowTo.y);
	expect(narrowFrom.x).toBeCloseTo(narrowTo.x, 0);
});

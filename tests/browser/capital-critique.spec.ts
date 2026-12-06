import { expect, test } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId } from './fixtures';

test('1704 groups the incorporation dates and aligns taxable income with the computation amounts', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1040 });
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
	await page.getByRole('button', { name: 'Create return', exact: true }).click();
	await page.getByRole('combobox', { name: 'Search BIR forms' }).fill('1704');
	await page.getByRole('option', { name: /1704/ }).click();

	const incorporation = page.locator('[data-slot="date-input"]').filter({ hasText: /Date of incorporation/i });
	const registration = page.locator('[data-slot="date-input"]').filter({ hasText: /Date of registration with the BIR/i });
	const income = page.locator('input[id="frm1704:taxableIncome"]');
	const loss = page.locator('input[id="frm1704:nolco"]');
	const computation = page.getByRole('region', { name: 'Part II · Computation of tax' });

	await expect(incorporation).toBeVisible();
	await expect(registration).toBeVisible();
	const incorporationRow = page.locator('.profile-extra').filter({ has: incorporation });
	await expect.soft(incorporationRow.filter({ has: registration })).toHaveCount(1, { timeout: 1000 });
	await expect.soft(computation.locator(income)).toBeVisible({ timeout: 1000 });
	const incorporationBox = (await incorporation.boundingBox())!;
	const registrationBox = (await registration.boundingBox())!;
	expect.soft(registrationBox.y).toBeCloseTo(incorporationBox.y);
	expect.soft(registrationBox.x).toBeGreaterThan(incorporationBox.x + incorporationBox.width);
	const incomeBox = (await income.boundingBox())!;
	const lossBox = (await loss.boundingBox())!;
	expect.soft(Math.abs(incomeBox.x - lossBox.x)).toBeLessThan(1);
	expect.soft(Math.abs(incomeBox.width - lossBox.width)).toBeLessThan(1);

	await page.setViewportSize({ width: 390, height: 844 });
	const narrowIncorporation = (await incorporation.boundingBox())!;
	const narrowRegistration = (await registration.boundingBox())!;
	expect(narrowRegistration.y).toBeGreaterThan(narrowIncorporation.y + narrowIncorporation.height);
	expect(narrowRegistration.x + narrowRegistration.width).toBeLessThanOrEqual(390);
});

test('1704 edits bounded income additions and preserves the numbered slots of a sparse draft', async ({ page }) => {
	const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;
	const prefix = 'frm1704:taxExemptIncome';
	const populatedSlots = [1, 2, 3, 4, 5, 6, 7, 8, 10];
	const values = Object.fromEntries(populatedSlots.flatMap(index => [
		[`${prefix}${index}Description`, `Existing addition ${index}`],
		[`${prefix}${index}Amount`, String(index)]
	]));
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, [{
		id: 'sparse-1704', taxpayerId, formCode: '1704', returnPeriod: '2020-12',
		status: 'Draft', updatedAt: 1794441600000, finalFlag: '0', values
	}]);
	await page.goto(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await goToReturnPage(page, 2);
	const schedule = page.getByRole('region', { name: '14 · Tax-exempt income' });
	const add = schedule.getByRole('button', { name: 'Add tax-exempt income' });
	const drawer = page.getByRole('dialog');
	const editTenth = schedule.getByRole('button', { name: /Edit .+ 10: Existing addition 10/ });

	await expect(schedule.getByRole('heading')).toContainText('9/10');
	await add.click();
	await drawer.getByRole('textbox', { name: /Particulars/ }).fill('Cancelled addition');
	await drawer.getByRole('button', { name: 'Cancel' }).click();
	await expect(add).toBeFocused();
	await expect(schedule.getByRole('heading')).toContainText('9/10');
	await expect(schedule).not.toContainText('Cancelled addition');

	await add.click();
	await drawer.getByRole('textbox', { name: /Particulars/ }).fill('New ninth addition');
	await drawer.getByRole('textbox', { name: /Amount/ }).fill('123.50');
	await drawer.getByRole('button', { name: 'Add tax-exempt income' }).click();
	await expect(schedule.getByRole('heading')).toContainText('10/10');
	await expect(add).toBeDisabled();
	await expect(editTenth).toBeVisible();
	await expect(page.getByRole('region', { name: '15 · Income excluded from gross income' })
		.getByRole('button', { name: 'Add excluded income' })).toBeEnabled();

	await schedule.getByRole('button', { name: /Edit .+ 1: Existing addition 1$/ }).click();
	await drawer.getByRole('button', { name: 'Delete item' }).click();
	await expect(schedule.getByRole('heading')).toContainText('9/10');
	await expect(editTenth).toBeVisible();
	await schedule.getByRole('button', { name: 'Undo' }).click();
	await expect(schedule.getByRole('heading')).toContainText('10/10');

	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await goToReturnPage(page, 2);
	await expect(schedule).toContainText('New ninth addition');
	await expect(editTenth).toBeVisible();
	const roundTrip = await page.evaluate((key) => {
		const draft = JSON.parse(localStorage.getItem('ebirforms-created-returns-v1') ?? '{}').returns
			.find((item: { id: string }) => item.id === 'sparse-1704');
		return [draft.values[key + '9Description'], draft.values[key + '9Amount'], draft.values[key + '10Description']];
	}, prefix);
	expect(roundTrip).toEqual(['New ninth addition', '123.50', 'Existing addition 10']);
});

test('1706 keeps paired valuation items on one line and gives each amount the standard input width on desktop', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1040 });
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1706?new=true`);
	await goToReturnPage(page, 2);

	const table = page.getByRole('table', { name: 'Part I · Fair market value at the time of sale' });
	const numbers = table.locator('tbody .item-number');
	const values = table.getByRole('textbox');
	const sellingPrice = page.getByRole('textbox', { name: /Gross selling price/ });
	await expect(values).toHaveCount(4);
	await expect(sellingPrice).toBeVisible();
	await values.first().fill('123456789.25');
	await values.nth(1).focus();
	await expect(values.first()).toHaveValue('123,456,789.25');

	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 1040 });
		const itemGeometry = await numbers.evaluateAll(cells => cells.map(cell => {
			const tokens = [...cell.querySelectorAll('.item-token')].map(token => token.getBoundingClientRect());
			return {
				sameLine: tokens.every(token => token.top === tokens[0].top),
				insideCell: tokens.every(token => token.right <= cell.getBoundingClientRect().right)
			};
		}));
		expect.soft(itemGeometry, `item numbers at ${width}px`).toEqual([
			{ sameLine: true, insideCell: true }, { sameLine: true, insideCell: true }
		]);
		const amounts = await values.evaluateAll(inputs => inputs.map(input => {
			const { left, right, width } = input.getBoundingClientRect();
			return { left, right, width };
		}));
		const standardWidth = (await sellingPrice.boundingBox())!.width;
		for (const amount of amounts) {
			expect.soft(Math.abs(amount.width - (width === 1440 ? standardWidth : amounts[0].width))).toBeLessThan(1);
			expect.soft(amount.left).toBeGreaterThanOrEqual(0);
			expect.soft(amount.right).toBeLessThanOrEqual(width);
		}
	}
});

test('1706 follows the chosen valuation branch and distinguishes an entered zero from pending', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1706?new=true`);
	await expect(page.getByRole('heading', { name: 'Part I · Seller' })).toBeVisible();
	await goToReturnPage(page, 3);
	const total = page.locator('output[id="frm1706:payable"]');
	await expect(total).toHaveText('Pending');
	await page.getByRole('button', { name: 'Choose the type of transaction' }).click();
	await page.getByRole('combobox', { name: 'Type of transaction' }).click();
	await page.getByRole('option', { name: 'Foreclosure sale' }).click();
	await page.getByRole('button', { name: 'Enter the bid price' }).click();
	await expect(page.getByText('Transaction type: Foreclosure sale')).toBeVisible();
	const bid = page.getByRole('textbox', { name: /Bid price/ });
	await expect(bid).toBeFocused();
	await bid.fill('0');
	await goToReturnPage(page, 3);
	await expect(total).toHaveText('0.00');
});

test('revised Form 1707 draws one complete bottom rule under the tax agent dates', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/1707v2018?new=true`);
	await goToReturnPage(page, 2);
	const section = page.getByRole('region', { name: 'Tax agent, if applicable' });
	const paper = page.locator('.business-tax-paper');
	const borderColor = await paper.evaluate(element => getComputedStyle(element).borderBottomColor);

	for (const width of [1440, 1024, 390]) {
		await page.setViewportSize({ width, height: 1040 });
		const sectionBox = (await section.boundingBox())!;
		const paperBox = (await paper.boundingBox())!;
		const sectionEnd = Math.round(sectionBox.y + sectionBox.height - paperBox.y);
		const image = await paper.screenshot({ animations: 'disabled', scale: 'css' });
		const fullRules = await page.evaluate(async ({ encoded, sectionEnd, borderColor }) => {
			const screenshot = new Image();
			screenshot.src = `data:image/png;base64,${encoded}`;
			await screenshot.decode();
			const canvas = document.createElement('canvas');
			canvas.width = screenshot.width;
			canvas.height = screenshot.height;
			const context = canvas.getContext('2d')!;
			context.drawImage(screenshot, 0, 0);
			context.fillStyle = borderColor;
			context.fillRect(0, 0, 1, 1);
			const border = [...context.getImageData(0, 0, 1, 1).data];
			return [-2, -1, 0].filter(offset => {
				const pixels = context.getImageData(2, sectionEnd + offset, screenshot.width - 4, 1).data;
				return pixels.every((channel, index) => channel === border[index % 4]);
			}).length;
		}, { encoded: image.toString('base64'), sectionEnd, borderColor });
		expect.soft(fullRules, `bottom rule at ${width}px`).toBe(1);
	}
});

test('revised Form 1707 masks party TINs in summaries and keeps the original TIN and full address in the draft and workpaper', async ({ page }) => {
	await page.routeWebSocket('**/*', socket => socket.close());
	const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;
	await seedWorkspace(page, 'light', 'loaded', {}, []);
	await page.goto(formsPath + '/1707v2021?new=true');
	await expect(page.getByRole('heading', { name: '5 · Filing taxpayer' })).toBeVisible();
	await page.getByRole('button', { name: 'Add seller', exact: true }).click();
	const drawer = page.getByRole('dialog');
	const address = 'Example Tower, 123 Sample Avenue, Barangay San Isidro, Quezon City, Metro Manila 1100';
	await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('Example Seller');
	const addressInput = drawer.locator('textarea').and(drawer.getByRole('textbox', { name: 'Registered address' }));
	await addressInput.fill(address);
	await drawer.getByRole('textbox', { name: 'TIN', exact: true }).fill('123-456-789-00001');
	await drawer.getByRole('button', { name: 'Add seller', exact: true }).click();

	const sellers = page.getByRole('region', { name: '6 · Sellers' });
	await expect(sellers).toContainText('Example Seller');
	await expect(sellers).toContainText('•••–•••–789');
	await expect(sellers).not.toContainText('123-456-789-00001');
	await page.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await page.getByRole('link', { name: /^Edit BIR Form / }).click();
	await sellers.getByRole('button', { name: /Edit seller 1: Example Seller/ }).click();
	await expect(drawer.getByRole('textbox', { name: 'TIN', exact: true })).toHaveValue('123-456-789-00001');
	await expect(addressInput).toHaveValue(address);
	await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
	await page.evaluate(() => {
		const bridge = Reflect.get(window, '__TAURI_INTERNALS__');
		bridge.transformCallback = () => 1;
		bridge.unregisterCallback = () => {};
		const previous = bridge.invoke;
		bridge.invoke = async (command: string, args: { request: { html: string } }) => {
			if (command === 'plugin:dialog|save') return '/tmp/taxmate-capital-tin-test.pdf';
			if (command === 'export_form_pdf') {
				Reflect.set(window, 'capitalPartyWorkpaper', args.request.html);
				return { status: 'exported', path: '/tmp/taxmate-capital-tin-test.pdf' };
			}
			return previous(command, args);
		};
	});
	await page.getByRole('button', { name: 'Print PDF', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Open generated PDF?' })).toBeVisible();
	const html = await page.evaluate(() => String(Reflect.get(window, 'capitalPartyWorkpaper')));
	expect(html).toContain('123-456-789-00001');
	expect(html).toContain(address);
	expect(html).not.toContain('•••–•••–789');
});

for (const code of ['1707v2018', '1707v2021']) {
	test(code + ' missing party errors focus the action for the affected schedule', async ({ page }) => {
		await page.routeWebSocket('**/*', socket => socket.close());
		await seedWorkspace(page, 'light', 'loaded', {}, []);
		await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms/${code}?new=true`);
		await page.getByRole('button', { name: 'Validate', exact: true }).click();
		for (const [role, schedule] of [['seller', 'Sellers'], ['buyer', 'Buyers']]) {
			await page.getByRole('link', { name: `${schedule}: Add at least one ${role}.`, exact: true }).press('Enter');
			await expect(page.getByRole('button', { name: 'Add ' + role, exact: true })).toBeFocused();
		}
	});
}

import { expect, test, type Page } from '@playwright/test';
import { goToReturnPage, seedWorkspace, taxpayerId, openSavedReturn } from './fixtures';

const code = '2552v2018';
const formsPath = `/ebirforms/taxpayers/${taxpayerId}/forms`;

async function selectTransaction(page: Page, option: RegExp) {
	const transaction = page.getByRole('combobox', { name: /kinds of transaction/i });
	await transaction.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await transaction.click();
	await page.getByRole('option', { name: option }).click();
	await expect(transaction).toHaveText(option);
}

test('legacy 2552 keeps stock records in compact rows and edits them in a sidebar', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 960 });
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'stock-drawer', taxpayerId, formCode: '2552', returnPeriod: '20160916',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: {
			'frm2552:txtMonth1': '09', 'frm2552:txtDate': '16', 'frm2552:txtForYr': '2016',
			'frm2552:PayPenalties': 'Y',
			txtDate1: '2016-09-16', txtSeller1: 'Example Seller', txtBuyer1: 'Example Buyer',
			txtIssuingCorp1: 'Example Corporation', txtNumberShares1: '12000', txtTaxableBase1: '480000',
			txtSellerNoTax1: 'Incomplete exempt record'
		}
	}]);
	await page.goto(`${formsPath}/2552?return=stock-drawer`);
	await expect(page.getByRole('region', { name: 'BIR Form 2552 workspace', exact: true })
		.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
	const schedule = page.getByRole('region', { name: 'Taxable stock transactions', exact: true });
	await expect(schedule.getByText('Example Seller', { exact: true })).toBeVisible();
	const row = schedule.getByRole('listitem').first();
	await expect(row).toHaveText(/^1\s*Example Seller\s*2,400\.00$/);
	await expect(schedule.getByRole('textbox')).toHaveCount(0);
	const edit = schedule.getByRole('button', { name: 'Edit item 1' });
	await expect(schedule.getByRole('button', { name: 'Add item', exact: true })).toBeVisible();
	await expect(schedule.getByRole('heading', { level: 3 })).toHaveText('Taxable stock transactions (1/12)');
	await edit.click();
	const drawer = page.getByRole('dialog', { name: 'Taxable stock transactions' });
	await expect(drawer).toHaveAttribute('data-side', 'right');
	await expect(drawer.getByRole('textbox', { name: 'Seller' })).toHaveValue('Example Seller');
	await drawer.screenshot({ path: testInfo.outputPath('2552-stock-sidebar.png'), animations: 'disabled' });
	await drawer.getByRole('textbox', { name: 'Seller' }).fill('Updated Seller');
	await drawer.getByRole('button', { name: 'Update' }).click();
	await expect(schedule.getByText('Updated Seller')).toBeVisible();
	await expect(edit).toBeFocused();
	await edit.click();
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(schedule.getByText('Updated Seller')).toHaveCount(0);
	await expect(schedule.getByRole('heading', { level: 3 })).toHaveText('Taxable stock transactions (0/12)');
	await schedule.getByRole('button', { name: 'Undo' }).click();
	await expect(schedule.getByText('Updated Seller')).toBeVisible();
	await expect(edit).toBeFocused();
	await expect(schedule.getByRole('heading', { level: 3 })).toHaveText('Taxable stock transactions (1/12)');
	await expect(drawer).not.toBeVisible();
	const checkAmountAlignment = async () => {
		const amount = await row.getByText('2,400.00', { exact: true }).boundingBox();
		const total = await schedule.getByRole('status', { name: 'Total tax due on these transactions' }).boundingBox();
		expect(amount!.x + amount!.width).toBeCloseTo(total!.x + total!.width, 0);
	};
	await checkAmountAlignment();
	await schedule.screenshot({ path: testInfo.outputPath('2552-stock-summary-desktop.png'), animations: 'disabled' });
	await page.setViewportSize({ width: 390, height: 900 });
	const sidebar = page.locator('aside.sidebar');
	if (await sidebar.getAttribute('data-mobile-open') === 'true') {
		await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
	}
	await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
	await checkAmountAlignment();
	await schedule.screenshot({ path: testInfo.outputPath('2552-stock-summary-narrow.png'), animations: 'disabled' });
	await page.getByRole('button', { name: 'More return actions', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Validate', exact: true }).click();
	await page.getByRole('link', { name: 'Buyer: Complete this stock transaction.' }).click();
	const exemptDrawer = page.getByRole('dialog', { name: 'Transactions exempt from percentage tax' });
	await expect(exemptDrawer.getByRole('textbox', { name: 'Buyer' })).toBeFocused();
	await expect(exemptDrawer.getByRole('textbox', { name: 'Seller' })).toHaveValue('Incomplete exempt record');
});

test('revised 2552 shows stock transaction entry only for the selected schedule', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 900 });
	await page.routeWebSocket('**/*', socket => socket.close());
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, []);
	await page.goto(`${formsPath}/${code}?new=true`);
	const workspace = page.getByRole('region', { name: `BIR Form ${code} workspace` });
	await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
	await page.keyboard.press('Escape');

	const schedule = (number: number) =>
		workspace.getByRole('heading', { name: new RegExp(`^Part V · Details of taxable transactions · Schedule ${number} ·`) }).locator('../..');
	await goToReturnPage(page, 2);
	for (const number of [1, 2, 3]) {
		const inactive = schedule(number);
		await expect(inactive.getByRole('listitem')).toHaveCount(0, { timeout: 2_000 });
		await expect(inactive.getByRole('button', { name: 'Add item', exact: true })).toHaveCount(0);
		await expect(inactive.getByRole('status', { name: /total tax due/i })).toHaveCount(0);
		await expect(inactive.getByText('No transaction type selected.')).toBeVisible();
	}

	await workspace.getByRole('button', { name: 'To Item 11 · Kinds of transaction', exact: true }).press('Enter');
	await expect(workspace.getByRole('combobox', { name: /kinds of transaction/i })).toBeFocused();
	await selectTransaction(page, /listed and traded through a stock exchange/i);
	await goToReturnPage(page, 2);
	const stockExchange = schedule(1);
	await expect(stockExchange.getByText('No items added')).toBeVisible();
	const addTrade = stockExchange.getByRole('button', { name: 'Add item', exact: true });
	await addTrade.click();
	const tradeDrawer = page.getByRole('dialog', { name: /^Part V · Details of taxable transactions · Schedule 1/ });
	await tradeDrawer.getByRole('spinbutton', { name: 'Month' }).fill('07');
	await tradeDrawer.getByRole('spinbutton', { name: 'Day' }).fill('01');
	await tradeDrawer.getByRole('spinbutton', { name: 'Year' }).fill('2019');
	await tradeDrawer.getByRole('textbox', { name: 'Seller', exact: true }).fill('Example Stock Seller');
	await tradeDrawer.getByRole('textbox', { name: 'Buyer', exact: true }).fill('Example Stock Buyer');
	await tradeDrawer.getByRole('textbox', { name: 'Issuing corporation', exact: true }).fill('Example Corporation');
	await tradeDrawer.getByRole('textbox', { name: 'Number of shares', exact: true }).fill('15');
	await tradeDrawer.getByRole('textbox', { name: 'Tax base', exact: true }).fill('250000');
	await tradeDrawer.getByRole('button', { name: 'Add item', exact: true }).click();
	await expect(tradeDrawer).not.toBeVisible();
	await expect(addTrade).toBeFocused();
	await expect(stockExchange.getByRole('heading', { level: 3 })).toContainText('(1/5)');
	await expect(stockExchange.getByText('Example Stock Seller')).toBeVisible();
	await workspace.getByRole('button', { name: 'Save draft', exact: true }).click();
	await expect(page).toHaveURL(formsPath);
	await openSavedReturn(page, /^Edit BIR Form 2552v2018/);

	await goToReturnPage(page, 1);
	await selectTransaction(page, /initial public offering · primary/i);
	await goToReturnPage(page, 2);
	await expect(stockExchange.getByRole('listitem')).toHaveCount(0);
	await expect(schedule(2).getByRole('button', { name: 'Add item', exact: true })).toBeVisible();
	const exempt = workspace.getByRole('heading', { name: /^Part VI · Details of transactions not subject/i }).locator('../..');
	await expect(exempt.getByRole('button', { name: 'Add item', exact: true })).toBeVisible();

	await goToReturnPage(page, 1);
	await selectTransaction(page, /listed and traded through a stock exchange/i);
	await goToReturnPage(page, 2);
	await expect(stockExchange.getByText('Example Stock Seller')).toBeVisible();

	const summary = workspace.getByRole('region', { name: /summary of transactions not subject to tax/i });
	const rows = summary.getByRole('listitem');
	const before = await rows.count();
	const add = summary.getByRole('button', { name: 'Add item', exact: true });
	await add.click();
	const drawer = page.getByRole('dialog', { name: /Summary of transactions not subject to tax/i });
	await expect(drawer).toHaveAttribute('data-side', 'right');
	await drawer.getByRole('textbox', { name: 'Transaction classification' }).fill('Example exempt transaction');
	await drawer.getByRole('textbox', { name: 'Amount involved' }).fill('60000');
	await drawer.getByRole('button', { name: 'Add item', exact: true }).click();
	await expect(add).toBeFocused();
	await expect(rows).toHaveCount(before + 1);
	await expect(rows.last()).toContainText('60,000.00');
});


test('revised 2552 stops adding at five printed lines and keeps existing overflow editable', async ({ page }) => {
	const sellers = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [
		`frm2552:txtPg2Pt5Sch1Seller${index + 1}`, `Saved Seller ${index + 1}`
	]));
	await seedWorkspace(page, 'light', 'loaded', { taxpayerClassification: 'N' }, [{
		id: 'stock-overflow', taxpayerId, formCode: code, returnPeriod: '20190701',
		status: 'Draft', finalFlag: '0', updatedAt: 1794441600000,
		values: { 'frm2552:rdoPg1I11Transaction': 'LSE', stockTradeRows1: '6', ...sellers }
	}]);
	await page.goto(`${formsPath}/${code}?return=stock-overflow`);
	await goToReturnPage(page, 2);

	const schedule = page.getByRole('region', { name: /^Part V · Details of taxable transactions · Schedule 1/ });
	const heading = schedule.getByRole('heading', { level: 3 });
	const add = schedule.getByRole('button', { name: 'Add item', exact: true });
	const drawer = page.getByRole('dialog', { name: /^Part V · Details of taxable transactions · Schedule 1/ });

	await expect(heading).toContainText('(6/5)');
	await expect(add).toBeDisabled();
	await schedule.getByRole('button', { name: 'Edit item 6: Saved Seller 6' }).click();
	await expect(drawer.getByRole('textbox', { name: 'Seller', exact: true })).toHaveValue('Saved Seller 6');
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(heading).toContainText('(5/5)');
	await expect(add).toBeDisabled();

	await schedule.getByRole('button', { name: 'Edit item 5: Saved Seller 5' }).click();
	await drawer.getByRole('button', { name: 'Delete item', exact: true }).click();
	await expect(heading).toContainText('(4/5)');
	await expect(add).toBeEnabled();
});

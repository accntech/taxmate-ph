import { expect, test } from '@playwright/test';
import { openDesignSystemFixture, seedWorkspace } from './fixtures';

const fixtureTitle = 'Submit 2550Q for filing?';

for (const width of [1440, 390]) {
	test(`dialog animates opening and closing at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 960 });
		await seedWorkspace(page);
		await openDesignSystemFixture(page);
		const trigger = page.getByRole('button', { name: 'Open dialog', exact: true });
		await trigger.scrollIntoViewIfNeeded();
		await trigger.evaluate((el: HTMLButtonElement) => { el.focus(); el.click(); });
		const dialog = page.locator('dialog').filter({ has: page.getByText(fixtureTitle, { exact: true }) });
		const transitions = () => dialog.evaluate(el => {
			getComputedStyle(el).opacity;
			return el.getAnimations().map(a => (a as CSSTransition).transitionProperty);
		});
		const pollOptions = { intervals: [10, 20, 30, 50] };
		await expect.poll(transitions, pollOptions).toEqual(
			expect.arrayContaining(['opacity', width < 640 ? 'translate' : 'scale'])
		);
		await dialog.evaluate(async el => {
			await Promise.all(el.getAnimations().map(a => a.finished));
		});
		expect(await dialog.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter)).toBe('blur(2px)');
		await page.screenshot({ path: testInfo.outputPath('dialog-open.png') });
		for (const dismissal of ['cancel', 'escape', 'backdrop']) {
			if (dismissal !== 'cancel') {
				await trigger.evaluate((el: HTMLButtonElement) => { el.focus(); el.click(); });
				await expect(dialog).toHaveCSS('opacity', '1');
			}
			if (dismissal === 'escape') await page.keyboard.press('Escape');
			else if (dismissal === 'backdrop') await page.mouse.click(5, 5);
			else await dialog.getByRole('button', { name: 'Cancel', exact: true }).evaluate((el: HTMLButtonElement) => { el.focus(); el.click(); });
			await expect.poll(transitions, { ...pollOptions, message: dismissal }).toContain('opacity');
			await expect(dialog).toBeHidden();
			await expect(trigger).toBeFocused();
		}
	});
}

test('dialog skips motion when reduced motion is requested', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await seedWorkspace(page);
	await openDesignSystemFixture(page);
	await page.getByRole('button', { name: 'Open dialog', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: fixtureTitle, exact: true });
	await expect(dialog).toBeVisible();
	expect(await dialog.evaluate(el => el.getAnimations().length)).toBe(0);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
});

test('dialog can reopen during its exit', async ({ page }) => {
	await seedWorkspace(page);
	await openDesignSystemFixture(page);
	const trigger = page.getByRole('button', { name: 'Open dialog', exact: true });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: fixtureTitle, exact: true });
	await dialog.evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)); });
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).evaluate((el: HTMLButtonElement) => el.click());
	await trigger.evaluate((el: HTMLButtonElement) => el.click());
	await dialog.evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)); });
	await expect(dialog).toHaveAttribute('data-open', '');
	await expect(dialog.and(page.locator(':popover-open'))).toBeVisible();
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
});

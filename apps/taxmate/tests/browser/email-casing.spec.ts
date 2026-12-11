import { expect, test } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';

test('email keeps its original casing when uppercase display is enabled', async ({ page }) => {
 await seedWorkspace(page);
 await page.addInitScript(() => {
  const native = (window as any).__TAURI_INTERNALS__;
  const previous = native.invoke;
  native.invoke = async (command: string, args: any) => {
   if (command === 'save_taxpayer_profile') {
    localStorage.setItem('test-email-profile', JSON.stringify(args.profile));
    return { profile: args.profile, path: 'test-profile.xml' };
   }
   if (command === 'list_taxpayer_profiles') {
    const saved = localStorage.getItem('test-email-profile');
    if (saved) return [JSON.parse(saved)];
   }
   return previous(command, args);
  };
 });
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
 const taxpayerName = page.getByRole('textbox', { name: 'Taxpayer name', exact: true });
 await taxpayerName.fill('Example Services Corporation');
 const email = page.getByRole('textbox', { name: 'Email', exact: true });
 await email.fill('');
 await email.pressSequentially('Mixed.Case@Example.COM');
 await expect(email).toHaveValue('Mixed.Case@Example.COM');
 await email.fill('Pasted.Address@EXAMPLE.COM');
 await expect(email).toHaveValue('Pasted.Address@EXAMPLE.COM');
 await page.getByRole('button', { name: /save/i }).click();
 await expect(page).toHaveURL('/ebirforms/taxpayers');
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/edit`);
 await expect(email).toHaveValue('Pasted.Address@EXAMPLE.COM');
 await expect(email).toHaveCSS('text-transform', 'none');
 await expect(taxpayerName).toHaveValue('Example Services Corporation');
 await expect(taxpayerName).toHaveCSS('text-transform', 'uppercase');
 await taxpayerName.focus();
 await expect(taxpayerName).toHaveCSS('text-transform', 'none');
});

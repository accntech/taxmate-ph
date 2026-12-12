import { expect, test } from '@playwright/test';
import type { Workspace } from '../../src/lib/alphalist/lib/domain';

const workspace: Workspace = {
  version: 1,
  profiles: [{
    id: 'agent', name: 'CEDAR TRADING', tin: '123456789', branch: '0000', rdo: '039',
    classification: 'N', address: '', signatory: '', phone: '', firstName: '', lastName: '', middleName: ''
  }],
  filings: [{ id: 'annual', profileId: 'agent', form: '1604C', year: 2025, month: 12, amended: false }],
  entries: [{
    id: 'employee', filingId: 'annual', schedule: 'D1',
    values: {
      tin: '023456789', branch_code: '0002', last_name: 'SANTOS', first_name: 'JULIA',
      tax_basic_sal: '200000.00', pres_total_comp: '200000.00', pres_nontax_gross_comp_income: '200000.00'
    }
  }],
  recipients: []
};
const profile = {
  id: 'agent', taxpayerName: 'CEDAR TRADING', taxpayerClassification: 'N',
  tin1: '123', tin2: '456', tin3: '789', branchCode: '00000', rdoCode: '039',
  address: '', address2: '', zipCode: '', contactNumber: '', category: 'P', email: ''
};

// Full Chromium includes the PDF viewer.
test.use({ channel: 'chromium' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ workspace, profile }) => {
    localStorage.setItem('taxmate.taxpayer-profiles.v1', JSON.stringify([profile]));
    localStorage.setItem('taxmate.alphalist.v1', JSON.stringify(workspace));
  }, { workspace, profile });
  await page.goto('/alphalist/filings/annual');
  await expect(page.getByRole('link', { name: /SANTOS, JULIA/ })).toBeVisible();
});

test('offers the downloaded employee PDF and restores focus on dismissal', async ({ page }, info) => {
  const trigger = page.getByRole('button', { name: /More actions for SANTOS, JULIA/ });
  const prompt = page.getByRole('dialog', { name: 'Open generated PDF?' });
  const generate = async () => {
    await trigger.click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /Generate Form 2316 for SANTOS, JULIA/ }).click();
    const pdf = await download;
    expect(pdf.suggestedFilename()).toBe('2316-2025-123456789-023456789-0002.pdf');
    await expect(prompt).toContainText('Open the generated Form 2316 in a new tab?');
    await expect(prompt).toContainText(pdf.suggestedFilename());
    expect(page.context().pages()).toHaveLength(1);
    return pdf;
  };
  await generate();
  await page.screenshot({ path: info.outputPath('2316-open.png'), animations: 'disabled' });
  await prompt.getByRole('button', { name: 'Not now' }).click();
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const file = await generate();
  await file.saveAs(info.outputPath('2316.pdf'));
  await page.screenshot({ path: info.outputPath('2316-open-mobile.png'), animations: 'disabled' });
  const popup = page.waitForEvent('popup');
  await prompt.getByRole('button', { name: 'Open PDF' }).click();
  const viewer = await popup;
  await expect(viewer).toHaveURL(/^blob:/);
  await viewer.close();
  await expect(prompt).toBeHidden();
});

test('opens the renamed desktop PDF only when confirmed', async ({ page }) => {
  const path = '/tmp/Employee certificate.pdf';
  await page.evaluate(path => {
    const events: string[] = [];
    Object.assign(window, {
      isTauri: true, certificateEvents: events,
      __TAURI_INTERNALS__: {
        async invoke(command: string, args: { path: string; jobId: string }) {
          if (command === 'plugin:dialog|save') return path;
          if (command === 'save_certificate_pdf' && args.path === path) events.push('saved ' + args.jobId);
          if (command === 'open_generated_pdf') events.push('opened ' + args.jobId);
        }
      }
    });
  }, path);
  const events = () => page.evaluate(() => Reflect.get(window, 'certificateEvents') as string[]);
  await page.getByRole('button', { name: /More actions for SANTOS, JULIA/ }).click();
  await page.getByRole('menuitem', { name: /Generate Form 2316 for SANTOS, JULIA/ }).click();
  const prompt = page.getByRole('dialog', { name: 'Open generated PDF?' });
  await expect(prompt).toContainText(path);
  const saved = await events();
  expect(saved).toEqual([expect.stringMatching(/^saved [\da-f-]+$/)]);
  await prompt.getByRole('button', { name: 'Open PDF' }).click();
  await expect(prompt).toBeHidden();
  expect(await events()).toEqual([saved[0], saved[0].replace('saved ', 'opened ')]);
});

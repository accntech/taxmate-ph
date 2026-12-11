import { expect, test, type Page } from '@playwright/test';
import { seedWorkspace, taxpayerId } from './fixtures';
import { seedLegacyPrintArtwork } from './helpers/legacy-print-artwork';
import { findPdfText, inspectPdf } from './helpers/pdf-inspection';
import type { PrintPaperSize } from '../../src/lib/printing/profiles';

test.beforeEach(async ({ page }) => { await seedLegacyPrintArtwork(page); });

async function exportForm(page: Page, code: string, paper: PrintPaperSize = 'long') {
 await seedWorkspace(page);
 await page.goto(`/ebirforms/taxpayers/${taxpayerId}/forms`);
 const html=await page.evaluate(async ({ code, paper })=>{
  const base='/src/lib';
  const catalog=await import(`${base}/forms/index.ts`);
  const rules=await import(`${base}/forms/withholding/withholding-rules.ts`);
  const reports=await import(`${base}/printing/return-report.ts`);
  const values=rules.createWithholdingValues(code,{tin1:'123',tin2:'456',tin3:'789',branchCode:'0000',rdoCode:'047',taxpayerName:'Sample Trading Corporation',address:'28 Narra Street',address2:'Makati City',zipCode:'1209',contactNumber:'0285550148',category:'P',email:'sample@example.com',lineOfBusiness:'Wholesale Trade',taxpayerClassification:'N'});
  return reports.buildReturnReport(catalog.getFormDefinition(code),values,'Draft',paper);
 },{ code, paper });
 const print=await page.context().newPage();await print.setContent(html);await print.emulateMedia({media:'print'});await print.evaluate(()=>document.fonts.ready);
 return print;
}

for(const code of ['1600PTv2018','1600VTv2018']) {
 test(`${code} PDF reference table headers align with body columns`,async({page},testInfo)=>{
  const print=await exportForm(page,code);
  const pdf=await print.pdf({path:testInfo.outputPath(`${code}.pdf`),preferCSSPageSize:true,printBackground:true});
  const [, pageTwo] = await inspectPdf(pdf);
  if (!pageTwo) throw new Error('Missing reference table page');
  const [table] = findPdfText(pageTwo, 'Table 1');
  if (!table) throw new Error('Missing Table 1 label');
  const rateHeader = findPdfText(pageTwo, 'TAX RATE').find(box => box.y0 > table.y1);
  const atcBody = findPdfText(pageTwo, 'WB 030')[0] ?? findPdfText(pageTwo, 'WV010')[0];
  if (!rateHeader || !atcBody) throw new Error('Missing reference table rate header or ATC body');
  const atcHeader = findPdfText(pageTwo, 'ATC').find(box => Math.abs(box.y0 - rateHeader.y0) < 3);
  const rateBody = [...findPdfText(pageTwo, '3%'), ...findPdfText(pageTwo, '5%')]
   .find(box => Math.abs(box.y0 - atcBody.y0) < 3);
  if (!atcHeader || !rateBody) throw new Error('Missing reference table ATC header or rate body');

  const centerX = (box: { x0: number; x1: number }) => (box.x0 + box.x1) / 2;
  expect(Math.abs(centerX(rateHeader) - centerX(rateBody))).toBeLessThan(2);
  expect(Math.abs(centerX(atcHeader) - centerX(atcBody))).toBeLessThan(2);
  await print.close();
 });
}

const paymentCases = [
 ...['1600','1600WP','1601C','1601E','1601F','1602','1603','1606'].map(code => ({ code, paper: 'long' as const })),
 { code: '1602', paper: 'letter' as const },
 { code: '1602', paper: 'a4' as const },
 { code: '1602', paper: 'legal' as const }
];

for (const { code, paper } of paymentCases) {
 test(`${code} PDF payment strip reaches the inner right frame${paper === 'long' ? '' : ` on ${paper}`}`,async({page},testInfo)=>{
  const print=await exportForm(page,code,paper);
  const pdf=await print.pdf({path:testInfo.outputPath(paper === 'long' ? `${code}.pdf` : `${code}-${paper}.pdf`),preferCSSPageSize:true,printBackground:true});
  const [pageOne] = await inspectPdf(pdf);
  const area = (box: { x0: number; y0: number; x1: number; y1: number }) => (box.x1 - box.x0) * (box.y1 - box.y0);
  const [frame] = pageOne.drawings
   .filter(box => !box.fill && box.stroke?.every(channel => channel === 0) && box.x1 - box.x0 > 400 && box.y1 - box.y0 > 250)
   .sort((a, b) => area(b) - area(a));
  let payment: (typeof pageOne.images)[number] | undefined;
  for (const image of pageOne.images) {
   const height = image.y1 - image.y0;
   if (image.x1 - image.x0 > 300 && height > 20 && height < 200 && (!payment || image.y0 > payment.y0)) payment = image;
  }
  if (!frame || !payment) throw new Error('Missing printed form frame or payment strip');
  expect(Math.abs(frame.x1 - payment.x1)).toBeLessThan(2);
  await print.close();
 });
}

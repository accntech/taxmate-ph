// @ts-nocheck
import { deepStrictEqual, equal, match, throws } from 'node:assert/strict';
import { test } from 'vitest';
import { calculateVat, cleanRow, csvTemplate, decodeText, encodeDat, exportDat, filename, freshWorkspace, importCsv, parseBackup, relatedVatAmount, validateDat } from './relief.js';

const taxpayer = {
  tin: '400123456', registered: 'EXAMPLE Ñ', rdo: '21A', start: '1',
  address1: 'TEST STREET', address2: 'DAVAO 8000',
};
const party = { tin: '600654321', registered: 'COUNTERPARTY' };
const month = '2024-02';

test('sales consolidates the counterparty and matches the legacy control/detail layout', () => {
  const rows = [
    { ...party, exempt: '0.01', zero: '3', taxable: '20', vat: '2.40' },
    { ...party, exempt: '0.02', taxable: '50', vat: '6' },
  ];
  const dat = exportDat(taxpayer, month, 'S', { rows });
  equal(dat,
    'H,S,"400123456","EXAMPLE Ñ","","","","","TEST STREET","DAVAO 8000",0.03,3.00,70.00,8.40,21A,02/29/2024,1\r\n' +
    'D,S,"600654321","COUNTERPARTY",,,,,,0.03,3.00,70.00,8.40,400123456,02/29/2024\r\n');
  const bytes = encodeDat(dat);
  equal(bytes.includes(0xd1), true);
  equal(decodeText(bytes), dat);
  deepStrictEqual(validateDat(dat, filename(taxpayer.tin, month, 'S')).errors, []);
  match(validateDat(dat.replace('70.00', '71.00')).errors[0].message, /sum of the detail/);
});

test('purchase header carries both monthly input VAT buckets', () => {
  const rows = [{ ...party, exempt: '12', zero: '10', services: '300', capital: '50', goods: '250', vat: '72' }];
  const dat = exportDat(taxpayer, month, 'P', { rows, noncreditable: '30' });
  match(dat.split('\r\n')[0], /,12\.00,10\.00,300\.00,50\.00,250\.00,72\.00,42\.00,30\.00,21A,02\/29\/2024,1$/);
  equal(validateDat(dat).noncreditable, '30.00');
  match(validateDat(dat.replace('42.00', '41.00')).errors[0].message, /creditable plus noncreditable/);
  throws(() => exportDat(taxpayer, month, 'P', { rows, noncreditable: '73' }), /positive input VAT total/);
});

test('counterparty branches round-trip through CSV and backups without changing DAT', () => {
  const owner = { ...taxpayer, id: 'test-owner' };
  const workspace = freshWorkspace();
  workspace.owners.push(owner);
  for (const [kind, amount] of [['S', 'taxable'], ['P', 'goods']]) {
    const rows = importCsv(`tin,registered,${amount},vat,branch\n${party.tin},${party.registered},100,12,017\n`, kind, owner.tin);
    equal(rows[0].branch, '00017');
    match(csvTemplate(kind), /,branch\r\n$/);
    const key = `${owner.id}:${month}:${kind}`;
    workspace.months[key] = { archived: false, noncreditable: '0.00', rows: [{ id: crypto.randomUUID(), ...rows[0] }] };
    equal(parseBackup(JSON.stringify(workspace)).months[key].rows[0].branch, '00017');

    const withoutBranch = { ...rows[0] };
    delete withoutBranch.branch;
    const splitBranches = [rows[0], { ...rows[0], branch: '00018' }];
    const dat = exportDat(owner, month, kind, { rows: splitBranches });
    equal(dat, exportDat(owner, month, kind, { rows: [withoutBranch, withoutBranch] }));
    const imported = validateDat(dat);
    deepStrictEqual(imported.errors, []);
    equal(imported.rows.length, 1);
    equal(Object.hasOwn(imported.rows[0], 'branch'), false);
  }
  equal(Object.hasOwn(cleanRow('S', { ...party, branch: '' }, owner.tin), 'branch'), false);
  throws(() => cleanRow('S', { ...party, branch: '99A' }, owner.tin), /branch code/i);
  throws(() => cleanRow('S', { registered: party.registered, branch: '001' }, owner.tin), /TIN/);
  throws(() => cleanRow('P', { ...party, tin: owner.tin, branch: '00017' }, owner.tin), /matches the taxpayer TIN/);
  throws(() => importCsv('registered,branch\nSERVICE,00017\n', 'V', owner.tin), /CSV template column names/);
  equal(csvTemplate('I').includes('branch'), false);
});

test('importations and services place the payment fields in their legacy order', () => {
  const imported = exportDat(taxpayer, month, 'I', { rows: [{
    entry: '1278', assessment: '2024-02-02', registered: 'FOREIGN SELLER', imported: '2024-02-01',
    country: 'JAPAN', dutiable: '100', charges: '40', exempt: '10', taxable: '130',
    vat: '15.60', receipt: '20', paid: '2024-02-04',
  }] });
  equal(imported.split('\r\n')[1],
    'D,I,"1278",02/02/2024,"FOREIGN SELLER",02/01/2024,"JAPAN",100.00,40.00,10.00,130.00,15.60,"20",02/04/2024,400123456,02/29/2024');
  deepStrictEqual(validateDat(imported).errors, []);
  const service = exportDat(taxpayer, month, 'V', { rows: [{
    registered: 'FOREIGN SERVICE', country: 'JAPAN', from: '2024-01-01', to: '2024-01-31',
    nature: 'CONSULTING', taxable: '150', vat: '18', paid: '2024-02-12', receipt: '21',
  }] });
  equal(service.split('\r\n')[1],
    'D,V,"FOREIGN SERVICE",,,,"JAPAN",01/01/2024,01/31/2024,"CONSULTING",150.00,18.00,02/12/2024,"21",400123456,02/29/2024');
  deepStrictEqual(validateDat(service).errors, []);
});

test('optional VAT calculation rounds centavos for both invoices and credits', () => {
  equal(calculateVat('S', { taxable: '10.05' }, '10'), '1.01');
  equal(calculateVat('S', { taxable: '-10.05' }, '10'), '-1.01');
  equal(calculateVat('P', { services: '50', capital: '5', goods: '45', exempt: '10' }, '12'), '12.00');
});

test('sales link only the counterpart of the edited amount', () => {
  deepStrictEqual(relatedVatAmount('S', 'taxable', { taxable: '10.05' }, '10'), { key: 'vat', value: '1.01' });
  deepStrictEqual(relatedVatAmount('S', 'vat', { vat: '0.01' }, '12'), { key: 'taxable', value: '0.08' });
  deepStrictEqual(relatedVatAmount('S', 'vat', { vat: '-0.01' }, '8'), { key: 'taxable', value: '-0.13' });
  deepStrictEqual(relatedVatAmount('S', 'vat', { vat: '0.01' }, '0'), undefined);
  deepStrictEqual(relatedVatAmount('S', 'vat', { vat: '1.' }, '12'), undefined);
  deepStrictEqual(relatedVatAmount('P', 'vat', { vat: '0.01' }, '12'), undefined);
});

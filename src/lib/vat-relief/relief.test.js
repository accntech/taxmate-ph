// @ts-nocheck
import { deepStrictEqual, equal, match, throws } from 'node:assert/strict';
import { test } from 'vitest';
import { findImportOwner, importLegacy } from './legacy.js';
import { calculateVat, encodeDat, decodeText, exportDat, filename, freshWorkspace, quarterFor, validateDat } from './relief.js';

const taxpayer = {
  tin: '400123456', registered: 'EXAMPLE Ñ', rdo: '21A', start: '1',
  address1: 'TEST STREET', address2: 'DAVAO 8000',
};
const party = { tin: '600654321', registered: 'COUNTERPARTY' };
const month = '2024-02';

test('branchless imports require the selected taxpayer when a TIN has multiple branches', () => {
  const owners = [{ id: 'first', tin: taxpayer.tin, branch: '00001' }, { id: 'second', tin: taxpayer.tin, branch: '00002' }];
  throws(() => findImportOwner(owners, taxpayer.tin, 'other'), /multiple branches/);
  equal(findImportOwner(owners, taxpayer.tin, 'second'), owners[1]);
  equal(findImportOwner(owners, '999999999', 'first'), undefined);
});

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

test('fiscal quarters span calendar years correctly', () => {
  deepStrictEqual(quarterFor('2026-01', '11'), { number: 1, months: ['2025-11', '2025-12', '2026-01'] });
});

test('optional VAT calculation rounds centavos for both invoices and credits', () => {
  equal(calculateVat('S', { taxable: '10.05' }, '10'), '1.01');
  equal(calculateVat('S', { taxable: '-10.05' }, '10'), '-1.01');
  equal(calculateVat('P', { services: '50', capital: '5', goods: '45', exempt: '10' }, '12'), '12.00');
});

function dbf(name, columns, values) {
  const fieldList = Object.entries(columns);
  const count = values.length;
  const headerLength = 33 + 32 * fieldList.length;
  const rowLength = 1 + fieldList.reduce((sum, [, [, width]]) => sum + width, 0);
  const bytes = Buffer.alloc(headerLength + rowLength * count);
  bytes[0] = 0x30;
  bytes.writeUInt32LE(count, 4);
  bytes.writeUInt16LE(headerLength, 8);
  bytes.writeUInt16LE(rowLength, 10);
  for (const [index, [field, [type, width]]] of fieldList.entries()) {
    const offset = 32 + index * 32;
    bytes.write(field, offset, 'ascii');
    bytes.write(type, offset + 11, 'ascii');
    bytes[offset + 16] = width;
  }
  bytes[headerLength - 1] = 13;
  for (const [index, record] of values.entries()) {
    let offset = headerLength + index * rowLength;
    bytes[offset++] = record.deleted ? 42 : 32;
    for (const [field, [type, width]] of fieldList) {
      const value = record[field] ?? '';
      bytes.write(type === 'N' ? value.padStart(width) : value.padEnd(width), offset, width, 'ascii');
      offset += width;
    }
  }
  return { name, bytes };
}

test('FoxPro import keeps dated records and rejects overwriting a listing', () => {
  const character = ['C', 30], amount = ['N', 14], date = ['D', 8];
  const owner = dbf('REG_TAXP.DBF', {
    TIN: ['C', 9], RDO_CODE: ['C', 3], REGISTERED: character, LAST_NAME: character, FIRST_NAME: character,
    MIDDLE_NAM: character, TRADE_NAME: character, SUBSTREET: character, STREET: character, BARANGAY: character,
    DISTRICT: character, CITY: character, ZIPCODE: character, START_MONT: ['N', 2],
  }, [{ TIN: '400123456', RDO_CODE: '127', REGISTERED: 'TEST COMP', STREET: 'TEST STREET', START_MONT: '1' }]);
  const sales = dbf('SALES.DBF', {
    TAX_MONTH: date, REGISTERED: character, LAST_NAME: character, FIRST_NAME: character, MIDDLE_NAM: character,
    TIN: ['C', 9], ADDRESS1: character, ADDRESS2: character, GESALES: amount, GZSALES: amount, GTSALES: amount, TOUTTAX: amount,
  }, [{ TAX_MONTH: '20240229', TIN: '600654321', REGISTERED: 'EXAMPLE', GTSALES: '150', TOUTTAX: '18' },
    { TAX_MONTH: '20240229', deleted: true }]);
  const result = importLegacy([owner, sales], freshWorkspace());
  equal(result.owner.registered, 'TEST COMP');
  equal(result.count, 1);
  const [[key, listing]] = Object.entries(result.workspace.months);
  match(key, /:2024-02:S$/);
  equal(listing.rows[0].taxable, '150.00');
  throws(() => importLegacy([owner, sales], result.workspace), /already contains/);
});

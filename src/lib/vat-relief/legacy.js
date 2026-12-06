// @ts-nocheck
// Ported source module, covered by RELIEF compatibility tests.
import { cleanOwner, cleanRow, emptyMonth, isMonth, monthKey } from './relief.js';

const decoder = new TextDecoder('windows-1252');
const names = { REGISTERED: 'registered', LAST_NAME: 'last', FIRST_NAME: 'first', MIDDLE_NAM: 'middle' };
const counterparties = { ...names, TIN: 'tin', ADDRESS1: 'address1', ADDRESS2: 'address2' };
const mappings = {
  'SALES.DBF': { kind: 'S', fields: { ...counterparties, GESALES: 'exempt', GZSALES: 'zero', GTSALES: 'taxable', TOUTTAX: 'vat' } },
  'PURCHASE.DBF': { kind: 'P', fields: { ...counterparties, GEPURCHASE: 'exempt', GZPURCHASE: 'zero',
    GTSERVPURC: 'services', GTCAPPURCH: 'capital', GTOTHPURCH: 'goods', TINPUTTAX: 'vat' } },
  'IMPORTS.DBF': { kind: 'I', fields: { REGISTERED: 'registered', ENTRY_NO: 'entry', ASSESS_DAT: 'assessment',
    IMPORTATIO: 'imported', COUNTRY_OR: 'country', DUTIABLE_V: 'dutiable', CHARGES: 'charges', GEIMPORT: 'exempt',
    GTIMPORT: 'taxable', VAT: 'vat', OR_NUMBER: 'receipt', VAT_PYMNT_: 'paid' } },
  'SERVICES.DBF': { kind: 'V', fields: { ...names, COUNTRY_RE: 'country', COVERED_PE: 'from', COVERED_P2: 'to',
    SERV_NATUR: 'nature', TAX_BASE: 'taxable', VAT_AMOUNT: 'vat', DATE_VAT_R: 'paid', OR_NUMBER: 'receipt' } },
};

function readDbf(bytes, attributes) {
  if (bytes.length < 33) throw new Error('The table header is incomplete.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(4, true);
  const headerLength = view.getUint16(8, true);
  const rowLength = view.getUint16(10, true);
  if (headerLength < 33 || headerLength > bytes.length || rowLength < 2 ||
      count * rowLength > bytes.length - headerLength) throw new Error('The table record layout is invalid.');
  let start = 1;
  const fields = new Map();
  let offset = 32;
  while (offset < headerLength && bytes[offset] !== 13) {
    if (offset + 32 > headerLength) throw new Error('The table field list is incomplete.');
    const name = decoder.decode(bytes.subarray(offset, offset + 11)).split('\0')[0];
    const format = String.fromCharCode(bytes[offset + 11]);
    const length = bytes[offset + 16];
    if (!length || start + length > rowLength) throw new Error('The table has an invalid field width.');
    fields.set(name, { format, length, start });
    start += length;
    offset += 32;
  }
  if (bytes[offset] !== 13) throw new Error('The table field list has no terminator.');
  for (const [name, expected] of Object.entries(attributes)) {
    if (fields.get(name)?.format !== expected) throw new Error('Missing or incompatible field ' + name + '.');
  }
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const base = headerLength + rowLength * index;
    if (bytes[base] === 42) continue;
    if (bytes[base] !== 32) throw new Error('Record ' + (index + 1) + ' has an invalid deletion marker.');
    const values = {};
    for (const name of Object.keys(attributes)) {
      const { format, start, length } = fields.get(name);
      const raw = decoder.decode(bytes.subarray(base + start, base + start + length)).trim();
      values[name] = format === 'D' && raw && raw !== '00000000'
        ? raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6)
        : format === 'D' ? '' : raw;
    }
    rows.push({ index: index + 1, values });
  }
  return rows;
}

const ownerColumns = {
  TIN: 'C', RDO_CODE: 'C', REGISTERED: 'C', LAST_NAME: 'C', FIRST_NAME: 'C', MIDDLE_NAM: 'C',
  TRADE_NAME: 'C', SUBSTREET: 'C', STREET: 'C', BARANGAY: 'C', DISTRICT: 'C',
  CITY: 'C', ZIPCODE: 'C', START_MONT: 'N',
};
const dates = ['assessment', 'imported', 'paid', 'from', 'to'];
const amounts = ['exempt', 'zero', 'taxable', 'vat', 'services', 'capital', 'goods', 'dutiable', 'charges'];

export function findImportOwner(owners, tin, selectedId) {
  const matches = owners.filter(owner => owner.tin === tin);
  const selected = matches.find(owner => owner.id === selectedId);
  if (selected) return selected;
  if (matches.length > 1) throw new Error('This TIN has multiple branches. Select the intended taxpayer in the workspace before importing.');
  return matches[0];
}

export function importLegacy(files, workspace, selectedId) {
  const profile = files.find(({ name }) => name.toUpperCase() === 'REG_TAXP.DBF');
  if (!profile) throw new Error('Select REG_TAXP.DBF and at least one listing table from the same legacy DATA folder.');
  const listings = files.filter(({ name }) => Object.hasOwn(mappings, name.toUpperCase()));
  if (!listings.length || files.length !== new Set(files.map(({ name }) => name.toUpperCase())).size) {
    throw new Error('Select one copy of each legacy table you want to import.');
  }
  const profiles = readDbf(profile.bytes, ownerColumns);
  if (profiles.length !== 1) throw new Error('REG_TAXP.DBF must contain exactly one active taxpayer.');
  const record = profiles[0].values;
  const legacyOwner = cleanOwner({
    ...Object.fromEntries(Object.entries(names).map(([source, destination]) => [destination, record[source]])),
    tin: record.TIN, rdo: record.RDO_CODE, trade: record.TRADE_NAME, start: record.START_MONT,
    address1: [record.SUBSTREET, record.STREET, record.BARANGAY].filter(Boolean).join(' '),
    address2: [record.DISTRICT, record.CITY, record.ZIPCODE].filter(Boolean).join(' '),
  });
  const existing = findImportOwner(workspace.owners, legacyOwner.tin, selectedId);
  const owner = existing ?? { id: crypto.randomUUID(), ...legacyOwner };
  const months = {};
  let count = 0;
  for (const { name, bytes } of listings) {
    const { kind, fields } = mappings[name.toUpperCase()];
    const attributes = { TAX_MONTH: 'D' };
    for (const [source, key] of Object.entries(fields)) {
      attributes[source] = dates.includes(key) ? 'D' : amounts.includes(key) ? 'N' : 'C';
    }
    for (const { index, values } of readDbf(bytes, attributes)) {
      try {
        const month = values.TAX_MONTH.slice(0, 7);
        if (!isMonth(month)) throw new Error('The taxable month is invalid.');
        const key = monthKey(owner, month, kind);
        if (workspace.months[key]?.rows.length || workspace.months[key]?.archived) {
          throw new Error('The workspace already contains this taxpayer’s ' + kind + ' listing for ' + month + '.');
        }
        months[key] ??= emptyMonth();
        const row = Object.fromEntries(Object.entries(fields).map(([source, destination]) => [destination, values[source]]));
        months[key].rows.push({ id: crypto.randomUUID(), ...cleanRow(kind, row, owner.tin) });
        count += 1;
      } catch (error) {
        throw new Error(name + ' record ' + index + '. ' + error.message);
      }
    }
  }
  return { owner, count, workspace: {
    ...workspace, owners: existing ? workspace.owners : [...workspace.owners, owner],
    months: { ...workspace.months, ...months },
  } };
}

import type { ReliefOwner, ReliefRow, ReliefWorkspace } from '#lib/profiles/linked-taxpayers.ts';
import { isFourCharacterRdoCode } from '#lib/profiles/rdo-codes.ts';

import type { ListingField, ListingKind } from './listing-view';

type OwnerFields = Omit<ReliefOwner, 'id' | 'branch'>;
type ReliefMonth = ReliefWorkspace['months'][string];
type FieldValues = Record<string, unknown>;
type FieldType = 'text' | 'amount' | 'date' | 'tin' | 'month';

const field = <Key extends string>(key: Key, label: string, type: FieldType = 'text', max = 50) => ({ key, label, type, max });
const amount = (key: string, label: string) => field(key, label, 'amount', 16);
const date = (key: string, label: string) => field(key, label, 'date');

const nameFields = [
  field('registered', 'Registered name'), field('last', 'Last name', 'text', 30),
  field('first', 'First name', 'text', 30), field('middle', 'Middle name', 'text', 30),
];
const addressFields = [field('address1', 'Address line 1', 'text', 92), field('address2', 'Address line 2', 'text', 74)];
const counterparty = [field('tin', 'TIN (9 digits)', 'tin', 9), ...nameFields,
  field('address1', 'Address line 1', 'text', 30), field('address2', 'Address line 2', 'text', 30)];
const exempt = amount('exempt', 'VAT exempt');
const zero = amount('zero', 'Zero rated');

export const ownerFields = [
  field('tin', 'Taxpayer TIN (9 digits)', 'tin', 9), field('rdo', 'RDO code', 'text', 4),
  ...nameFields, field('trade', 'Trade name'), ...addressFields, field('start', 'Fiscal year starts', 'month'),
];

export const lists = {
  S: {
    title: 'Sales', singular: 'sale', summary: 'Summary List of Sales', icon: 'sales',
    columns: [...counterparty, exempt, zero, amount('taxable', 'VATable sales'), amount('vat', 'Output VAT')],
    base: ['taxable'],
  },
  P: {
    title: 'Purchases', singular: 'purchase', summary: 'Summary List of Purchases', icon: 'purchases',
    columns: [...counterparty, exempt, zero, amount('services', 'Taxable services'), amount('capital', 'Taxable capital goods'),
      amount('goods', 'Other taxable goods'), amount('vat', 'Input VAT')],
    base: ['services', 'capital', 'goods'],
  },
  I: {
    title: 'Importations', singular: 'importation', summary: 'Summary List of Importations', icon: 'imports',
    columns: [field('entry', 'Import entry number', 'text', 10), date('assessment', 'Assessment / release date'),
      field('registered', 'Foreign seller'), date('imported', 'Date of importation'), field('country', 'Country of origin', 'text', 30),
      amount('dutiable', 'Dutiable value'), amount('charges', 'Customs charges'), exempt, amount('taxable', 'Taxable importation'),
      amount('vat', 'VAT paid'), field('receipt', 'Official receipt number', 'text', 15), date('paid', 'VAT payment date')],
    base: ['taxable'],
  },
  V: {
    title: 'Nonresident services', singular: 'service', summary: 'Nonresident Services Listing', icon: 'services',
    columns: [...nameFields, field('country', 'Country of residence', 'text', 30),
      date('from', 'Period covered from'), date('to', 'Period covered to'), field('nature', 'Nature of service', 'text', 30),
      amount('taxable', 'Tax base'), amount('vat', 'VAT remitted'), date('paid', 'VAT remittance date'),
      field('receipt', 'Official receipt number', 'text', 10)],
    base: ['taxable'],
  },
};

export const freshWorkspace = (): ReliefWorkspace => ({ version: 1, owners: [], months: {} });
export const emptyMonth = (): ReliefMonth => ({ rows: [], archived: false, noncreditable: '0.00' });
export const monthKey = (owner: Pick<ReliefOwner, 'id'>, month: string, kind: ListingKind) => [owner.id, month, kind].join(':');
export const monthNames = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-PH', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, index)));
export const localMonth = () => new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', timeZone: 'Asia/Manila',
}).format(new Date());
export const displayMonth = (month: string) => monthNames[Number(month.slice(5)) - 1] + ' ' + month.slice(0, 4);
export const displayName = (item: Record<string, string | undefined>) => item.registered || [item.last, item.first, item.middle].filter(Boolean).join(' ');

export const isMonth = (value: string | undefined) => typeof value === 'string' && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
export const isListingKind = (value: unknown): value is ListingKind =>
  typeof value === 'string' && Object.hasOwn(lists, value);

const isDate = (value: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
};
const shortDate = (value: string) => value ? value.slice(5, 7) + '/' + value.slice(8) + '/' + value.slice(0, 4) : '';
const isoDate = (value: string) => /^\d\d\/\d\d\/\d{4}$/.test(value)
  ? value.slice(6) + '-' + value.slice(0, 2) + '-' + value.slice(3, 5) : value;
const endOfMonth = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return value + '-' + new Date(Date.UTC(year, month, 0)).getUTCDate();
};
export function cents(value: unknown) {
  const text = String(value ?? '').trim();
  if (text === '') return 0n;
  if (!/^-?\d{1,11}(\.\d{1,2})?$/.test(text)) throw new Error('Use up to 11 digits and 2 decimal places.');
  const [whole, fraction = ''] = text.replace(/^-/, '').split('.');
  const valueInCents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return text.startsWith('-') ? -valueInCents : valueInCents;
}

export function decimal(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return (value < 0n ? '-' : '') + String(absolute / 100n) + '.' + String(absolute % 100n).padStart(2, '0');
}
export function peso(value: bigint) {
  const [whole, fraction] = decimal(value).split('.');
  return '₱' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction;
}

export function validateVatRate(rate: string) {
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(rate.trim())) throw new Error('Enter a VAT rate with up to two decimal places.');
  const rateHundredths = cents(rate);
  if (rateHundredths > 10000n) throw new Error('The VAT rate cannot exceed 100%.');
  return rateHundredths;
}

function taxableBase(kind: ListingKind, values: FieldValues) {
  return lists[kind].base.reduce((sum, key) => sum + cents(values[key]), 0n);
}

export function calculateVat(kind: ListingKind, values: FieldValues, rate: string) {
  const rateHundredths = validateVatRate(rate);
  const base = taxableBase(kind, values);
  return decimal(roundRatio(base * rateHundredths, 10000n));
}

function roundRatio(numerator: bigint, denominator: bigint) {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (magnitude + denominator / 2n) / denominator;
  return numerator < 0n ? -rounded : rounded;
}

export function relatedVatAmount(kind: ListingKind, editedField: string, values: FieldValues, rate: string) {
  // Only return the counterpart of the field the user actually edited.
  if (kind === 'S' && editedField === 'vat') {
    try {
      const rateHundredths = validateVatRate(rate);
      if (rateHundredths === 0n) return;
      return { key: 'taxable', value: decimal(roundRatio(cents(values.vat) * 10000n, rateHundredths)) };
    } catch {
      return;
    }
  }
  if (!lists[kind].base.includes(editedField)) return;
  try {
    return { key: 'vat', value: calculateVat(kind, values, rate) };
  } catch {
    // The form still holds the unfinished amount for validation on submit.
    return { key: 'vat', value: '' };
  }
}

export function totals(kind: ListingKind, rows: readonly ReliefRow[]) {
  const result = { base: 0n, net: 0n, vat: 0n, exempt: 0n, zero: 0n };
  for (const row of rows) {
    const base = taxableBase(kind, row);
    const exempt = cents(row.exempt);
    const zero = cents(row.zero);
    result.base += base;
    result.net += base + exempt + zero;
    result.vat += cents(row.vat);
    result.exempt += exempt;
    result.zero += zero;
  }
  return result;
}

type Field<Key extends string> = ListingField & { key: Key };

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function cleanFields<Key extends string>(fields: readonly Field<Key>[], values: FieldValues): Record<Key, string> {
  const clean: Partial<Record<Key, string>> = {};
  for (const { key, label, type, max } of fields) {
    let value = String(values[key] ?? '').trim();
    if (type === 'amount') {
      try {
        value = decimal(cents(value));
      } catch (error) {
        throw new Error(label + '. ' + errorMessage(error));
      }
    } else if (type === 'date') {
      value = isoDate(value);
      if (value && !isDate(value)) throw new Error(label + ' must be a valid date.');
    } else if (value.length > max || /[\x00-\x1f\x7f]/.test(value)) {
      throw new Error(label + ' must be a single line with at most ' + max + ' characters.');
    }
    clean[key] = value;
  }
  return clean as Record<Key, string>;
}

export function cleanOwner(values: FieldValues): OwnerFields {
  const owner = cleanFields(ownerFields, values);
  if (!/^\d{9}$/.test(owner.tin) || owner.tin === '000000000') throw new Error('Enter a 9-digit taxpayer TIN.');
  owner.rdo = owner.rdo.toUpperCase();
  if (!/^\d{2}[\dA-Z]$/.test(owner.rdo) && !isFourCharacterRdoCode(owner.rdo)) throw new Error('Enter a valid RDO code, including any leading zero.');
  if (!displayName(owner)) throw new Error('Enter a registered name or the taxpayer’s name.');
  if (!owner.address1) throw new Error('Enter the registered address.');
  if (!/^(?:[1-9]|1[0-2])$/.test(owner.start)) throw new Error('Select the first month of the fiscal year.');
  return owner;
}

export function cleanDatOwner(values: FieldValues) {
  const owner = cleanOwner(values);
  if (isFourCharacterRdoCode(owner.rdo)) throw new Error(`RDO ${owner.rdo} cannot fit the three-character RDO field in the VAT Relief DAT format.`);
  return owner;
}

export function cleanRow(kind: ListingKind, values: FieldValues, ownerTin: string): ReliefRow {
  const row = cleanFields<string>(lists[kind].columns, values);
  if (!displayName(row)) throw new Error('Enter the registered name or the individual’s name.');
  if (kind === 'S' || kind === 'P') {
    const party = kind === 'P' ? 'supplier' : 'counterparty';
    if ((row.tin || kind === 'P') && !/^\d{9}$/.test(row.tin)) throw new Error(`Enter a 9-digit ${party} TIN.`);
    if (row.tin && row.tin === ownerTin) throw new Error(`The ${party} TIN matches the taxpayer TIN.`);
    const branch = String(values.branch ?? '').trim();
    if (branch) {
      if (!row.tin) throw new Error(`Enter the ${party} TIN before adding a branch code.`);
      if (!/^\d{3,5}$/.test(branch)) throw new Error(`Enter a 3- to 5-digit ${party} branch code.`);
      row.branch = branch.padStart(5, '0');
    }
  }
  if (kind === 'I' && (!row.entry || !row.assessment || !row.imported || !row.country)) {
    throw new Error('Enter the import number, assessment date, import date and country.');
  }
  if (kind === 'V' && (!row.country || !row.from || !row.to || row.from > row.to || !row.nature)) {
    throw new Error('Enter the country, service, and an ordered period covered.');
  }
  if ((kind === 'I' || kind === 'V') && cents(row.vat) !== 0n && (!row.receipt || !row.paid)) {
    throw new Error('Enter the receipt number and payment date for the VAT paid.');
  }
  return row;
}

const amountFields = (kind: ListingKind) => lists[kind].columns.filter((column) => column.type === 'amount');
const supportedText = /^[\x20-\x7e¢£¥§©®°±µ·À-ÿ€‘’“”–—™]*$/;
const quoteDat = (value: string, force = false) => {
  const text = value.trim();
  if (text.includes('"') || !supportedText.test(text)) {
    throw new Error('DAT text must use Windows-1252 characters without double quotes. Review ' + text.slice(0, 35) + '.');
  }
  return text || force ? '"' + text + '"' : '';
};

export const filename = (tin: string, month: string, kind: ListingKind) => tin + kind + month.slice(5) + month.slice(0, 4) + '.DAT';

function listRows(kind: ListingKind, rows: ReliefRow[]) {
  if (kind !== 'S' && kind !== 'P') return [...rows].sort((a, b) =>
    (a.assessment || a.from).localeCompare(b.assessment || b.from) ||
    (a.entry || displayName(a)).localeCompare(b.entry || displayName(b), 'en-PH', { numeric: true }));

  const groups = new Map<string, ReliefRow>();
  for (const row of rows) {
    const key = [row.tin, row.registered, row.last, row.first, row.middle].join('|').toUpperCase();
    const saved = groups.get(key);
    if (!saved) {
      groups.set(key, { ...row });
    } else {
      for (const { key } of amountFields(kind)) saved[key] = decimal(cents(saved[key]) + cents(row[key]));
    }
  }
  return [...groups.values()].sort((a, b) => displayName(a).localeCompare(displayName(b), 'en-PH') ||
    a.tin.localeCompare(b.tin));
}

export function exportDat(
  owner: FieldValues, month: string, kind: ListingKind, data: { rows: readonly ReliefRow[]; noncreditable?: string },
) {
  if (!isMonth(month)) throw new Error('Select a valid taxable month.');
  const profile = cleanDatOwner(owner);
  const detail = listRows(kind, data.rows.map((row) => cleanRow(kind, row, profile.tin)));
  if (!detail.length) throw new Error('Add at least one entry for this month.');
  const breakdown = amountFields(kind).map(({ key }) => detail.reduce((sum, row) => sum + cents(row[key]), 0n));
  const header = ['H', kind, ...(['tin', 'registered', 'last', 'first', 'middle', 'trade', 'address1', 'address2'] as const)
    .map((key) => quoteDat(profile[key], true)), ...breakdown.map(decimal)];
  if (kind === 'P') {
    const input = breakdown[breakdown.length - 1];
    const noncreditable = cents(data.noncreditable);
    if (noncreditable < 0n || noncreditable > (input > 0n ? input : 0n)) {
      throw new Error('Noncreditable input VAT must be between zero and the positive input VAT total.');
    }
    header.push(decimal(input - noncreditable), decimal(noncreditable));
  }
  const period = shortDate(endOfMonth(month));
  header.push(profile.rdo, period, profile.start);
  return [header.join(','), ...detail.map((row) => ['D', kind,
    ...lists[kind].columns.map(({ key, type }) => {
      if (type === 'amount') return decimal(cents(row[key]));
      if (type === 'date') return shortDate(row[key]);
      return quoteDat(row[key]);
    }), profile.tin, period].join(','))].join('\r\n') + '\r\n';
}

export function parseDelimited(source: string, separator = ',') {
  const records: string[][] = [];
  let record: string[] = [];
  let value = '', quoted = false, closed = false;
  const push = () => {
    record.push(value.trim());
    value = '';
    closed = false;
  };
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character !== '"') value += character;
      else if (source[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (character === separator) {
      push();
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      push();
      records.push(record);
      record = [];
    } else if (character === '"' && !closed && !value.trim()) {
      quoted = true;
      value = '';
    } else if (!closed && character !== '"') {
      value += character;
    } else if (character !== ' ' && character !== '\t') {
      throw new Error('Unexpected quotation mark or trailing text in record ' + (records.length + 1) + '.');
    }
  }
  if (quoted) throw new Error('An opening quote has no closing quote.');
  if (value || record.length || closed) {
    push();
    records.push(record);
  }
  return records;
}

type DatValidation = {
  errors: { line: number; message: string }[];
  warnings: string[];
  rows: ReliefRow[];
  owner: OwnerFields | null;
  month: string;
  kind: ListingKind | '';
  noncreditable: string;
};

export function validateDat(source: string, name = ''): DatValidation {
  const result: DatValidation = { errors: [], warnings: [], rows: [], owner: null, month: '', kind: '', noncreditable: '0.00' };
  const report = (line: number, message: string) => result.errors.push({ line, message });
  let records;
  try {
    records = parseDelimited(source.replace(/^\uFEFF/, ''));
  } catch (error) {
    report(0, errorMessage(error));
    return result;
  }
  const [header, ...details] = records;
  const kind = header?.[1];
  if (header?.[0] !== 'H' || !isListingKind(kind)) {
    report(1, 'The first record must be a supported RELIEF header (H,S / H,P / H,I / H,V).');
    return result;
  }
  const monetary = amountFields(kind);
  const expected = 13 + monetary.length + (kind === 'P' ? 2 : 0);
  if (header.length !== expected) {
    report(1, 'Expected ' + expected + ' header fields. Found ' + header.length + '.');
    return result;
  }
  result.kind = kind;
  const headerDate = isoDate(header[header.length - 2]);
  if (!isDate(headerDate) || !isMonth(headerDate.slice(0, 7)) || headerDate !== endOfMonth(headerDate.slice(0, 7))) {
    report(1, 'The taxable month must use its final date (MM/DD/YYYY).');
  } else {
    result.month = headerDate.slice(0, 7);
  }
  try {
    const [tin, registered, last, first, middle, trade, address1, address2] = header.slice(2, 10);
    result.owner = cleanDatOwner({ tin, registered, last, first, middle, trade, address1, address2, rdo: header.at(-3), start: header.at(-1) });
  } catch (error) {
    report(1, errorMessage(error));
  }
  if (result.owner && result.month && name && name.toUpperCase() !== filename(result.owner.tin, result.month, kind)) {
    result.warnings.push('Expected filename: ' + filename(result.owner.tin, result.month, kind));
  }
  const { columns } = lists[kind];
  if (!details.length) report(0, 'No detail records were found.');
  for (const [index, record] of details.entries()) {
    const line = index + 2;
    if (record[0] !== 'D' || record[1] !== kind || record.length !== columns.length + 4) {
      report(line, 'Expected a ' + kind + ' detail record with ' + (columns.length + 4) + ' fields.');
      continue;
    }
    if (record.at(-2) !== header[2]) report(line, 'The owner TIN differs from the header.');
    if (record.at(-1) !== header.at(-2)) report(line, 'The taxable date differs from the header.');
    try {
      const values = Object.fromEntries(columns.map(({ key }, offset) => [key, record[offset + 2]]));
      result.rows.push(cleanRow(kind, values, header[2]));
    } catch (error) {
      report(line, errorMessage(error));
    }
  }
  try {
    for (const [index, { key, label }] of monetary.entries()) {
      const controlTotal = cents(header[10 + index]);
      if (result.rows.length === details.length && controlTotal !== result.rows.reduce((sum, row) => sum + cents(row[key]), 0n)) {
        report(1, label + ' differs from the sum of the detail records.');
      }
    }
    if (kind === 'P') {
      const noncreditable = cents(header.at(-4));
      if (cents(header.at(-6)) !== cents(header.at(-5)) + noncreditable) {
        report(1, 'Input VAT must equal creditable plus noncreditable input VAT.');
      }
      result.noncreditable = decimal(noncreditable);
    }
  } catch {
    report(1, 'Header totals must be numeric amounts with up to two decimal places.');
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseBackup(text: string): ReliefWorkspace {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.owners) || !isRecord(value.months)) {
    throw new Error('Choose a RELIEF Desktop workspace backup.');
  }
  const owners = value.owners.map((owner: unknown): ReliefOwner => {
    if (!isRecord(owner) || typeof owner.id !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(owner.id)) {
      throw new Error('A taxpayer ID is missing or invalid.');
    }
    const branch = String(owner.branch ?? '');
    return { id: owner.id, ...cleanOwner(owner), ...(/^\d{3,5}$/.test(branch) ? { branch } : {}) };
  });
  // Shared taxpayer IDs distinguish branches with the same nine-digit TIN.
  const ownersById = new Map(owners.map(owner => [owner.id, owner]));
  if (ownersById.size !== owners.length ||
      new Set(owners.map(owner => owner.tin + ':' + (owner.branch ?? ''))).size !== owners.length) throw new Error('The backup contains duplicate taxpayers.');
  const months: ReliefWorkspace['months'] = {};
  for (const [key, data] of Object.entries(value.months)) {
    const [id, month, kind, extra] = key.split(':');
    const owner = ownersById.get(id);
    if (!owner || !isMonth(month) || !isListingKind(kind) || extra !== undefined ||
        !isRecord(data) || !Array.isArray(data.rows) || typeof data.archived !== 'boolean') {
      throw new Error('A month in this workspace is invalid.');
    }
    months[key] = { archived: data.archived, noncreditable: decimal(cents(data.noncreditable)),
      rows: data.rows.map((row: unknown) => {
        if (!isRecord(row) || typeof row.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(row.id)) {
          throw new Error('An entry ID is missing or invalid.');
        }
        return { id: row.id, ...cleanRow(kind, row, owner.tin) };
      }) };
    const ids = months[key].rows.map(({ id }) => id);
    if (new Set(ids).size !== ids.length) throw new Error('A month in the backup contains duplicate entry IDs.');
  }
  return { version: 1, owners, months };
}

const codePage = new TextDecoder('windows-1252');
const wideBytes = new Map(Array.from({ length: 32 }, (_, index) => {
  const byte = 128 + index;
  return [codePage.decode(Uint8Array.of(byte)), byte];
}));

export function encodeDat(text: string) {
  return Uint8Array.from(text, (character) => wideBytes.get(character) ?? character.charCodeAt(0));
}

export function decodeText(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return codePage.decode(bytes);
  }
}

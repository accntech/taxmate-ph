import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '$lib/effect/run-promise-with-cause';
import type { ReliefOwner, ReliefRow, ReliefWorkspace } from '$lib/profiles/linked-taxpayers';
import { fiscalQuarterMonths, monthEndDate } from './fiscal-period';
import { buildLibroWorkbook } from './libro-workbook';
import { cents, cleanDatOwner, decimal, displayMonth, filename, lists, monthKey } from './relief';

const libroKinds = ['S', 'P'] as const;
type LibroKind = (typeof libroKinds)[number];

function cleanText(value: string) {
	const text = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
		.replace(/[,$`&"']/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
	if (/[^\x20-\x7e]/.test(text)) throw new Error(`Review unsupported characters in “${value}”.`);
	return text;
}

const quote = (value: string) => `"${value}"`;

function identityFields(row: ReliefRow) {
	const [registered, last, first, middle, street, city] =
		[row.registered, row.last, row.first, row.middle, row.address1, row.address2].map(cleanText);
	if (!registered && (!last || !first)) throw new Error('Enter a registered name or both first and last names.');
	return [row.tin, registered, registered ? '' : last, registered ? '' : first, registered ? '' : middle, street, city];
}

const amountKeys = {
	S: ['exempt', 'zero', 'taxable', 'vat'],
	P: ['exempt', 'zero', 'services', 'capital', 'goods', 'vat']
};

function monthlyDat(owner: ReliefRow, month: string, kind: LibroKind, data: ReliefWorkspace['months'][string]) {
	const keys = amountKeys[kind];
	const totals = keys.map(() => 0n);
	const groups = new Map<string, { fields: string; amounts: bigint[] }>();
	for (const row of data.rows) {
		const identity = identityFields(row);
		const [tin, registered, last, first, middle, street, city] = identity;
		const fields = identity.map(quote).join(',');
		const key = tin || JSON.stringify([registered ? 'non_individual' : 'individual', registered, first, middle, last, street, city]);
		const group = groups.get(key) ?? { fields, amounts: keys.map(() => 0n) };
		if (group.fields !== fields) throw new Error(`Review conflicting counterparty details for TIN ${row.tin}.`);
		keys.forEach((field, index) => {
			const amount = cents(row[field]);
			group.amounts[index] += amount;
			totals[index] += amount;
		});
		groups.set(key, group);
	}
	if (kind === 'P') {
		const vat = totals[totals.length - 1];
		const noncreditable = cents(data.noncreditable);
		if (noncreditable < 0n || noncreditable > (vat > 0n ? vat : 0n)) {
			throw new Error('Noncreditable input VAT must be between zero and the positive input VAT total.');
		}
		totals.push(vat - noncreditable, noncreditable);
	}
	const date = monthEndDate(month);
	const fiscalYearEnd = (Number(owner.start) + 10) % 12 + 1;
	const identity = identityFields(owner).map(quote);
	identity.splice(5, 0, quote(cleanText(owner.trade)));
	const header = ['H', kind, ...identity, ...totals.map(decimal), owner.rdo, date, fiscalYearEnd].join(',');
	const details = [...groups].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, { fields, amounts }]) => {
		const values = amounts.map(amount => decimal(amount).replace(/\.?0+$/, ''));
		return ['D', kind, fields, ...values, owner.tin, date].join(',');
	});
	return [header, ...details, ''].join('\n');
}

function quarterFiles(workspace: ReliefWorkspace, owner: ReliefOwner, year: string, quarter: string) {
	const profile = cleanDatOwner(owner);
	const months = fiscalQuarterMonths(year, quarter, Number(profile.start));
	const files = [];
	for (const month of months) {
		for (const kind of libroKinds) {
			const data = workspace.months[monthKey(owner, month, kind)];
			if (!data?.rows.length) continue;
			try {
				files.push({ name: filename(profile.tin, month, kind), content: monthlyDat(profile, month, kind, data) });
			} catch (error) {
				throw new Error(`${lists[kind].title} · ${displayMonth(month)}. ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	}
	if (!files.length) throw new Error('No sales or purchases entries for this quarter.');
	return { files, firstMonth: months[0], lastMonth: months[2] };
}

export function buildLibroVatZip(workspace: ReliefWorkspace, owner: ReliefOwner, year: string, quarter: string) {
	return runPromiseWithCause(Effect.gen(function* () {
		const { files, firstMonth, lastMonth } = yield* Effect.try(() => quarterFiles(workspace, owner, year, quarter));
		const [{ CFB }, workbook] = yield* Effect.tryPromise(() => Promise.all([
			import('xlsx'), buildLibroWorkbook(files, firstMonth, lastMonth)
		]));
		return yield* Effect.try(() => {
			const archive = CFB.utils.cfb_new();
			const encoder = new TextEncoder();
			for (const { name, content } of files) {
				CFB.utils.cfb_add(archive, `vat-relief-output/DAT Files/${name}`, encoder.encode(content));
			}
			CFB.utils.cfb_add(archive, `vat-relief-output/${workbook.name}`, workbook.bytes);
			return {
				name: `vat-relief-${firstMonth}-${lastMonth}.zip`,
				bytes: new Uint8Array(CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }))
			};
		});
	}));
}

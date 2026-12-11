import { expect, it } from 'vitest';
import { filingPeriodBounds, filingQueryBounds, resolveRelatedReturns } from '#lib/forms/carry-forward/resolve.ts';
import type { FilingContext, FilingEvent, ResolverRule } from '#lib/forms/carry-forward/types.ts';

const target: FilingContext = { formCode: '1701Qv2018', returnPeriod: '2026Q3', tin: '001234567', branch: '00002', values: { regime: '8%' } };
const rule: ResolverRule = {
	amendment: { field: 'amended', yes: 'Y', no: 'N', sourceCodes: [target.formCode] },
	sourceCodes: [target.formCode],
	getAmountSources: () => [{ formCode: target.formCode, returnPeriod: '2026Q2', predecessorPeriods: ['2026Q1'] }],
	getAmounts: (values, filed) => values.regime === filed.regime && filed.income?.trim() ? [{ field: 'previous', amount: filed.income, sourceField: 'income' }] : []
};
function event(id: string, overrides: Partial<FilingEvent> = {}): FilingEvent {
	return { id, formCode: target.formCode, returnPeriod: '2026Q2', tin: target.tin, branch: target.branch, source: 'upload', submittedAt: 10, amended: false,
		snapshot: { version: 1, identity: {}, fields: { income: '80000', regime: '8%' } }, ...overrides };
}

it('resolves metadata for amendments independently from filed values and payment evidence', () => {
	const match = event('filed', { returnPeriod: target.returnPeriod, snapshot: undefined });
	expect(resolveRelatedReturns(target, [match], rule)).toMatchObject({ amendment: { status: 'confirmed', sourceIds: ['filed'] }, proposals: [] });
	expect(resolveRelatedReturns(target, null, rule).amendment.status).toBe('unavailable');
	expect(resolveRelatedReturns(target, [match], rule, { excludeEventIds: ['filed'] }).amendment.status).toBe('none');
});

it('selects only the latest filed amendment, including a zero amount', () => {
	const original = event('original');
	const latest = event('latest', { amended: true, submittedAt: 20, snapshot: { version: 1, identity: {}, fields: { regime: '8%', income: '0' } } });
	expect(resolveRelatedReturns(target, [latest, original], rule).proposals).toMatchObject([{ amount: 0, field: 'previous', sourceIds: ['latest'] }]);
	for (const snapshot of [undefined, { version: 1 as const, identity: {}, fields: { regime: '8%' } }]) {
		const result = resolveRelatedReturns(target, [original, { ...latest, snapshot }], rule);
		expect(result.proposals).toEqual([]);
		expect(result.review[0].sourceIds).toContain('latest');
	}
});

it('ignores unrelated branches, taxpayers, revisions, periods, draft and simulated sources', () => {
	const events = [event('branch', { branch: '00001' }), event('tin', { tin: '111111111' }), event('revision', { formCode: '1701Q' }), event('year', { returnPeriod: '2025Q2' }),
		event('draft', { source: 'draft' as FilingEvent['source'] }), event('sim', { source: 'simulation' as FilingEvent['source'] })];
	expect(resolveRelatedReturns(target, events, rule)).toMatchObject({ amendment: { status: 'none' }, proposals: [] });
});

it('withholds a cumulative amount when a predecessor was amended after the source filing', () => {
	const result = resolveRelatedReturns(target, [event('q2'), event('corrected-q1', { returnPeriod: '2026Q1', submittedAt: 11, amended: true })], rule);
	expect(result.proposals).toEqual([]);
	expect(result.review[0].sourceIds.sort()).toEqual(['corrected-q1', 'q2']);
});

it('uses explicit supersession and withholds competing amendments with unknown order', () => {
	const a = event('a', { amended: true, source: 'external' });
	const b = event('b', { amended: true, source: 'external', submittedAt: 10 });
	expect(resolveRelatedReturns(target, [a, b], rule).proposals).toEqual([]);
	expect(resolveRelatedReturns(target, [a, b], rule, { selectedEventIds: ['a'] }).proposals[0].sourceIds).toEqual(['a']);
	expect(resolveRelatedReturns(target, [{ ...b, supersedesId: 'a' }, a], rule).proposals[0].sourceIds).toEqual(['b']);
});

it('resolves distinct and unknown transaction identities independently of a shared date', () => {
	const context = { ...target, formCode: '0619F', returnPeriod: '202602', values: { taxType: 'deposit' } };
	const adapter = { ...rule, amendment: { ...rule.amendment!, sourceCodes: ['0619F'], identityFields: ['taxType'] } };
	const other = event('other', { formCode: '0619F', returnPeriod: '202602', snapshot: { version: 1, identity: { taxType: 'other' }, fields: {} } });
	const uncertain = { ...other, id: 'unknown', snapshot: undefined };
	expect(resolveRelatedReturns(context, [other], adapter).amendment.status).toBe('none');
	expect(resolveRelatedReturns(context, [uncertain], adapter).amendment.status).toBe('ambiguous');
	expect(resolveRelatedReturns(context, [uncertain], adapter, { selectedEventIds: ['unknown'] }).amendment.status).toBe('confirmed');
	expect(resolveRelatedReturns(context, [uncertain], adapter, { distinctEventIds: ['unknown'] }).amendment.status).toBe('none');
});

it('requires confirmation of unverified imported final flags before identifying an amendment', () => {
	const legacy = event('legacy', { source: 'legacy', returnPeriod: target.returnPeriod, snapshot: undefined });
	expect(resolveRelatedReturns(target, [legacy], rule).amendment.status).toBe('ambiguous');
	expect(resolveRelatedReturns(target, [legacy], rule, { selectedEventIds: ['legacy'] }).amendment.status).toBe('confirmed');
});

it('uses the projected filing identity when editor field IDs differ from snapshot keys', () => {
	const values = { endMonthInput: '06' };
	const identity = { 'filing:yearEndMonth': '06' };
	const result = resolveRelatedReturns({ ...target, values, identity }, [event('matching', {
		returnPeriod: target.returnPeriod, snapshot: { version: 1, identity, fields: {} }
	})], { ...rule, amendment: { ...rule.amendment!, identityFields: Object.keys(identity) } });
	expect(result.amendment.status).toBe('confirmed');
});

it('handles fiscal rollover, date ranges, leap months and predecessor query boundaries', () => {
	expect(filingPeriodBounds('2551Qv2018', '2026Q1 (FY 03-2026)')).toEqual({ periodStart: '2025-04-01', periodEnd: '2025-06-30' });
	expect(filingPeriodBounds('1702Qv2018C', '2026Q2', { 'frm1702q:rbForClndrFscl': 'F', 'frm1702q:rbYrEndMonth': '03' })).toEqual({ periodStart: '2025-07-01', periodEnd: '2025-09-30' });
	expect(filingPeriodBounds('0619E', '202402')).toEqual({ periodStart: '2024-02-01', periodEnd: '2024-02-29' });
	expect(filingPeriodBounds('2550Q', '2026-01-10 to 2026-03-20')).toEqual({ periodStart: '2026-01-10', periodEnd: '2026-03-20' });
	expect(filingPeriodBounds('2550Q', '2026-02-30 to 2026-03-20')).toBeUndefined();
	expect(filingQueryBounds(target, rule)).toEqual({ periodStart: '2026-01-01', periodEnd: '2026-09-30' });
});

it('orders prior-period amendments within the matching obligation only', () => {
	const adapter = { ...rule, amendment: { ...rule.amendment!, identityFields: ['scope'] } };
	const context = { ...target, identity: { scope: 'A' } };
	const original = event('ours');
	const other = event('other-scope', { amended: true, submittedAt: 99 });
	const sameScope = { ...original, snapshot: { ...original.snapshot!, identity: { scope: 'A' } } };
	const otherScope = { ...other, snapshot: { ...other.snapshot!, identity: { scope: 'B' } } };
	expect(resolveRelatedReturns(context, [sameScope, otherScope], adapter).proposals[0].sourceIds).toEqual(['ours']);
	const incomplete = { ...other, snapshot: { ...other.snapshot!, identity: {} } };
	expect(resolveRelatedReturns(context, [sameScope, incomplete], adapter).proposals).toEqual([]);
});

it('offers only eligible unresolved heads to choose when amendments tie', () => {
	const rows = [event('old'), event('amend1', { amended: true, submittedAt: 20 }), event('amend2', { amended: true, submittedAt: 20 })];
	const result = resolveRelatedReturns(target, rows, rule);
	expect(result.review[0]).toMatchObject({ candidateIds: ['amend1', 'amend2'] });
	expect(resolveRelatedReturns(target, rows, rule, { selectedEventIds: ['old'] }).proposals).toEqual([]);
});

it('uses the annual tax period for year-ended forms and leaves incomplete short-period identity pending', () => {
	expect(filingPeriodBounds('1704', '2021-03')).toEqual({ periodStart: '2020-04-01', periodEnd: '2021-03-31' });
	expect(filingPeriodBounds('1707Av2021', '2025-06-30')).toEqual({ periodStart: '2024-07-01', periodEnd: '2025-06-30' });
	const short = { ...target, formCode: '1701MS', returnPeriod: '2026',
		values: { 'frm1701MS:txtReturnPeriod': 'Y', 'frm1701MS:txtMonthNo1': '04' } };
	expect(filingPeriodBounds(short.formCode, short.returnPeriod, short.values)).toBeUndefined();
	expect(filingQueryBounds(short)).toEqual({ periodStart: '2026-01-01', periodEnd: '2026-12-31' });
});

it('requires review when a later original conflicts with the recorded amendment sequence', () => {
	const later = event('later-original', { submittedAt: 30 });
	const amendment = event('amendment', { submittedAt: 20, amended: true });
	const result = resolveRelatedReturns(target, [later, amendment], rule);
	expect(result.proposals).toEqual([]);
	expect(result.review[0].candidateIds).toEqual(['amendment', 'later-original']);
});

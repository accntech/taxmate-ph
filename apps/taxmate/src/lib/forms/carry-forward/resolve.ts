import { daysInMonth, parseIso } from '#lib/components/ui/date-input/date-arithmetic.ts';
import { quarterEnd } from '#lib/forms/business-tax/percentage/percentage-fields.ts';
import { getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { annualFilingFields, isShortFilingPeriod } from '#lib/forms/individual-income/index.ts';
import { formatFiveDigitBranchCode } from '#lib/profiles/profile.ts';
import type { FiledPeriod } from './rule-types';
import type { CarryForwardResult, FilingContext, FilingDecision, FilingEvent, FilingSelection, ResolverRule } from './types';

type Bounds = { periodStart: string; periodEnd: string };

function iso(year: number, month: number, day: number): string {
	return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function monthsEnding(year: number, month: number, count: number): Bounds {
	return { periodStart: iso(year, month - count + 1, 1), periodEnd: iso(year, month + 1, 0) };
}

/** Interpret the editor's period using filed year-end choices where the period label omits them. */
export function filingPeriodBounds(formCode: string, returnPeriod: string, values?: Record<string, string>): Bounds | undefined {
	const label = returnPeriod.trim();
	const range = /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/.exec(label);
	if (range) {
		if (parseIso(range[1]) && parseIso(range[2]) && range[1] <= range[2]) return { periodStart: range[1], periodEnd: range[2] };
		return;
	}
	const day = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(label);
	if (day) {
		const date = day.slice(1).join('-');
		const parts = parseIso(date);
		if (!parts) return;
		if (formCode === '1707A' || formCode === '1707Av2021') {
			const priorDay = Math.min(parts.d, daysInMonth(parts.y - 1, parts.m));
			return { periodStart: iso(parts.y - 1, parts.m, priorDay + 1), periodEnd: date };
		}
		return { periodStart: date, periodEnd: date };
	}
	const fiscal = /^(\d{4})Q([1-4]) \(FY (\d{1,2})-\1\)$/.exec(label);
	if (fiscal) {
		const end = quarterEnd({ year: fiscal[1], quarter: fiscal[2], month: fiscal[3] }, 'year', 'month', 'quarter');
		if (end) return monthsEnding(end.getUTCFullYear(), end.getUTCMonth() + 1, 3);
		return;
	}
	const match = /^([1-9]\d{3})(?:-?Q([1-4])|-?(0[1-9]|1[012]))?$/.exec(label);
	if (!match) return;
	const year = Number(match[1]);
	const corporate = getCorporateIncomeForm(formCode);
	if (match[2]) {
		let yearEnd = 12;
		if (corporate?.quarter && corporate.month && corporate.periodType) {
			if (!values) return;
			const periodType = values[corporate.periodType];
			if (periodType !== 'C' && periodType !== 'F') return;
			yearEnd = periodType === 'C' ? 12 : Number(values[corporate.month]);
			if (!Number.isInteger(yearEnd) || yearEnd < 1 || yearEnd > 12) return;
		}
		return monthsEnding(year, yearEnd - (4 - Number(match[2])) * 3, 3);
	}
	const month = Number(match[3]);
	if (month) {
		if (corporate?.shortPeriod && values?.[corporate.shortPeriod] === 'Y') return;
		return monthsEnding(year, month, (corporate && !corporate.quarter) || formCode === '1704' ? 12 : 1);
	}
	const individual = annualFilingFields[formCode];
	if (individual && values && isShortFilingPeriod(individual, values)) return;
	return monthsEnding(year, 12, 12);
}

export function filingQueryBounds(context: FilingContext, rule?: ResolverRule): Bounds | undefined {
	// A short annual filing can share the editor's year label with a full-year return.
	// Query the whole filing year for review when the source has no exact start date.
	const bounds = filingPeriodBounds(context.formCode, context.returnPeriod, context.values)
		?? filingPeriodBounds(context.formCode, context.returnPeriod);
	if (!bounds) return;
	for (const source of rule?.getAmountSources?.(context.values) ?? []) {
		for (const period of [source.returnPeriod, ...(source.predecessorPeriods ?? [])]) {
			const related = filingPeriodBounds(source.formCode, period, context.values);
			if (related && related.periodStart < bounds.periodStart) bounds.periodStart = related.periodStart;
			if (related && related.periodEnd > bounds.periodEnd) bounds.periodEnd = related.periodEnd;
		}
	}
	return bounds;
}

type Match = 'yes' | 'no' | 'unknown';
function periodMatch(event: FilingEvent, code: string, period: string, values: Record<string, string>): Match {
	const wanted = filingPeriodBounds(code, period, values);
	const snapshot = event.snapshot;
	const filed = snapshot?.periodStart && snapshot.periodEnd ? { periodStart: snapshot.periodStart, periodEnd: snapshot.periodEnd }
		: filingPeriodBounds(event.formCode, event.returnPeriod, snapshot && { ...snapshot.fields, ...snapshot.identity });
	if (wanted && filed) return wanted.periodStart === filed.periodStart && wanted.periodEnd === filed.periodEnd ? 'yes' : 'no';
	return period === event.returnPeriod ? 'unknown' : 'no';
}

function identityMatch(event: FilingEvent, context: FilingContext, fields: readonly string[], period: Match): Match {
	let result: Match = event.source === 'legacy' ? 'unknown' : period;
	for (const field of fields) {
		const wanted = (context.identity ?? context.values)[field]?.trim();
		const filed = event.snapshot?.identity[field]?.trim();
		if (wanted && filed && wanted !== filed) return 'no';
		if (!wanted || !filed) result = 'unknown';
	}
	return result;
}

function amendmentDecision(context: FilingContext, events: readonly FilingEvent[], adapter: ResolverRule['amendment'], selection: FilingSelection): FilingDecision {
	const sourceIds: string[] = [];
	const candidates: string[] = [];
	for (const event of events) {
		if (!adapter?.sourceCodes.includes(event.formCode)) continue;
		const period = periodMatch(event, context.formCode, context.returnPeriod, context.values);
		if (period === 'no') continue;
		const match = identityMatch(event, context, adapter.identityFields ?? [], period);
		if (match === 'yes' || (match === 'unknown' && selection.selectedEventIds?.includes(event.id))) sourceIds.push(event.id);
		else if (match === 'unknown' && !selection.distinctEventIds?.includes(event.id)) candidates.push(event.id);
	}
	return { status: sourceIds.length ? 'confirmed' : candidates.length ? 'ambiguous' : 'none', sourceIds, candidates };
}

function reliableTime(event: FilingEvent): boolean {
	return event.source !== 'legacy' && Number.isSafeInteger(event.submittedAt) && event.submittedAt > 0;
}

function currentFilings(events: readonly FilingEvent[]): FilingEvent[] {
	const superseded = new Set(events.map(event => event.supersedesId).filter(Boolean));
	return events.filter(event => !superseded.has(event.id));
}

function latestCandidates(heads: FilingEvent[]): FilingEvent[] {
	const amendments = heads.filter(event => event.amended);
	if (!amendments.length) return heads;
	if (!amendments.every(reliableTime)) return amendments;
	const latest = Math.max(...amendments.map(event => event.submittedAt));
	return heads.filter(event => event.amended
		? event.submittedAt === latest
		: reliableTime(event) && event.submittedAt >= latest);
}

export function taxpayerFilings(context: FilingContext, history: readonly FilingEvent[] | null, selection: FilingSelection = {}): FilingEvent[] | undefined {
	const branch = formatFiveDigitBranchCode(context.branch);
	if (!history || !/^\d{9}$/.test(context.tin) || !/^\d{5}$/.test(branch)) return;
	return history.filter(event => ['upload', 'legacy', 'external'].includes(event.source)
		&& event.tin === context.tin && formatFiveDigitBranchCode(event.branch) === branch
		&& !selection.excludeEventIds?.includes(event.id)).sort((a, b) => a.id.localeCompare(b.id));
}

function onlyFiling(events: readonly FilingEvent[]): FilingEvent | undefined {
	return events.length === 1 ? events[0] : undefined;
}

export function filingsForPeriod(events: readonly FilingEvent[], code: string, period: string, values: Record<string,string>): FiledPeriod {
	const matches = events.filter(event => event.formCode === code && periodMatch(event, code, period, values) !== 'no');
	const heads = currentFilings(matches);
	const latest = latestCandidates(heads);
	return { events: heads, latest: onlyFiling(latest) };
}

export function resolveRelatedReturns(context: FilingContext, history: readonly FilingEvent[] | null, rule?: ResolverRule, selection: FilingSelection = {}): CarryForwardResult {
	const result: CarryForwardResult = { amendment: { status: 'none', sourceIds: [], candidates: [] }, proposals: [], review: [] };
	if (!rule) return result;
	const events = taxpayerFilings(context, history, selection);
	if (!events) {
		if (rule.amendment) result.amendment.status = 'unavailable';
		return result;
	}
	result.amendment = amendmentDecision(context, events, rule.amendment, selection);
	for (const request of rule.getAmountSources?.(context.values) ?? []) {
		if (!rule.sourceCodes.includes(request.formCode)) continue;
		const fields = request.formCode === context.formCode ? rule.amendment?.identityFields ?? [] : [];
		const matchSource = (event: FilingEvent, period: string): Match => {
			if (event.formCode !== request.formCode) return 'no';
			const periodStatus = periodMatch(event, request.formCode, period, context.values);
			if (periodStatus === 'no') return 'no';
			return identityMatch(event, context, fields, periodStatus);
		};
		const matches = events.filter(event => matchSource(event, request.returnPeriod) !== 'no');
		const candidates = latestCandidates(currentFilings(matches));
		const chosen = candidates.filter(event => selection.selectedEventIds?.includes(event.id));
		const source = onlyFiling(candidates) ?? onlyFiling(chosen);
		if (!source) {
			const reason = matches.length ? 'Review the filing order before choosing a source.' : `No submitted ${request.formCode} was found for ${request.returnPeriod}.`;
			result.review.push({ reason, sourceIds: matches.map(event => event.id), candidateIds: candidates.map(event => event.id) });
			continue;
		}
		const snapshot = source.snapshot;
		if (source.source === 'legacy' || !snapshot || snapshot.version !== 1 || matchSource(source, request.returnPeriod) !== 'yes') {
			result.review.push({ reason: 'Filed values for this period are unavailable.', sourceIds: [source.id] });
			continue;
		}
		const stale = events.filter(event => event.amended
			&& request.predecessorPeriods?.some(period => matchSource(event, period) !== 'no')
			&& (!reliableTime(event) || !reliableTime(source) || event.submittedAt >= source.submittedAt));
		if (stale.length) {
			result.review.push({ reason: 'Review the earlier amendment against the filed cumulative amount.', sourceIds: [source.id, ...stale.map(event => event.id)] });
			continue;
		}
		const provenance = {
			ruleRevision: rule.revision ?? `${context.formCode}/1`,
			formCode: source.formCode,
			returnPeriod: source.returnPeriod
		};
		const remittances = rule.getRemittances?.(request, source, (code, period) => filingsForPeriod(events, code, period, context.values));
		if (remittances) {
			for (const amount of remittances) result.proposals.push({ ...amount, ...provenance });
			continue;
		}
		const amounts = rule.getAmounts?.(context.values, snapshot.fields) ?? [];
		const eligible = amounts.filter(({ sourceField, amount }) => Object.hasOwn(snapshot.fields, sourceField)
			&& snapshot.fields[sourceField]?.trim() && String(amount).trim() && Number.isFinite(Number(amount)));
		if (!eligible.length) result.review.push({ reason: 'The latest filing has no compatible captured amounts for these inputs.', sourceIds: [source.id] });
		for (const value of eligible) {
			result.proposals.push({ field: value.field, amount: Number(value.amount), sourceIds: [source.id], ...provenance });
		}
	}
	return result;
}

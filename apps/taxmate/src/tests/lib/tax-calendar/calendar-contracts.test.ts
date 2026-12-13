import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BIR_TAX_REMINDER_URL, parseCalendar, validCalendarDate } from '#lib/tax-calendar/index.ts';
import {
	manilaDate,
	watchManilaDate
} from '#lib/tax-calendar/deadline-reminders.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('yearly calendar releases', () => {
	const entry = { action: 'SUBMISSION', formNumbers: ['123'], description: 'Test deadline' };
	const day = { date: '2028-02-29', deadlines: [entry] };
	const holiday = { date: day.date, name: 'Test holiday', isSpecialWorkingDay: false };
	const data = { year: 2028, days: [day], holidays: [holiday] };

	it('accepts valid future dates and preserves the official link', () => {
		expect(BIR_TAX_REMINDER_URL).toBe('https://www.bir.gov.ph/Tax-Reminder');
		expect(validCalendarDate('2028-02-29')).toBe(true);
		for (const date of ['2026-', '2025-12-01', '2027-02-29', '20260-01-01']) expect(validCalendarDate(date)).toBe(false);
	});

	it('merges repeated dates in order and recognizes both filing and payment labels', () => {
		const second = { ...entry, action: 'e-FILING & e-PAYMENT', description: 'Second deadline' };
		const calendar = parseCalendar(JSON.stringify({ ...data, days: [day, { ...day, deadlines: [second] }] }), 2028);
		expect(calendar.deadlines.get(day.date)).toEqual([entry, { ...second, action: 'e-FILING & PAYMENT' }]);
		expect(calendar.holidays.get(day.date)).toEqual(holiday);
	});

	it('rejects malformed, empty, and cross-year records', () => {
		for (const change of [
			{ year: 2029 }, { days: [] }, { days: [{ ...day, date: '2028-02-30' }] },
			{ days: [{ ...day, date: '2027-02-28' }] }, { holidays: [{ ...holiday, date: '2027-12-25' }] },
			{ days: [{ ...day, deadlines: [{ ...entry, action: 'unknown' }] }] },
			{ days: [{ ...day, deadlines: [{ ...entry, formNumbers: ['123', '123'] }] }] }
		]) expect(() => parseCalendar(JSON.stringify({ ...data, ...change }), 2028)).toThrow();
	});

	// Optional parity check against the original GitHub asset, without a network dependency in CI.
	const original = process.env.TAXMATE_CALENDAR_2026;
	if (original) it('preserves the entire 2026 export and both July 30 groups', () => {
		const json = readFileSync(original, 'utf8');
		expect(createHash('sha256').update(json).digest('hex')).toBe('87b917588282f70083d7201132fd8e01f3a1365e30093aa1e938410a484eee31');
		const calendar = parseCalendar(json, 2026);
		expect(calendar.deadlines.size).toBe(167);
		expect([...calendar.deadlines.values()].flat()).toHaveLength(519);
		expect(calendar.deadlines.get('2026-07-30')).toHaveLength(5);
		expect(calendar.holidays.size).toBe(19);
	});
});

describe('Manila clock', () => {
	it('formats UTC instants around midnight and throws synchronously for an invalid date', () => {
		expect(manilaDate(new Date('2026-12-31T15:59:59.999Z'))).toBe('2026-12-31');
		expect(manilaDate(new Date('2026-12-31T16:00:00.000Z'))).toBe('2027-01-01');
		expect(() => manilaDate(new Date(NaN))).toThrow(RangeError);
	});

	it('refreshes immediately and at midnight, replaces its timer on events, and disposes listeners', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-31T15:59:59.000Z'));
		const window = new EventTarget();
		const document = new EventTarget();
		vi.stubGlobal('window', window);
		vi.stubGlobal('document', document);
		const onDate = vi.fn();

		expect(manilaDate()).toBe('2026-12-31');
		const dispose = watchManilaDate(onDate);
		expect(onDate.mock.calls).toEqual([['2026-12-31']]);
		vi.advanceTimersByTime(1_000);
		expect(onDate.mock.calls).toEqual([['2026-12-31'], ['2027-01-01']]);
		window.dispatchEvent(new Event('focus'));
		document.dispatchEvent(new Event('visibilitychange'));
		expect(onDate.mock.calls).toEqual([
			['2026-12-31'], ['2027-01-01'], ['2027-01-01'], ['2027-01-01']
		]);
		expect(vi.getTimerCount()).toBe(1);

		dispose();
		expect(vi.getTimerCount()).toBe(0);
		window.dispatchEvent(new Event('focus'));
		document.dispatchEvent(new Event('visibilitychange'));
		vi.advanceTimersByTime(24 * 60 * 60 * 1000);
		expect(onDate).toHaveBeenCalledTimes(4);
	});
});

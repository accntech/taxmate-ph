import { createHash } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	BIR_TAX_REMINDER_URL,
	CALENDAR_DATA,
	CALENDAR_MAP,
	HOLIDAYS,
	HOLIDAY_MAP,
	TAX_CALENDAR_YEAR,
	taxCalendarCovers
} from '#lib/tax-calendar/index.ts';
import {
	manilaDate,
	upcomingDeadlineWindow,
	watchManilaDate
} from '#lib/tax-calendar/deadline-reminders.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('bundled tax calendar', () => {
	it('preserves the official link, supported year and complete catalog order', () => {
		expect(BIR_TAX_REMINDER_URL).toBe('https://www.bir.gov.ph/Tax-Reminder');
		expect(TAX_CALENDAR_YEAR).toBe(2026);
		expect(taxCalendarCovers('2026-')).toBe(true);
		expect(taxCalendarCovers('2027-01-01')).toBe(false);
		expect(taxCalendarCovers('20260-01-01')).toBe(false);

		const snapshot = JSON.stringify({
			days: CALENDAR_DATA,
			calendar: [...CALENDAR_MAP],
			holidays: HOLIDAYS,
			holidayMap: [...HOLIDAY_MAP]
		});
		expect(createHash('sha256').update(snapshot).digest('hex')).toBe(
			'7150b636caa88dd9bd5ee18fbf6181cb9e86dd54a2c7e0fc023d719efaa63a25'
		);
	});

	it('combines July 30 entries and preserves single-record references', () => {
		const duplicateDay = CALENDAR_DATA.filter(day => day.date === '2026-07-30');
		expect(duplicateDay.map(day => day.deadlines.length)).toEqual([3, 2]);
		expect(CALENDAR_MAP.get('2026-07-30')?.deadlines).toEqual(duplicateDay.flatMap(day => day.deadlines));
		expect(CALENDAR_MAP.get(CALENDAR_DATA[0].date)?.deadlines).toBe(CALENDAR_DATA[0].deadlines);
		expect(HOLIDAY_MAP.get(HOLIDAYS[0].date)).toBe(HOLIDAYS[0]);
	});

	it('finds exact inclusive reminder days and year-boundary coverage', () => {
		expect(upcomingDeadlineWindow('2026-12-10')).toEqual({
			days: [
				{ date: '2026-12-10', daysUntil: 0, count: 10 },
				{ date: '2026-12-11', daysUntil: 1, count: 1 },
				{ date: '2026-12-12', daysUntil: 2, count: 1 },
				{ date: '2026-12-13', daysUntil: 3, count: 1 },
				{ date: '2026-12-14', daysUntil: 4, count: 1 },
				{ date: '2026-12-15', daysUntil: 5, count: 5 }
			],
			coverage: 'full'
		});
		expect(upcomingDeadlineWindow('2026-12-31')).toEqual({
			days: [{ date: '2026-12-31', daysUntil: 0, count: 1 }],
			coverage: 'partial'
		});
		expect(upcomingDeadlineWindow('2025-12-29')).toEqual({
			days: [{ date: '2026-01-01', daysUntil: 3, count: 2 }],
			coverage: 'partial'
		});
		expect(upcomingDeadlineWindow('2027-01-01')).toEqual({ days: [], coverage: 'none' });
		expect(() => upcomingDeadlineWindow('not a date')).toThrow(RangeError);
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

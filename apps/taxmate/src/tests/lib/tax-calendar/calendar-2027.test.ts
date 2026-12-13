import { describe, expect, it } from 'vitest';
import { calendar2027 } from '../../../../scripts/build-calendar-2027.ts';
import { parseCalendar } from '#lib/tax-calendar/index.ts';

const calendar = parseCalendar(JSON.stringify(calendar2027), 2027);
const formsOn = (day: string) => calendar.deadlines.get('2027-' + day)?.flatMap(item => item.formNumbers) ?? [];

describe('2027 TaxMate calendar', () => {
	it('matches the three nationwide lists in DOLE Labor Advisory 17-26', () => {
		const dates = (category: string) => [...calendar.holidays.values()]
			.filter(day => day.category === category).map(day => day.date.slice(5));
		expect(dates('Regular holiday')).toEqual([
			'01-01', '03-25', '03-26', '04-09', '05-01', '06-12', '08-30', '11-30', '12-25', '12-30'
		]);
		expect(dates('Special non-working day')).toEqual([
			'02-06', '03-27', '08-21', '11-01', '11-02', '12-08', '12-24', '12-31'
		]);
		expect(dates('Special working day')).toEqual(['02-25']);
		expect(calendar.holidays.size).toBe(19);
		expect(calendar.holidays.get('2027-02-25')?.isSpecialWorkingDay).toBe(true);
		expect(calendar.sourceNote).toContain('TaxMate');
	});

	it('keeps original dates on weekends and holidays, including the December cutoff', () => {
		expect(formsOn('01-04')).not.toContain('1702Q');
		expect(formsOn('02-25')).toContain('2550Q');
		expect(formsOn('03-25')).toEqual(expect.arrayContaining(['2550Q', '2551Q', '2550-DS']));
		expect(formsOn('03-29')).not.toContain('2550Q');
		expect(formsOn('08-29')).toContain('1702Q');
		expect(formsOn('10-30')).toContain('1702Q');
		expect(formsOn('10-31')).toEqual(expect.arrayContaining(['1601-EQ', '1601-FQ']));
		expect(formsOn('12-30')).toContain('1702Q');
		expect(JSON.stringify(calendar2027.days)).not.toContain('moved from');
		expect(calendar2027.days.flatMap(day => day.deadlines)).toHaveLength(306);
	});

	it('keeps individual, fiscal and quarterly schedules distinct', () => {
		expect(formsOn('04-15')).toEqual(expect.arrayContaining(['1700', '1701', '1701A', '1701-MS', '1702-RT']));
		for (const day of ['05-15', '08-15', '11-15']) expect(formsOn(day)).toContain('1701Q');
		for (const day of ['01-25', '04-25', '07-25', '10-25']) expect(formsOn(day)).toContain('2550Q');
		expect(formsOn('01-11')).not.toContain('0619-E');
		expect(formsOn('02-10')).toContain('0619-E');
		expect(formsOn('01-31')).toEqual(expect.arrayContaining(['1604-C', '1604-F', '1601-EQ', '1601-FQ']));
		expect(formsOn('10-15')).toContain('1701');
		expect(new Set(calendar2027.days.map(day => day.date.slice(5, 7))).size).toBe(12);
		expect(calendar2027.days).toHaveLength(calendar.deadlines.size);
	});
});

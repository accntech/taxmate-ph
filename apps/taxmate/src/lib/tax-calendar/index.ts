import { z } from 'zod';

export const BIR_TAX_REMINDER_URL = 'https://www.bir.gov.ph/Tax-Reminder';
export const DEADLINE_NOTE = 'Deadlines which fall on weekends, holidays, and non-working holidays shall be moved to the next working day.';
export const DEADLINE_RULE_URL = 'https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%2065-2016.pdf';
export const FIRST_CALENDAR_YEAR = 2026;

export const actions = {
	SUBMISSION: 'Submission',
	'e-FILING': 'e-Filing',
	'e-FILING & PAYMENT': 'Filing & payment',
	'e-PAYMENT': 'e-Payment',
	'e-SUBMISSION': 'e-Submission',
	REGISTRATION: 'Registration',
	DISTRIBUTION: 'Distribution',
	'ONLINE REGISTRATION': 'Online registration'
};

const nonblank = z.string().regex(/\S/);
const deadline = z.object({
	// September 2026 uses both spellings for the same action.
	action: z.preprocess(value => value === 'e-FILING & e-PAYMENT' ? 'e-FILING & PAYMENT' : value,
		z.enum(Object.keys(actions) as (keyof typeof actions)[])),
	formNumbers: z.array(nonblank).refine(forms => new Set(forms).size === forms.length),
	description: nonblank
});
export type TaxDeadline = z.infer<typeof deadline>;

export function validCalendarDate(date: string) {
	return z.iso.date().safeParse(date).success && Number(date.slice(0, 4)) >= FIRST_CALENDAR_YEAR;
}

export function parseCalendar(json: string, year: number) {
	const date = z.iso.date().refine(value => value.startsWith(year + '-'));
	const { days, holidays, sourceNote } = z.object({
		year: z.literal(year),
		sourceNote: nonblank.optional(),
		days: z.array(z.object({ date, deadlines: z.array(deadline).nonempty() })).nonempty(),
		holidays: z.array(z.object({
			date, name: nonblank, isSpecialWorkingDay: z.boolean(),
			category: z.enum(['Regular holiday', 'Special working day', 'Special non-working day']).optional()
		}))
	}).parse(JSON.parse(json));

	const deadlines = new Map<string, TaxDeadline[]>();
	for (const day of days) {
		// July 30, 2026 has two groups. Keep both in publication order.
		const previous = deadlines.get(day.date);
		if (previous) previous.push(...day.deadlines);
		else deadlines.set(day.date, day.deadlines);
	}
	return { year, sourceNote, deadlines, holidays: new Map(holidays.map(holiday => [holiday.date, holiday])) };
}

export type Calendar = ReturnType<typeof parseCalendar>;

import { groupBy } from 'effect/Array';

import type { CalendarDay } from "./types";

import { JANUARY } from "./months/january";
import { FEBRUARY } from "./months/february";
import { MARCH } from "./months/march";
import { APRIL } from "./months/april";
import { MAY } from "./months/may";
import { JUNE } from "./months/june";
import { JULY } from "./months/july";
import { AUGUST } from "./months/august";
import { SEPTEMBER } from "./months/september";
import { OCTOBER } from "./months/october";
import { NOVEMBER } from "./months/november";
import { DECEMBER } from "./months/december";

export { HOLIDAYS, HOLIDAY_MAP } from "./holidays";

export const BIR_TAX_REMINDER_URL = 'https://www.bir.gov.ph/Tax-Reminder';
export const TAX_CALENDAR_YEAR = 2026;

export function taxCalendarCovers(date: string) {
	return date.startsWith(`${TAX_CALENDAR_YEAR}-`);
}

// Static 2026 schedule imported from Accountech’s tax calendar.
export const CALENDAR_DATA: CalendarDay[] = [
  ...JANUARY,
  ...FEBRUARY,
  ...MARCH,
  ...APRIL,
  ...MAY,
  ...JUNE,
  ...JULY,
  ...AUGUST,
  ...SEPTEMBER,
  ...OCTOBER,
  ...NOVEMBER,
  ...DECEMBER,
];

// Accountech stores July 30 in two records. Keep both sets of deadlines.
const daysByDate = groupBy(CALENDAR_DATA, ({ date }) => date);
export const CALENDAR_MAP = new Map<string, CalendarDay>(
	Object.entries(daysByDate).map(([date, days]) => [
		date,
		{ date, deadlines: days.length === 1 ? days[0].deadlines : days.flatMap(day => day.deadlines) }
	])
);

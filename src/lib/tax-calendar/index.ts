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
export const CALENDAR_MAP = new Map<string, CalendarDay>();
for (const { date, deadlines } of CALENDAR_DATA) {
	const day = CALENDAR_MAP.get(date);
	CALENDAR_MAP.set(date, {
		date,
		deadlines: day ? [...day.deadlines, ...deadlines] : deadlines
	});
}

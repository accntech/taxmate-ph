import { CALENDAR_MAP } from './index';

const dayMs = 24 * 60 * 60 * 1000;
const reminderDays = 5;
const manilaDateFormat = new Intl.DateTimeFormat('en', {
	timeZone: 'Asia/Manila',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

export function manilaDate(now = new Date()) {
	const parts = new Map(manilaDateFormat.formatToParts(now).map(({ type, value }) => [type, value]));
	return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

export function nextManilaMidnight(date: string) {
	return Date.parse(`${date}T00:00:00+08:00`) + dayMs;
}

export function upcomingDeadlineDays(today: string) {
	const start = Date.parse(today);
	const days = [];

	for (let daysUntil = 0; daysUntil <= reminderDays; daysUntil++) {
		const date = new Date(start + daysUntil * dayMs).toISOString().slice(0, 10);
		const count = CALENDAR_MAP.get(date)?.deadlines.length ?? 0;
		if (count) days.push({ date, daysUntil, count });
	}

	return days;
}

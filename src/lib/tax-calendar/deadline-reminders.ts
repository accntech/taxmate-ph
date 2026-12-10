import { CALENDAR_MAP, taxCalendarCovers } from './index';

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

export function watchManilaDate(onDate: (date: string) => void) {
	let timer: ReturnType<typeof setTimeout>;
	function refresh() {
		clearTimeout(timer);
		const now = new Date();
		const date = manilaDate(now);
		onDate(date);
		const midnight = Date.parse(`${date}T00:00:00+08:00`) + dayMs;
		timer = setTimeout(refresh, midnight - now.getTime());
	}

	window.addEventListener('focus', refresh);
	document.addEventListener('visibilitychange', refresh);
	refresh();
	return () => {
		clearTimeout(timer);
		window.removeEventListener('focus', refresh);
		document.removeEventListener('visibilitychange', refresh);
	};
}

export function upcomingDeadlineWindow(today: string) {
	const start = Date.parse(today);
	const days = [];
	let coveredDays = 0;

	for (let daysUntil = 0; daysUntil <= reminderDays; daysUntil++) {
		const date = new Date(start + daysUntil * dayMs).toISOString().slice(0, 10);
		if (!taxCalendarCovers(date)) continue;
		coveredDays++;
		const count = CALENDAR_MAP.get(date)?.deadlines.length ?? 0;
		if (count) days.push({ date, daysUntil, count });
	}

	const coverage = coveredDays === 0 ? 'none' : coveredDays === reminderDays + 1 ? 'full' : 'partial';
	return { days, coverage };
}

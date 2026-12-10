import { makeBy } from 'effect/Array';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';

import { CALENDAR_MAP, taxCalendarCovers } from './index';

const dayMs = 24 * 60 * 60 * 1000;
const reminderDays = 5;
const currentDate = Effect.map(Clock.currentTimeMillis, milliseconds => new Date(milliseconds));
const manilaDateFormat = new Intl.DateTimeFormat('en', {
	timeZone: 'Asia/Manila',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

export function manilaDate(now = Effect.runSync(currentDate)) {
	const parts = new Map(manilaDateFormat.formatToParts(now).map(({ type, value }) => [type, value]));
	return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

export function watchManilaDate(onDate: (date: string) => void) {
	let timer: ReturnType<typeof setTimeout>;
	function refresh() {
		clearTimeout(timer);
		const now = Effect.runSync(currentDate);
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
	const window = makeBy(reminderDays + 1, daysUntil => ({
		date: new Date(start + daysUntil * dayMs).toISOString().slice(0, 10),
		daysUntil
	}));
	const covered = window.filter(({ date }) => taxCalendarCovers(date));
	const days = covered.flatMap(({ date, daysUntil }) => {
		const count = CALENDAR_MAP.get(date)?.deadlines.length ?? 0;
		return count ? [{ date, daysUntil, count }] : [];
	});
	const coverage = covered.length === 0 ? 'none' : covered.length === window.length ? 'full' : 'partial';
	return { days, coverage };
}

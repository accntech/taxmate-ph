import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';

const dayMs = 24 * 60 * 60 * 1000;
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

import { isTauri } from '@tauri-apps/api/core';
import { runMaintenanceCommand } from '#lib/tauri/maintenance-commands.ts';
import { releaseKeys, releaseSnapshot } from '#lib/release-cache.ts';
import { FIRST_CALENDAR_YEAR, parseCalendar, type Calendar } from './index';

const database = 'taxmate.tax-calendar';
const store = 'years';
const releaseUrl = 'https://api.github.com/repos/accntech/taxmate-ph/releases/tags/tax-calendar-data';

export async function savedCalendarYears() {
	// Only successfully parsed calendars are written to this store.
	const keys = await releaseKeys(database, store).catch(() => []);
	return keys.filter(key => typeof key === 'string' && /^\d{4}$/.test(key)).map(Number)
		.filter(year => year >= FIRST_CALENDAR_YEAR);
}

export async function publishedCalendarYears() {
	try {
		const response = await fetch(releaseUrl, { signal: AbortSignal.timeout(10_000) });
		if (!response.ok) return [];
		const { assets } = await response.json();
		const years: number[] = [];
		for (const asset of assets) {
			if (asset?.state !== 'uploaded' || !(asset.size > 0)) continue;
			const year = Number(/^calendar-(\d{4})\.json$/.exec(asset.name)?.[1]);
			if (year >= FIRST_CALENDAR_YEAR) years.push(year);
		}
		return years;
	} catch {
		// The saved calendars remain usable if GitHub is unreachable.
		return [];
	}
}

async function downloadCalendar(year: number) {
	if (isTauri()) return runMaintenanceCommand('download_tax_calendar', { year });
	const response = await fetch(`/tax-calendar-data/calendar-${year}.json`, {
		cache: 'no-store', signal: AbortSignal.timeout(15_000)
	});
	if (response.status === 404) return null;
	if (!response.ok) throw new Error('Calendar download failed');
	return response.text();
}

export type CalendarResult = {
	year: number;
	calendar?: Calendar;
	status: 'ready' | 'cached' | 'unpublished' | 'unavailable' | 'unsaved';
};

export async function loadCalendar(year: number, show: (result: CalendarResult) => void) {
	const snapshot = (json?: string) => releaseSnapshot<string>(database, store, String(year), json);
	let cached: Calendar | undefined;
	let previous: string | undefined;
	try {
		previous = await snapshot();
		if (previous) cached = parseCalendar(previous, year);
	} catch {
		// A blocked or corrupt cache can still be replaced by a valid download.
	}
	if (cached) show({ year, calendar: cached, status: 'ready' });

	try {
		const json = await downloadCalendar(year);
		if (json === null) {
			show({ year, calendar: cached, status: cached ? 'cached' : 'unpublished' });
			return;
		}
		if (cached && previous === json) return;
		const calendar = parseCalendar(json, year);
		const saved = await snapshot(json).then(() => true, () => false);
		show({ year, calendar, status: saved ? 'ready' : 'unsaved' });
	} catch {
		show({ year, calendar: cached, status: cached ? 'cached' : 'unavailable' });
	}
}

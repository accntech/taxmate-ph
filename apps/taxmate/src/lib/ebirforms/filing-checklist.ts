import { z } from 'zod';
import { listActiveChecklists } from '#lib/tauri/active-checklists.ts';
import { notifyTaxpayerChange } from '#lib/tauri/profile-store.ts';
import { readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '#lib/tauri/suite-workspaces.ts';
import { formatIso, parseIso } from '#lib/components/ui/date-input/date-arithmetic.ts';
import { philippineCalendarDate } from '#lib/forms/shared/filing-calendar.ts';

const dates = z.strictObject({
	deadline: z.union([z.literal(''), z.iso.date()]),
	submitted: z.union([z.literal(''), z.iso.date()])
});
const row = z.strictObject({
	code: z.string().trim().min(1),
	months: z.record(z.string().regex(/^([1-9]|1[0-2])$/), dates)
});
const checklist = z.strictObject({
	version: z.literal(1),
	years: z.record(z.string().regex(/^\d{4}$/), z.array(row))
}).refine(data => Object.entries(data.years).every(([year, rows]) =>
	new Set(rows.map(row => row.code.toLowerCase())).size === rows.length &&
	rows.every(row => Object.entries(row.months).every(([month, entry]) =>
		!entry.deadline || entry.deadline.startsWith(`${year}-${month.padStart(2, '0')}-`)
	))
));

export type FilingRow = z.infer<typeof row>;
export type FilingDates = z.infer<typeof dates>;
export type FilingChecklist = z.infer<typeof checklist>;

export async function loadChecklist(taxpayerId: string) {
	const snapshot = await readSuiteWorkspaceSnapshot<unknown>({ filingChecklist: taxpayerId });
	const result = checklist.safeParse(snapshot.data === null ? { version: 1, years: {} } : snapshot.data);
	if (!result.success) throw new Error('The saved filing checklist has an invalid format.');
	return { data: result.data, revision: snapshot.revision };
}

export async function saveChecklist(taxpayerId: string, data: FilingChecklist, revision: string) {
	const saved = await writeSuiteWorkspace({ filingChecklist: taxpayerId }, checklist.parse(data), revision);
	notifyTaxpayerChange();
	return saved;
}

export function submissionError(value: string) {
	if (!value) return '';
	if (!parseIso(value)) return 'Enter a complete submission date.';
	const { year, month, day } = philippineCalendarDate();
	return value > formatIso(year, month, day) ? 'The submission date cannot be in the future.' : '';
}

// The header supplies the month and year unless the filing crossed a boundary.
export function calendarLabel(date: string, year: number, month: number) {
	if (!date) return '–';
	const [y, m, d] = date.split('-');
	if (Number(y) !== year) return `${m}/${d}/${y.slice(-2)}`;
	return Number(m) === month ? d : `${m}/${d}`;
}

export type FilingDeadline = { code: string; deadline: string; daysUntil: number };

export const reminderDays = 5;

function daysUntilDeadline(deadline: string, today: string) {
	// Both ISO dates parse at UTC midnight, independent of the device time zone.
	return (Date.parse(deadline) - Date.parse(today)) / 86_400_000;
}

export function deadlineIndicator(dates: FilingDates | undefined, today: string) {
	if (!dates?.deadline || dates.submitted) return;
	const days = daysUntilDeadline(dates.deadline, today);
	if (days > reminderDays) return;
	if (days < 0) return { tone: 'error', message: `overdue by ${-days} ${days === -1 ? 'day' : 'days'}` } as const;
	if (days === 0) return { tone: 'warning', message: 'due today' } as const;
	return { tone: 'info', message: days === 1 ? 'due tomorrow' : `due in ${days} days` } as const;
}

export function filingDeadlines(data: FilingChecklist, today: string) {
	const upcoming: FilingDeadline[] = [];
	const overdue: FilingDeadline[] = [];
	let scheduled = false;
	for (const rows of Object.values(data.years)) {
		for (const { code, months } of rows) {
			for (const { deadline, submitted } of Object.values(months)) {
				if (!deadline) continue;
				scheduled = true;
				if (submitted) continue;
				const daysUntil = daysUntilDeadline(deadline, today);
				const group = daysUntil < 0 ? overdue : upcoming;
				group.push({ code, deadline, daysUntil });
			}
		}
	}
	for (const group of [upcoming, overdue]) {
		group.sort((a, b) => a.daysUntil - b.daysUntil || a.code.localeCompare(b.code));
	}
	return { upcoming, overdue, scheduled };
}

export async function loadFilingReminders(today: string) {
	const lists = await listActiveChecklists();
	const items: (FilingDeadline & { id: string; taxpayerName: string })[] = [];
	let failed = false;
	for (const { id, taxpayerName, document } of lists) {
		let data: FilingChecklist;
		try {
			data = checklist.parse(JSON.parse(document));
		} catch {
			failed = true;
			continue;
		}
		const { overdue, upcoming } = filingDeadlines(data, today);
		for (const entry of [...overdue, ...upcoming]) {
			if (entry.daysUntil <= reminderDays) items.push({ ...entry, id, taxpayerName });
		}
	}
	items.sort((a, b) => a.daysUntil - b.daysUntil || a.taxpayerName.localeCompare(b.taxpayerName)
		|| a.code.localeCompare(b.code));
	return { items, failed };
}

import { businessTaxSectionRows } from '..';
import type { BusinessTaxDefinition, Values } from '../types';

export function expandRevisedVatSchedules(surface: HTMLElement, form: BusinessTaxDefinition, values: Values): void {
	for (const number of ['1', '3', '4']) {
		const body = surface.querySelector<HTMLTableSectionElement>(`#tblFormSched${number}Table`);
		const section = form.sections.find(section => section.repeat?.countKey === `taxmate:vat:2024:${number}:count`);
		if (!body || !section) continue;
		const rows = businessTaxSectionRows(section, values);
		const template = body.rows[0];
		const printedRows = body.rows.length;
		for (const fields of rows.slice(printedRows)) {
			const row = template.cloneNode(true) as HTMLTableRowElement;
			row.querySelectorAll('input').forEach((input, column) => {
				input.id = fields[column].id;
			});
			body.append(row);
		}
		if (rows.length > printedRows) body.closest<HTMLElement>('.vat-revised-print')!.dataset.vatExpandedSchedules = '';
	}
}

function clonePath(child: HTMLElement, ancestor: HTMLElement, replacement: HTMLElement): HTMLElement {
	for (let parent = child.parentElement!; ; parent = parent.parentElement!) {
		const wrapper = parent.cloneNode(false) as HTMLElement;
		wrapper.append(replacement);
		if (parent === ancestor) return wrapper;
		replacement = wrapper;
	}
}

function splitSchedule(
	heading: HTMLTableRowElement, block: HTMLTableRowElement, body: HTMLTableSectionElement, rows: HTMLTableRowElement[]
): void {
	const table = body.parentElement as HTMLTableElement;
	const firstTable = table.cloneNode(false) as HTMLTableElement;
	firstTable.append(table.tHead!.cloneNode(true));
	firstTable.append(body.cloneNode(false));
	firstTable.tBodies[0].append(...rows);
	block.before(clonePath(table, block, firstTable));
	// The original table moves with the remaining rows and the schedule total.
	block.before(heading.cloneNode(true));
}

export function paginateRevisedVatSchedules(surface: HTMLElement, width: number, height: number): void {
	const page = surface.querySelector<HTMLElement>('[data-vat-expanded-schedules]');
	const part = page?.querySelector<HTMLTableRowElement>('[data-vat-schedules]');
	const outerBody = part?.parentElement;
	if (!page || !part || !outerBody) return;
	const scale = Math.min(1, width / page.getBoundingClientRect().width);
	const heightLimit = (height - 2) / scale;
	if (page.getBoundingClientRect().height <= heightLimit) return;

	const groups: HTMLTableRowElement[][] = [];
	for (let row = part.nextElementSibling as HTMLTableRowElement | null; row;) {
		const next = row.nextElementSibling as HTMLTableRowElement | null;
		if (row.hasAttribute('data-vat-schedule-heading')) groups.push([]);
		groups.at(-1)!.push(row);
		row.remove();
		row = next;
	}

	let currentPage = page;
	let currentBody = outerBody;
	let hasContent = true; // Part IV is already on the first page.
	let hasSchedule = false;
	function nextPage() {
		currentBody = outerBody!.cloneNode(false) as HTMLElement;
		const repeatedPart = part!.cloneNode(true) as HTMLTableRowElement;
		if (hasSchedule) repeatedPart.querySelector('.vat-part-title')!.append(' (continued)');
		else part!.remove();
		currentBody.append(repeatedPart);
		const next = clonePath(outerBody!, page!, currentBody);
		delete next.dataset.vatExpandedSchedules;
		next.dataset.sourcePage = next.dataset.businessTaxPrintPage = 'schedule-continuation';
		currentPage.after(next);
		currentPage = next;
		hasContent = false;
	}

	for (const group of groups) {
		const block = group[1];
		const body = block?.querySelector<HTMLTableSectionElement>('tbody[id^="tblFormSched"]');
		while (true) {
			currentBody.append(...group);
			const bounds = currentPage.getBoundingClientRect();
			if (bounds.height <= heightLimit) break;

			if (body && body.rows.length > 1) {
				// Leave at least one entry with the total on the following page.
				const rows = [...body.rows].slice(0, -1)
					.filter(row => row.getBoundingClientRect().bottom <= bounds.top + heightLimit - 1);
				if (rows.length) {
					splitSchedule(group[0], block, body, rows);
					group[0] = block.previousElementSibling as HTMLTableRowElement;
					if (!group[0].dataset.vatContinued) {
						group[0].dataset.vatContinued = 'true';
						group[0].querySelector('font')!.append(' (continued)');
					}
					hasSchedule = true;
					nextPage();
					continue;
				}
			}
			if (!hasContent) break;
			nextPage();
		}
		hasContent = true;
		hasSchedule = true;
	}
}

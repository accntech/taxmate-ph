import type { Values } from '../types';

function addPrintSlot(after: HTMLElement, id: string, className: string): void {
	const slot = document.createElement('span');
	slot.id = id;
	slot.className = className;
	after.after(slot);
}

function useStockColumns(table: HTMLTableElement, widths: number[]): void {
	const group = document.createElement('colgroup');
	for (const width of widths) {
		const col = document.createElement('col');
		col.style.width = `${width}%`;
		group.append(col);
	}
	for (const row of table.rows) {
		for (const cell of row.cells) {
			cell.removeAttribute('width');
			cell.style.removeProperty('width');
			if (cell.querySelector(':scope > input')) {
				for (const child of Array.from(cell.childNodes)) {
					if (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim()) child.remove();
				}
			}
		}
	}
	table.prepend(group);
	table.classList.add('packaged-stock-columns');
}

function alignStockSchedule(firstField: HTMLInputElement | null, widths: number[]): void {
	const body = firstField?.closest('table');
	const header = body?.previousElementSibling;
	if (!body || !(header instanceof HTMLTableElement)) return;
	const titles = header.rows[header.rows.length - 1];
	if (!titles || titles.cells.length !== widths.length - 1) return;
	titles.insertCell(0);
	for (const row of Array.from(header.rows).slice(0, -1)) {
		if (row.cells.length === 1) row.cells[0].colSpan = widths.length;
	}
	useStockColumns(header, widths);
	useStockColumns(body, widths);
}

/** Place the declaration on page one and align the schedule grids. */
export function prepareStockDeclaration(surface: HTMLElement, code: string, values: Values): void {
	if (code !== '1707v2018' && code !== '1707v2021') return;
	const prefix = `frm${code}:`;
	const atc = values[`${prefix}atc`];
	const signer = surface.querySelector<HTMLInputElement>(
		atc === 'IC110' ? '[id="frm1707:txtPg1Pt4NonIndiv"]' : '[id="frm1707:txtPg1Pt4Indiv"]'
	);
	if (signer) {
		signer.name = `${prefix}signatory`;
		addPrintSlot(signer, `${prefix}designation`, 'packaged-stock-designation');
	}
	const corporationLabel = surface.querySelector('[id="frm1707:txtPg1I3Corp"]')?.closest('tr')?.lastElementChild?.querySelector('span');
	if (corporationLabel) {
		addPrintSlot(corporationLabel, `${prefix}corporationType`, 'packaged-stock-corporation-type');
	}

	const installments = surface.querySelector('[id="frm1707:txtPg2P4Sch1I1SellPrice"]')?.closest('table');
	if (installments) useStockColumns(installments, [62, 38]);
	alignStockSchedule(surface.querySelector('[id="frm1707:txtPg2P4Sch2NameOfCorpStock1"]'), [4, 96]);
	alignStockSchedule(surface.querySelector('[id="frm1707:txtPg2P4Sch2NoOfShares1"]'), [4, 27, 31, 38]);
	alignStockSchedule(surface.querySelector('[id="frm1707:txtPg2P4Sch3Particulars1"]'), [4, 58, 38]);
	const title = surface.querySelector('[data-source-page="2"] .FormHeader1 + .FormHeader2');
	if (title?.textContent) title.textContent = title.textContent.replace('Throughthe', 'Through the');
}

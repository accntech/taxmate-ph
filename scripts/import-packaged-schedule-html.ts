import { getOrThrowWith } from 'effect/Either';
import { identity } from 'effect/Function';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CheerioAPI } from 'cheerio';
import { businessTax, openPackage, parseHtml, unsafeCss } from './import-packaged-source';

type Html = ReturnType<CheerioAPI>;
type SourceParts = [table: Html, headings: Html[], record: Html, totals: Html[], origin: string];
type Layout = { source: string; columns: unknown[]; bands?: unknown[][]; bandSources?: string[] };

const allowedAttributes = new Set(('data-package-header data-package-table data-package-footer ' +
	'data-package-column data-package-row data-package-total data-package-total-field ' +
	'id name class align valign width height cellspacing cellpadding border rowspan colspan ' +
	'size type value style face color bgcolor').split(' '));

function rows($: CheerioAPI, table: Html) {
	return table.find('tr').toArray().filter((node) => $(node).closest('table')[0] === table[0]).map((node) => $(node));
}

function cells(row: Html) {
	return row.children('td, th');
}

function byId($: CheerioAPI, id: string) {
	return $.root().find(`[id="${id}"]`).first();
}

function surrounding($: CheerioAPI, node: Html, selector: string, direction: 'before' | 'after') {
	const elements = $('*').toArray();
	const offset = elements.indexOf(node[0]);
	const siblings = direction === 'before' ? elements.slice(0, offset).reverse() : elements.slice(offset + 1);
	return siblings.map((element) => $(element)).filter((element) => element.is(selector));
}

function literals(expression: string, quote: string) {
	// Discard the record expressions and preserve only markup written as string literals.
	const pattern = new RegExp(quote + String.raw`((?:\\.|[^` + quote + String.raw`\\])*)` + quote, 'g');
	return Array.from(expression.matchAll(pattern), (match) => match[1]).join('').replace(/\\(['"])/g, '$1');
}

function literalRow(js: string, anchor: string, quote = '"') {
	const offset = js.indexOf(anchor);
	if (offset < 0) throw new Error(`Missing source row anchor ${anchor}`);
	const expr = js.slice(offset + anchor.length);
	const start = expr.indexOf(quote + '<tr');
	const end = expr.indexOf('</tr>', start);
	if (start < 0 || end < 0) throw new Error(`Missing literal row for ${anchor}`);
	return parseHtml('<table>' + literals(expr.slice(start, end + 6), quote) + '</table>')('tr').first();
}

function insertCellRow(js: string, tableId: string) {
	const start = js.match(new RegExp(String.raw`tbl = d.getElementById\('` + tableId + String.raw`'\).*?row = tbl.insertRow`, 's'));
	if (!start || start.index === undefined) throw new Error(`Missing insertRow builder for ${tableId}`);
	const block = js.slice(start.index + start[0].length)
		.split('\n\t}', 1)[0].split('tbl = d.getElementById', 1)[0]
		.replace(/^\s*\/\/[^\n]*/gm, '');
	const $ = parseHtml('<tr class="dataRow"></tr>');
	const row = $('tr');
	for (const match of block.matchAll(/row\.insertCell\(\)\.innerHTML\s*=\s*(.*?);[ \t]*(?:\n|$)/gs)) {
		const expression = match[1] === 'data' ? block.match(/var data = (.*?);\n/s)?.[1] : match[1];
		if (!expression) throw new Error(`Missing cell expression for ${tableId}`);
		row.append($('<td>').append(literals(expression, '"')));
	}
	return row;
}

function headerRows($: CheerioAPI, table: Html) {
	return rows($, table).filter((row) => row.text().trim() && !row.find('input:not([type=button]), select, textarea').length);
}

function totalRows($: CheerioAPI, table: Html) {
	return rows($, table).filter((row) => /total|subotal/i.test(row.text()) && row.find('input:not([type=button])').length);
}

function sourceParts(code: string, title: string, selector: string, band: number, $: CheerioAPI, js: string): SourceParts {
	const node = $.root().find(selector).last();
	if (!node.length) throw new Error(`Missing ${selector}`);
	let table = node.closest('table');
	const tables = node.find('table').toArray().map((element) => $(element));
	const id = (name: string) => byId($, name);
	const tableRows = (owner: Html) => rows($, owner);
	const headers = (owner: Html) => headerRows($, owner);
	const totals = (owner: Html) => totalRows($, owner);

	if (['1707', '1800', '1801', '2000'].includes(code)) {
		if (node.is('div')) table = id('tblSched2');
		const bodyId = table.find('tbody[id]').first().attr('id')!;
		const record = literalRow(js, "$('#" + bodyId + "').html(");
		const footer = totals(table);
		const outside = surrounding($, table, 'table', 'after')[0];
		if (outside) footer.push(...totals(outside));
		return [table, headers(table), record, footer, bodyId + '.html'];
	}
	if (['1707A', '1707Av2021'].includes(code)) {
		const prefix = 'tblModalSched' + selector.at(-1);
		return [
			id(prefix + 'Iteration'),
			tableRows(id(prefix + 'Header')),
			literalRow(js, "$('#" + prefix + "Iteration').append(", "'"),
			totals(id(prefix + 'TotalTable')),
			prefix + 'Iteration.append'
		];
	}
	if (selector.startsWith('#Pg2Pt4')) {
		const number = selector.at(-4);
		const prefix = selector.slice(1);
		table = id(prefix + 'Table' + (band ? '2nd' : '1st'));
		const head = tableRows(surrounding($, table, 'table', 'before')[0]);
		const func = js.split('function AddRow_' + prefix + 'Table()')[1].split('\n    }', 1)[0];
		const inner = Array.from(func.matchAll(/^\s*cell(\d).innerHTML\s*=\s*([^\n]+)/gm))
			.filter((match) => number === '3' || (Number(match[1]) > 2) === Boolean(band))
			.map((match) => literals(match[2], "'")).join('');
		const record = parseHtml('<table>' + inner + '</table>')('tr').first();
		const footer = band || number === '3' ? totals(id(prefix.replace('Pop', 'TotalTable'))) : [];
		return [table, head, record, footer, 'AddRow_' + prefix + 'Table'];
	}
	if (['#tblSeller', '#tblBuyer'].includes(selector)) {
		const head = surrounding($, node, 'tr', 'before').find((row) => cells(row).length === 3 && row.text().trim());
		if (!head) throw new Error(`Missing heading for ${selector}`);
		return [table, [head], tableRows(table)[0], [], 'HTA'];
	}
	if (code === '1800v2018' && node.is('input')) {
		const record = node.parents('tr').filter((_, element) => $(element).find('[id="frm1800v2018:txtDoneeTINA"]').length > 0).first();
		return [record.closest('table'), [record.prevAll('tr').first()], record, [], 'HTA'];
	}
	if (code === '1801v2018') {
		const nodeId = node.attr('id')!;
		return [table, headers(table), insertCellRow(js, nodeId), totals(table), nodeId + '.insertRow'];
	}
	if (!code.startsWith('2200')) {
		const externalTotals: Record<string, string> = {
			'1800v2018 #tblSchedA': 'frm1800v2018:schedA:txtTotalPayment1',
			'1800v2018 #tblSchedB2': 'frm1800v2018:schedB2:txtTotal',
			'2000v2018 #tblSched1': 'frm2000:sched1:txtTotalDue1',
			'2000v2018 #tblSched2': 'frm2000:sched2:txtTotalPayment1',
			'2000v2018 #tblSched3': 'frm2000:sched3:txtTotalPayment1',
			'2000v2018 #tblSched4': 'frm2000:sched4:txtTotalRemittance1',
			'2000OTv2018 #tblSched1A1': 'frm2000OT:sched1A:txtFMVTotal'
		};
		const totalId = externalTotals[code + ' ' + selector];
		return [table, headers(table), node.find('tr').first(), totalId ? [id(totalId).closest('tr')] : [], 'HTA'];
	}
	if (selector === '#modalSched1') {
		table = tables[code === '2200S' ? 1 : 0];
		const end = ['2200M', '2200P'].includes(code) ? 5 : code === '2200S' ? 3 : 4;
		const heading = tableRows(table).slice(2, end);
		const footer = totals(tables.at(-1)!);
		if (code === '2200AN') return [id('tempATCListx1'), heading, literalRow(js, 'function dataATCList1('), footer, 'dataATCList1'];
		if (code === '2200M') return [table, heading, tableRows(table)[5], footer, 'HTA'];
		const additional = id('frm' + code + 'additionalSched1');
		return [table, heading, (additional.length ? additional : tables[4]).find('tr').last(), footer, 'HTA'];
	}
	if (['2200Av2020', '2200Tv2020'].includes(code)) {
		table = tables[selector === '#Page2Content' ? 4 : 3];
		// Use the unmerged "Others (specify)" grid for additional records.
		const record = code === '2200Av2020'
			? tableRows(id('frm2200Av2020additionalSched1'))[1]
			: tableRows(id('Page3Content').find('table').eq(3))[24];
		const footer = selector === '#Page3Content' ? [id('frm' + code + ':txtSched1_TotalDue').closest('tr')] : [];
		return [table, tableRows(table).slice(0, 3), record, footer, 'HTA Others (specify)'];
	}
	if (code === '2200ANv2018') {
		if (title.includes('1C')) return [table, [], id('frm2200ANv2018:txtSchedule1C').closest('tr'), [], 'HTA'];
		const totalId = 'frm2200ANv2018:txtBasicExciseTaxDue' + (title.includes('1B') ? 'NonEssentialGoods' : '');
		const entries = tableRows(table);
		return [table, entries.slice(0, 2), entries[2], [id(totalId).closest('tr')], 'HTA'];
	}
	if (code === '2200Cv2018') {
		return [tables[10], [2, 3, 6].map((index) => tableRows(tables[index])[0]), tableRows(tables[10])[0], totals(tables[20]), 'HTA'];
	}
	if (code === '2200Mv2018') {
		if (!band) table = tables[4];
		const entries = tableRows(table);
		return [table, entries.slice(0, 1), entries[2], band ? [id('frm2200M:TotalExciseTaxDue').closest('tr')] : [], 'HTA'];
	}
	if (code === '2200Pv2020') {
		const entries = tableRows(table);
		return [table, entries.slice(0, 1), entries[1], [id('frm2200P:txtSched1TotalTaxDue').closest('tr')], 'HTA'];
	}
	throw new Error(`No schedule extractor for ${code}`);
}

function slotsFor($: CheerioAPI, row: Html, code: string, key: string, band: number, count: number) {
	const direct = cells(row);
	if (['1707v2018', '1707v2021'].includes(code) && key.startsWith('Schedule')) {
		if (!band) return [direct.first().find('span').first(), direct.first().find('input').first(), ...direct.slice(1, count - 1).toArray().map((node) => $(node))];
		return direct.slice(0, count).toArray().map((node) => $(node));
	}
	if (code === '2200ANv2018' && key.includes('1C')) return [direct.last()];
	if (code === '1800v2018' && key.includes('Donees')) {
		return direct.toArray().map((node) => $(node).find('input').first().closest('td'));
	}
	if (['2200Mv2018', '2200Pv2020'].includes(code)) {
		return row.find('td').toArray().map((node) => $(node)).filter((cell) => !cell.find('td').length);
	}
	const slotCells = direct.toArray().map((node) => $(node));
	if (direct.length === count) return slotCells;
	return slotCells.filter((cell) => cell.find('input:not([type=checkbox]):not([type=button]):not([type=hidden]), select, textarea').length);
}

function makeTemplate(code: string, key: string, selector: string, band: number, count: number, $: CheerioAPI, js: string) {
	const [original, headers, record, footers, origin] = sourceParts(code, key, selector, band, $, js);
	if (!record?.length) throw new Error('Missing native record row');
	const nativeBody = origin.startsWith('HTA') ? record.closest('table') : original;
	const row = record.clone();
	const slots = slotsFor($, row, code, key, band, count);
	if (slots.length !== count || slots.some((slot) => !slot.length)) {
		throw new Error(`${slots.length} slots for ${count} columns`);
	}
	for (const [index, slot] of slots.entries()) {
		const holder = slot.is('input') ? slot.wrap('<span></span>').parent() : slot;
		holder.attr('data-package-column', String(index));
	}
	row.attr('data-package-row', '');
	const fragment = $('<template>').attr({
		'data-section': key, 'data-band': String(band), 'data-source-selector': selector, 'data-source-row': origin
	});
	const owners = new Map<Html[number], Html>();
	function addRow(owner: Html, sourceGroup: Html, section: string, marker: string, item: Html) {
		const ownerNode = owner[0];
		if (ownerNode?.type !== 'tag' || !item?.length) throw new Error(`Missing source table or row for ${marker}`);
		let table = owners.get(ownerNode);
		if (!table) {
			table = $('<table>').attr({ ...ownerNode.attribs });
			owners.set(ownerNode, table);
			fragment.append(table);
		}
		table.attr(marker, '');
		let group: Html = table.children(section).first();
		if (!group.length) {
			group = $(`<${section}>`);
			const sourceNode = sourceGroup[0];
			if (sourceNode?.type === 'tag' && sourceGroup.is('tbody, thead, tfoot')) group.attr({ ...sourceNode.attribs });
			table.append(group);
		}
		group.append(item.clone());
	}

	for (const head of headers) addRow(head.closest('table'), head.parent(), 'thead', 'data-package-header', head);
	const sourceGroup = origin.endsWith('.html') ? byId($, origin.split('.')[0]) : record.parent();
	addRow(nativeBody, sourceGroup, 'tbody', 'data-package-table', row);
	for (const foot of footers) addRow(foot.closest('table'), foot.parent(), 'tfoot', 'data-package-footer', foot);

	// Footer controls can live in a separate table and occupy the trailing columns.
	const amounts = fragment.find('tfoot input:not([type=button]):not([type=checkbox]):not([type=hidden])');
	amounts.each((index, element) => {
		const control = $(element);
		const field = control.attr('id') ?? '';
		control.closest('td').attr({
			'data-package-total': String(field === 'frm2000:sched4:txtTotalRemittance1' ? 3 : count - amounts.length + index),
			'data-package-total-field': field
		});
	});
	fragment.find('*').addBack().contents().filter((_, node) => node.type === 'comment').remove();
	fragment.find('script,style,object,iframe,link,img,input[type=button],input[type=checkbox],input[type=hidden]').remove();
	fragment.find('*').each((_, node) => {
		const element = $(node);
		for (const attr of Object.keys(node.attribs)) {
			if (!allowedAttributes.has(attr)) element.removeAttr(attr);
		}
		if (element.attr('size') === '') element.removeAttr('size');
		if (unsafeCss.test(element.attr('style') ?? '')) element.removeAttr('style');
	});
	return $.html(fragment, { xmlMode: false });
}

const pkg = openPackage('scripts/import-packaged-schedule-html.ts');
const base = join(pkg.root, businessTax, 'packaged-data');
const destination = join(pkg.root, businessTax, 'printing', 'packaged-schedule-templates');
const files = new Map<string, string>();
for (const mapping of readdirSync(base).filter((name) => /^packaged-.*-schedules\.json$/.test(name)).sort()) {
	const layoutsByCode: Record<string, Record<string, Layout>> = JSON.parse(readFileSync(join(base, mapping), 'utf8'));
	for (const [code, layouts] of Object.entries(layoutsByCode)) {
		if (!Object.keys(layouts).length) continue;
		const { html, $ } = getOrThrowWith(pkg.parseForm(code), identity);
		const blocks: string[] = [];
		for (const [key, layout] of Object.entries(layouts)) {
			for (const [index, columns] of (layout.bands ?? [layout.columns]).entries()) {
				const selector = layout.bandSources?.[index] ?? layout.source;
				try {
					blocks.push(makeTemplate(code, key, selector, index, columns.length, $, html));
				} catch (error) {
					throw new Error(`${code} ${key} band ${index}: ${(error as Error).message}`, { cause: error });
				}
			}
		}
		files.set(join(destination, code.toLowerCase() + '.html'), blocks.join('\n') + '\n');
		console.log(code, blocks.length);
	}
}
mkdirSync(destination, { recursive: true });
for (const [path, content] of files) writeFileSync(path, content);

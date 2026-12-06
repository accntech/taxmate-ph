import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import type { CheerioAPI } from 'cheerio';
import { businessTax, openPackage, parseHtml, unsafeCss } from './import-packaged-source';

type Html = ReturnType<CheerioAPI>;
type SourcePage = [root: Html, kind: string];

const formRevisions = {
	'corporate-income': '1704',
	'capital-gains': '1706 1707 1707v2018 1707v2021 1707A 1707Av2021',
	'transfer-tax': '1800 1800v2018 1801 1801v2018',
	'documentary-stamp': '2000 2000v2018 2000OT 2000OTv2018',
	excise: '2200A 2200Av2020 2200AN 2200ANv2018 2200Cv2018 2200M 2200Mv2018 2200P 2200Pv2020 2200S 2200T 2200Tv2020'
};
const formArtworkDirs = new Map(Object.entries(formRevisions).flatMap(([category, revisions]) =>
	revisions.split(' ').map((code) => [code, `/forms/${category}/${code.toLowerCase()}/`] as const)
));
const imageExcise = new Set(['2200A', '2200S', '2200T']);
const sharedArtwork: Record<string, string> = {
	'img/bcs_new.png': '/forms/shared/ebirforms-7.9.6.2-bcs-new.png',
	'img/birflog.gif': '/forms/shared/ebirforms-7.9.6.2-birflog.gif',
	'img/header_logo.png': '/forms/shared/ebirforms-7.9.6.2-header-logo.png'
};
const ignoredIds = new Set(('PageFooter hiddenProfile hiddenEnroll SubmitPage GuidelinesPage ebirConfirmOnline ' +
	'ebirEnroll modalImport modalExport printMenu modalRowCounter').split(' '));
const appImages = new Set(['ebirforms_icon.png', 'efps_icon.png']);
const safeTags = new Set(('a b big br caption center col colgroup dd div dl dt em fieldset font h1 h2 h3 h4 hr i ' +
	'img input label legend li ol option p pre s select small span strong sub sup table tbody td textarea tfoot th thead tr u ul').split(' '));
const safeAttrs = new Set(('align alt bgcolor border cellpadding cellspacing checked class color colspan face for height id ' +
	'maxlength name rowspan selected size src style type valign value width').split(' '));
const strippedTags = new Set('script style iframe object embed button link noscript'.split(' '));
const strippedInputs = new Set('button hidden image reset submit file'.split(' '));
const payment = /^(?:part\s+[IVXLC]+\s*[.·—–:-]?\s*)?details\s+of\s+payment$/i;
const paymentEnd = /^(?:Machine Validation|Stamp of Receiving|\*?Note:|(?:I(?:\/We)?|We)\s+declare|Part\s+[IVXLC]+\s*[.·—–:-]|Schedule\s+\d)/i;
const certification = /\bdeclare,?\s+under the penalties of perjury|^Machine Validation/i;
const legacySignature = [
	['Taxpayer/Authorized Agent Signature over Printed Name', 'signatory'],
	['Title/Position of Signatory', 'designation']
];
const signatures: Record<string, string[][]> = {
	'1704': [
		['President/Vice-President/Authorized Representative', 'president'],
		['Treasurer/Asst. Treasurer/Authorized Representative', 'treasurer']
	],
	'1706': legacySignature,
	'1707': legacySignature
};
const fixedAtcInputs: Record<string, string[]> = {
	'1706': ['frm1706:txt4', 'frm1706:txt4C'],
	'1707': ['frm1707:txt4', 'frm1707:txt4C'],
	'1707v2018': ['frm1707:txtPg1I3Indiv', 'frm1707:txtPg1I3Corp'],
	'1707v2021': ['frm1707:txtPg1I3Indiv', 'frm1707:txtPg1I3Corp'],
	'1707Av2021': ['frm1707Av2021:txtI4TCII030', 'frm1707Av2021:txtI4ATCIC110']
};
const fixedMineralRate = /^frm2200M:txtSched1_(?:LocallyExtractedTaxRateE|ImportedTaxRate)[1-8]$/;

function text($: CheerioAPI, node: Html): string {
	return node.contents().toArray().map((child) => {
		if (child.type === 'text') return child.data.trim();
		if (child.type === 'tag') return text($, $(child));
		return '';
	}).filter(Boolean).join(' ');
}

function paymentRows($: CheerioAPI, root: Html) {
	for (const node of root.find('td, th').toArray()) {
		const cell = $(node);
		if (!payment.test(text($, cell))) continue;
		const row = cell.closest('tr');
		if (!row.length) continue;
		row.attr('data-package-payment', '');
		for (const next of row.nextAll('tr').toArray()) {
			const nextRow = $(next);
			if (paymentEnd.test(text($, nextRow))) break;
			// Separate receipt and notice rows in a copy of the source payment table.
			const nested = nextRow.find('tr');
			const footerIndex = nested.toArray().findIndex((child) => paymentEnd.test(text($, $(child))));
			if (footerIndex >= 0) {
				const receipt = nextRow.clone();
				receipt.find('tr').eq(footerIndex).prevAll('tr').remove();
				const footer = nested.eq(footerIndex);
				footer.nextAll('tr').remove();
				footer.remove();
				nextRow.attr('data-package-payment', '').after(receipt);
				break;
			}
			nextRow.attr('data-package-payment', '');
		}
	}
	root.find('tr[data-package-payment] tr[data-package-payment]').removeAttr('data-package-payment');
}

function printLegacyCertification($: CheerioAPI, root: Html) {
	root.find('div.imgClass').each((_, node) => {
		const block = $(node);
		const artwork = block.find('img[id="frm1704:jurat"]').first();
		if (!artwork.length && !certification.test(text($, block))) return;
		const style = (block.attr('style') ?? '').split(';').map((rule) => rule.trim())
			.filter((rule) => rule && !/^(?:display|width)\s*:/i.test(rule)).join('; ');
		if (style) block.attr('style', style);
		else block.removeAttr('style');
		block.children('table').first().attr('width', '100%');
		artwork.attr('alt', 'Part III - Details of Payment');
	});
}

function signatureFields($: CheerioAPI, root: Html, code: string) {
	for (const [caption, field] of signatures[code] ?? []) {
		const cell = root.find('td').toArray().map((node) => $(node))
			.find((candidate) => !candidate.find('td').length && text($, candidate).includes(caption));
		cell?.prepend($('<span>').attr({ id: `frm${code}:${field}`, class: 'packaged-signatory' }));
	}
}

function sourcePages($: CheerioAPI, code: string): SourcePage[] {
	if (imageExcise.has(code)) return [[$('#PrintMainContent').first(), 'image'], [$('#PrintmodalSched1').first(), 'image-schedule']];
	if (code === '1707A') return [[$('#Print1Content').first(), 'image']];
	const selectors = code === '2200ANv2018' ? ['#Page1', '#Page2'] : ['#Page1Content', '#Page2Content', '#Page3Content'];
	const main: SourcePage[] = selectors.map((selector) => [$(selector).first(), 'form']);
	const named = main.filter(([page]) => page.length);
	if (named.length) return named;
	return [
		[$('#formPaper').first(), 'form'],
		...$('div').toArray().map((node) => $(node)).filter((node) =>
			(node.attr('class') ?? '').split(/\s+/).some((name) => name.startsWith('printSignFooterClass')))
			.map((node): SourcePage => [node, 'schedule'])
	];
}

function normalizePrintMetadata($: CheerioAPI, root: Html, code: string) {
	for (const id of fixedAtcInputs[code] ?? []) {
		root.find(`input[id="${id}"]`).each((_, node) => {
			const field = $(node).attr('data-package-static', '');
			const size = field.attr('size');
			if (size) field.attr('size', String(Math.max(Number(size), (field.attr('value') ?? '').length + 1)));
		});
	}
	if (code === '2200Mv2018') {
		root.find('input').filter((_, node) => fixedMineralRate.test($(node).attr('id') ?? '')).attr('data-package-static', '');
	}
	if (code === '1707Av2021') {
		const rate = root.find('[id="frm1707Av2021:txtI16ApplicableTaxRate"]')[0];
		const unit = rate?.next;
		// TaxMate's formatted rate already includes its unit.
		if (unit?.type === 'text' && unit.data.trim() === '%') $(unit).remove();
	}
	if (code === '2000') root.find('[id="checkATC"]').first().closest('tr').remove();
	if (code === '2000OT') {
		// Stale source penalty names collide with Schedule 1 print bindings.
		root.find('input[id="frm2000OT:txtSched1B"], input[id="frm2000OT:txtSched1C"]').each((_, node) => {
			$(node).attr('name', $(node).attr('id')!);
		});
	}
	if (code === '2000OTv2018' && root.attr('id') === 'Page2Content') {
		const label = root.find('*').addBack().contents().toArray().find((node) => node.type === 'text' && node.data === 'Page 1');
		if (label) $(label).replaceWith('Page 2');
	}
	if (code === '2200Cv2018') root.find('select[id^="frm2200C:txtPg1Pt1I11"] + option[value="00"]').remove();
	if (code === '2200Av2020' && root.attr('id') === 'Page3Content') {
		// Older libxml2 closes the source guideline lists before their nested lists.
		root.find('ul.indent + ol.indent[style^="list-style-type:"]').each((_, node) => {
			const ordered = $(node);
			ordered.prev('ul').append(ordered);
		});
	}
	if (code === '2200ANv2018') {
		const tin = root.find('[id="frm2200ANv2018:txtPage2TIN"]').first();
		// The HTA joins the profile segments into its display field at runtime.
		for (const [index, length] of [3, 3, 3, 5].entries()) {
			if (index) tin.before('-');
			tin.before($('<input>').attr({
				id: `frm2200ANv2018:txtPage2TIN${index + 1}`, maxlength: String(length), size: String(length), type: 'text'
			}));
		}
		tin.remove();
	}
}

function sanitize($: CheerioAPI, root: Html, code: string) {
	root.find('*').addBack().contents().filter((_, node) => node.type === 'comment').remove();
	for (const element of root.find('*').toArray()) {
		const node = $(element);
		if (!node.parents().toArray().some((parent) => parent === root[0])) continue;
		const identifier = node.attr('id') ?? '';
		const inputAction = element.name === 'input' && strippedInputs.has((node.attr('type') ?? '').toLowerCase());
		if (strippedTags.has(element.name) || inputAction || ignoredIds.has(identifier) ||
			node.hasClass('printButtonClass') || /^Page[1-3](?:Content)?$/.test(identifier)) {
			node.remove();
			continue;
		}
		if (!safeTags.has(element.name)) {
			node.replaceWith(node.contents());
			continue;
		}
		if (element.name === 'a') element.name = 'span';
		for (const attr of Object.keys(element.attribs)) {
			if (!safeAttrs.has(attr)) node.removeAttr(attr);
		}
		const style = node.attr('style');
		if (style) node.attr('style', style.split(';').filter((rule) => !unsafeCss.test(rule))
			.map((rule) => rule.trim()).filter(Boolean).join('; '));
		if (element.name !== 'img') continue;
		const url = (node.attr('src') ?? '').replaceAll('\\', '/');
		if (!url.startsWith('../img/') || appImages.has(basename(url))) {
			node.remove();
			continue;
		}
		node.attr('src', importArtwork(url, code));
		if (node.attr('alt') === undefined) node.attr('alt', '');
	}
	printLegacyCertification($, root);
	if (code === '2200Mv2018') {
		// Keep the source controls written directly under a row in that row.
		root.find('tr > input').wrap('<td></td>');
		const other = root.find('[id="sched1ATC"]').first();
		if (other.length) {
			const row = other.closest('tr');
			const container = row.closest('table').parents('table').first();
			row.append(container.children('td').slice(1));
		}
	}
	paymentRows($, root);
	signatureFields($, root, code);
	normalizePrintMetadata($, root, code);
	if (code === '2000') {
		root.find('input[id="frm2000:optSection:_2"]:not([value])').attr({ id: 'frm2000:optSection:_3', value: 'C' });
	}
}

function importArtwork(url: string, code: string) {
	let sourcePath = join(pkg.source, url.slice(3));
	if (relative(join(pkg.source, 'img'), sourcePath).split(sep).includes('..')) {
		throw new Error(`${code}: artwork escapes the package image directory: ${url}`);
	}
	if (!existsSync(sourcePath)) {
		const directory = dirname(sourcePath);
		const matches = readdirSync(directory).filter((name) => name.toLowerCase() === basename(sourcePath).toLowerCase());
		if (matches.length !== 1) throw new Error(`${code}: no verified artwork for ${url}`);
		sourcePath = join(directory, matches[0]);
	}
	const relativePath = relative(pkg.source, sourcePath).split(sep).join('/');
	const filename = relativePath.split('/').slice(1).join('-').toLowerCase().replace(/[^a-z0-9.]+/g, '-');
	const destination = sharedArtwork[relativePath] ?? formArtworkDirs.get(code) + filename;
	const previous = artwork.get(destination);
	if (previous && previous !== relativePath) throw new Error(`Artwork name collision at ${destination}`);
	const target = join(pkg.root, 'static' + destination);
	if (!files.has(target)) files.set(target, pkg.readVerified(sourcePath));
	artwork.set(destination, relativePath);
	return destination;
}

const pkg = openPackage('scripts/import-packaged-tax-templates.ts');
const registry = join(pkg.root, 'src/lib/printing/legacy-print-artwork-paths.json');
const revisionPrefixes = Array.from(formArtworkDirs.values());
const sharedPaths = new Set(Object.values(sharedArtwork));
const artwork = new Map(Object.entries<string>(JSON.parse(readFileSync(registry, 'utf8'))).filter(([key]) =>
	!revisionPrefixes.some((prefix) => key.startsWith(prefix)) && !sharedPaths.has(key)));
const files = new Map<string, Buffer | string>();

for (const code of formArtworkDirs.keys()) {
	const { html, provenance } = pkg.form(code);
	const $ = parseHtml(html);
	const document = $('<div>');
	const pages = sourcePages($, code);
	for (const [index, [original, kind]] of pages.entries()) {
		if (!original.length) throw new Error(`${code}: missing page ${index + 1}`);
		const root = original.clone();
		sanitize($, root, code);
		const page = $('<section>').attr({
			class: 'withholding-print-page-content packaged-print-page',
			'data-source-page': String(index + 1), 'data-package-page': kind
		});
		const paper = $('<div>').attr('id', 'formPaper');
		const originalId = root.attr('id');
		if (root[0]?.type === 'tag' && !root.is('table') && originalId) {
			for (const attr of Object.keys(root[0].attribs)) root.removeAttr(attr);
			root.attr('data-package-root', originalId);
		}
		if (kind.startsWith('image')) {
			const imageStyle = root.find('img').first().attr('style') ?? '';
			const left = imageStyle.match(/left:\s*(-?\d+)px/);
			const top = imageStyle.match(/top:\s*(-?\d+)px/);
			root.attr({
				style: `left: ${left ? -Number(left[1]) : 0}px; top: ${top ? -Number(top[1]) : 0}px`,
				class: 'packaged-image-coordinate-layer'
			});
		}
		paper.append(originalId === 'formPaper' ? root.contents() : root);
		document.append(page.append(paper));
	}
	const target = join(pkg.root, businessTax, 'printing', 'packaged-print-templates', code.toLowerCase() + '.html');
	files.set(target, provenance + '\n' + $.html(document.contents(), { xmlMode: false }) + '\n');
	console.log(code, pages.length, 'sheets');
}
const sortedArtwork = Object.fromEntries(Array.from(artwork).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
files.set(registry, JSON.stringify(sortedArtwork, null, 2) + '\n');
for (const [path, content] of files) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, content);
}

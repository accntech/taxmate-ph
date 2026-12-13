import { compactProfile } from './real-property-compact';
import type { PrintPaperSize } from '#lib/printing/profiles.ts';

// July 1999 ENCS, page 1, items 1–42. https://lawphil.net/administ/bir/frms/income/1706.pdf
// Coordinates are print CSS pixels, measured from the outer frame. Legal and Long
// share a width. Letter and A4 need their own tracks because type and controls round
// differently at each zoom. Captions use baselines, fields use their top left corner.
type Track = [wide: number, letter: number, a4: number];
type Position = Track | number;
type Face = 'caption' | 'item' | 'value' | 'heading' | 'title' | 'number' | 'option' | 'terms' | 'termNumber' | 'oath' | 'detail';

export function realPropertyPaper(size: PrintPaperSize, values: Record<string, string>) {
	const track = size === 'letter' ? 1 : size === 'a4' ? 2 : 0;
	const pick = (value: Position) => typeof value === 'number' ? value : value[track];
	// Nominal scale after the report builder has fitted the 1002 × 1402 canvas.
	const compact = compactProfile(size, values);
	const scale = compact?.scale ?? pick([0.7208622754, 0.6282310984, 0.6862988756]);
	const px = (value: Position) => (pick(value) / scale) + 'px';
	const inset = pick([2, 1, 2]);
	const width = compact?.width ?? pick([722, 629.54, 688]);
	const page = document.createElement('article');
	page.className = 'withholding-print-page-content packaged-print-page property-return';
	page.dataset.packagePage = 'form';
	page.dataset.sourcePage = '1';
	const paper = document.createElement('div');
	paper.id = 'formPaper';
	if (compact) {
		page.dataset.propertyScale = String(scale);
		paper.style.setProperty('--property-source-height', compact.sourceHeight + 'px');
	}
	page.append(paper);
	const sheet = document.createElement('div');
	sheet.id = 'mainContent';
	paper.append(sheet);
	let offset = 0;
	function place<T extends HTMLElement>(node: T, x: Position, y: Position, w?: Position, h?: Position) {
		node.style.position = 'absolute';
		node.style.left = px(pick(x) - inset + (node.tagName === 'SPAN' ? 0 : compact?.boxOffset ?? 0));
		node.style.top = px(pick(y) - inset + offset);
		if (w !== undefined) node.style.width = px(w);
		if (h !== undefined) node.style.height = px(h);
		sheet.append(node);
		return node;
	}

	// Zero-height line boxes still have a font-specific baseline.
	const rise: Record<Face, Position> = {
		caption: 2, detail: 2, heading: [3, 2, 3], item: [3, 2, 3], oath: [3, 2, 3],
		title: [8, 7, 7], number: [8, 7, 7], option: 3, terms: [2, 2, 3],
		termNumber: 3, value: [3, 2, 2]
	};

	// Chromium lays out text in 1/64 px increments. Keep finer offsets for inline word spacing.
	let labelIndex = 0;
	function caption(text: string, x: Position, y: Position, face: Face = 'caption', key?: string) {
		const node = document.createElement('span');
		node.textContent = text;
		node.className = 'property-' + face;
		const anchor = compact?.label(key ?? String(labelIndex++));
		const baseline = anchor ? anchor[1] : pick(y);
		const adjustment = Math.round(baseline * 64) / 64 - Math.round(baseline);
		const start = anchor ? anchor[0] : pick(x);
		const snapped = Math.round(start * 64) / 64;
		const correction = Math.round(start * 100) / 100 === start ? 0 : start - snapped;
		if (adjustment || correction) node.style.transform = 'translate(' + px(correction) + ', ' + px(adjustment) + ')';
		return place(node, snapped + (compact?.textOffset ?? pick([0.359375, -0.046875, -0.21875])) + 0.008, Math.round(baseline) - pick(rise[face]));
	}
	function item(number: string, x: Position, y: Position) {
		caption(number, x, y, 'item');
	}
	let rowIndex = 0;
	function row(y: Track, end: Track, columns: Track[] = [], part = false) {
		const band = compact?.rows[rowIndex++];
		const top = band ? band[0] : pick(y);
		const bottom = compact ? compact.rows[rowIndex][0] : pick(end);
		const dividers = band ? band.slice(1) : columns.map(pick);
		// Paint the next row over the ends of the preceding vertical rules.
		place(document.createElement('div'), inset, top, width - 2 * inset, 1).className = 'property-row';
		// At fractional row boundaries the section and cell backgrounds both
		// cover the previous divider. Keep their coverage at each paper scale.
		const joint = [[110, 166, 190, 476], [191], [133, 203, 347]][track];
		if (compact?.splitJoint === top) {
			// Item 21 on signed Letter returns has separate backgrounds on
			// each side of the divider where the transaction columns start.
			const middle = dividers[0];
			place(document.createElement('div'), inset, top, middle - inset, 1).className = 'property-row';
			place(document.createElement('div'), middle, top, width - inset - middle, 1).className = 'property-row';
		} else if ((compact?.joints ?? joint).includes(top)) {
			place(document.createElement('div'), inset, top, width - 2 * inset, 1).className = 'property-row';
		}
		let from = inset;
		for (const to of [...dividers.map(x => x + 1), width - inset]) {
			const rule = place(document.createElement('div'), from, top, to - from, 1);
			rule.className = part ? 'tblFormTdPart' : 'tblFormTd';
			if (to < width - inset) {
				place(document.createElement('div'), to - 1, top, 1, bottom - top).className = 'property-divider';
			}
			from = to;
		}
	}
	// An empty RDO cell gives space back to the opposite TIN. Keep each
	// segmented box on the same pixel grid as its district and column divider.
	const sellerDistrict = Boolean(values['frm1706:rdo']);
	const buyerDistrict = Boolean(values['frm1706:buyerRdo']);
	const singleDistrict = sellerDistrict !== buyerDistrict;
	const buyerShift = singleDistrict ? pick(sellerDistrict ? [1.765625, 1.546875, 1.6875] : [-1.765625, -1.53125, -1.6875]) : 0;
	const buyerBox = (normal: Track, seller: Track, buyer: Track) => !singleDistrict ? normal : sellerDistrict ? seller : buyer;

	// Retain fractional text insets inside the snapped control borders.
	const amountInset: Track = [0.22, 0.17, -0.015];
	const fieldInsets: Record<string, [Track, Track?]> = {
		txtDateMonth: [[0.59, 0.14, -0.58], [1, 1, 1]],
		txtDateDay: [[-0.14, -0.27, -0.56], [1, 1, 1]],
		txtDateYear: [[0.19, 0.33, -0.58], [1, 1, 1]],
		txtSelling: [[0, 0.17, 0.047]],
		txtCost: [[0, 0.17, 0.047]],
		txtMortgage: [[0, 0.17, 0.047], [0, 0, 1]],
		txtTotalP: [[0, 0.17, 0.047], [0, 1, 0]],
		txtAmount: [[0, 0.17, 0.047], [1, 1, 0]],
		txtTotalN: [[0, 0.17, 0.032], [0, 0, 1]],
		txtDateMonthI: [[0, 0.156, 0.032], [1, 0, 1]],
		txtDateDayI: [[0.594, 0.016, -0.656], [1, 0, 1]],
		txtDateYearI: [[0.172, -0.11, -0.39], [1, 0, 1]],
		txtSheets: [[0.17, 0.42, -0.52]],
		txt4: [[0.24, 0.41, -0.5], [0, 1, 0]],
		txt4C: [[0.24, 0.41, -0.5], [0, 1, 1]],
		txtTIN1: [[0.41, 0.06, 0.04]], txtTIN2: [[-0.12, -0.14, 0.25]], txtTIN3: [[0.38, -0.36, -0.53]],
		txtBranchCode: [[0.86, 0.41, -0.35]],
		txtTINB1: [[0.45, -0.38, -0.25]], txtTINB2: [[-0.08, 0.42, -0.03]], txtTINB3: [[0.42, 0.2, 0.17]],
		txtBranchCodeB: [[-0.11, -0.02, -0.63]],
		txtSellerName: [[0.016, -0.28, 0.17], [0, 1, 0]],
		txtSellerAddress: [[0.016, -0.28, 0.17], [0, 1, 1]],
		txtSellerRAddress: [[0.016, -0.28, 0.17], [1, 0, 0]],
		txtBuyerName: [[0.66, -0.05, -0.52], [0, 1, 0]],
		txtBuyerAddress: [[0.66, -0.05, -0.52], [0, 1, 1]],
		txtLocation: [[0.66, -0.03, -0.52], [1, 0, 0]],
		txtTCT: [[0.11, -0.28, 0.26]], txtArea: [[0.48, -0.52, -0.58]],
		txtTaxDC: [[0.56, -0.45, -0.71]], txtOthers: [[0.05, 0.14, -0.69]],
		txtFMVLand: [[0.08, -0.44, -0.7], [1, 1, 0]], txtFMVZonal: [[0.76, 0.14, -0.15], [1, 1, 0]],
		txtFMVImprovements: [[0.08, -0.44, -0.7], [0, 0, 1]], txtFMVBIR: [[0.76, 0.14, -0.15], [0, 0, 1]],
		txtGross: [[0.14, -0.015, -0.39], [0, 0, 1]], txtBid: [[0.41, 0, -0.06], [0, 0, 1]],
		txtFMVLI: [[0.14, -0.015, -0.39]], txtInstallment: [[0.41, 0, -0.06], [0, 1, 1]],
		txtOthers30E: [[0.14, -0.015, -0.39]], txtOthers30F: [[0.28, -0.05, -0.33]],
		txtTax: [amountInset, [1, 0, 0]], txtRate: [amountInset, [0, 1, 0]], txtLess: [amountInset, [0, 1, 1]],
		txtTotal: [amountInset, [0, 0, 1]], txtSurcharge: [[0, 0.14, -0.43]],
		txtInterest: [[0.83, -0.41, -0.36]], txtCompromise: [[0.45, 0.17, 0.28]]
	};
	function field(key: string, x: Track, y: Track, w: Track, h: Track = [13, 12, 12], kind = '') {
		const geometry = compact?.field(key);
		const input = geometry
			? place(document.createElement('input'), geometry[0], geometry[1], geometry[2], geometry[3])
			: place(document.createElement('input'), x, y, w, h);
		const align = fieldInsets[key] ?? (kind.startsWith('total') ? [amountInset] : undefined);
		if (geometry) {
			const [, , , , shift, down, extra] = geometry;
			input.style.paddingLeft = px(2 * scale + shift);
			input.style.paddingRight = px(2 * scale - shift + extra);
			if (down) input.style.paddingTop = px(down);
		} else if (align) {
			const [shift, baseline] = align;
			const move = pick(shift);
			// Narrow branch cells and the free-text note can trigger automatic font fitting.
			const extra = key === 'txtBranchCode' ? pick([0.14, 0.5, 0.28])
				: key === 'txtBranchCodeB' ? pick(buyerBox([-0.86, 0.5, -0.72], [0.14, -0.5, 0.28], [0.14, 0.5, 0.28]))
				: key === 'txtOthers' ? pick([0.13, 0, -0.75]) : 0;
			input.style.paddingLeft = px(2 * scale + move);
			input.style.paddingRight = px(2 * scale - move + extra);
			if (baseline && pick(baseline)) input.style.paddingTop = px(1.1);
		}
		input.type = 'text';
		input.id = 'frm1706:' + key;
		input.className = kind;
		if (kind === 'basis') input.defaultValue = '0.00';
		return input;
	}
	function radio(key: string, x: Track, y: Track) {
		const point = compact?.control(key);
		const holder = place(document.createElement('div'), point?.[0] ?? x, point?.[1] ?? (pick(y) - pick([1, 1, 0])));
		const input = document.createElement('input');
		input.type = 'radio';
		input.id = 'frm1706:' + key;
		// Item 4 shares a group name with the first field alias in the current report.
		if (key === 'opt4' || key === 'opt4C') input.name = 'frm1706:opt4';
		holder.append(input);
	}
	function answer(group: string, x1: Track, x2: Track, y: Track, yes: Track, no: Track, baseline: Track, face: Face = 'option') {
		radio(group + ':_1', x1, y);
		radio(group + ':_2', x2, y);
		caption('Yes', yes, baseline, face);
		caption('No', no, baseline, face);
	}

	// Masthead and transaction details
	const seal = compact
		? place(document.createElement('img'), compact.seal[0], compact.seal[1], compact.seal[2], compact.seal[3])
		: place(document.createElement('img'), [13, 11, 13], [6, 5, 6], [37, 32, 35], [36, 30, 33]);
	seal.src = '/forms/shared/ebirforms-7.9.6.2-birflog.gif';
	seal.alt = 'Bureau of Internal Revenue';
	const agency: Track = [60.75, 52.55, 58.48];
	caption('Republika ng Pilipinas', agency, [18, 15, 17]);
	caption('Kagawaran ng Pananalapi', agency, [28, 24, 26]);
	caption('Kawanihan ng Rentas Internas', agency, [38, 33, 35]);
	caption('Capital Gains Tax Return', [258.77, 225.86, 246.88], [33, 28, 31], 'title');
	const revision: Track = [615.42, 537.45, 586.38];
	caption('BIR Form No.', revision, [10, 8, 9]);
	caption('1706', revision, [33, 28, 31], 'number');
	caption('July 1999 (ENCS)', revision, [47, 40, 44]);
	const edge: Track = [1.64, 1.05, 2.22];
	caption('For Onerous Transfer of Real Property Classified as', edge, [57, 49, 53]);
	caption('Capital Asset (both Taxable and Exempt)', edge, [67, 58, 62]);
	const partOne: Track = [110, 96, 103];
	row([69, 60, 64], partOne, [[198, 172, 189], [374, 325, 357], [541, 471, 516]]);
	item('1', [4.9626, 3.939, 5.3689], [82, 71, 76]);
	caption('Date of Transaction (MM/DD/YYYY)', [13.16, 11.08, 13.16], [82, 71, 76]);
	const date: Track = [90, 78, 84];
	field('txtDateMonth', [2, 2, 3], date, [18, 15, 17], undefined, 'date-part');
	field('txtDateDay', [23, 19, 22], date, [18, 16, 17], undefined, 'date-part');
	field('txtDateYear', [43, 37, 41], date, [26, 23, 25], undefined, 'date-part');
	const top: Track = [78, 68, 73];
	const topLabel: Track = [78, 68, 72];
	item('2', [201.4783, 175.1265, 192.60324], top);
	caption('Amended Return?', [219.88, 191.16, 210.13], topLabel);
	answer('j_id217', [234, 204, 224], [271, 235, 259], [85, 75, 80],
		[245.78, 213.75, 234.8], [282.23, 245.5, 269.5], [91, 80, 85.63], 'value');
	item('3', [377.1814, 328.2515, 360.0095], top);
	caption('No. of Sheets Attached?', [392.92, 341.95, 374.98], topLabel);
	field('txtSheets', [393, 342, 375], [80, 70, 75], [26, 23, 25]);
	item('4', [544.1814, 473.7827, 519.1345], top);
	caption('ATC', [552, 480.59, 526.58], topLabel);
	for (const individual of [true, false]) {
		const atc = field(individual ? 'txt4' : 'txt4C', [568, 494, 542], individual ? [80, 70, 76] : [96, 83, 90],
			[35, 32, 32], individual ? [14, 12, 12] : [13, 12, 12], 'fixed');
		atc.dataset.packageStatic = '';
		atc.defaultValue = individual ? 'II420' : 'IC420';
		caption(individual ? 'Individual' : 'Corporation', [604.7504, 527.6823, 576.3278], individual ? [90, 79, 84] : [105, 92, 99]);
		// Preserve the existing print mapping pending review of item 4.
		radio(individual ? 'opt4' : 'opt4C', [648, 565, 618], individual ? [84, 73, 78] : [99, 86, 93]);
	}

	// Part I, seller and buyer identification
	const tinRow: Track = [127, 111, 119];
	const middle: Track = [360, 314, 344];
	const left: Track = [4.2439, 3.314, 4.697];
	const right: Track = [363.8845, 317.5483, 347.0251];
	const label: Track = [17.28, 14.67, 17.11];
	const part: Track = [8.86, 7.33, 9.09];
	row(partOne, tinRow, [], true);
	item('Part I', part, [122, 106, 115]);
	caption('Background Information', [214.5, 186.58, 204.88], [122, 106, 115], 'heading');
	row(tinRow, [141, 124, 133], [
		singleDistrict ? [237, 207, 226] : sellerDistrict ? [236, 205, 225] : [238, 208, 227],
		buyerBox(middle, [362, 316, 345], [359, 313, 342]),
		buyerDistrict ? singleDistrict ? [595, 519, 567] : [595, 520, 567] : [598, 522, 570]
	]);
	const identity: Track = [137, 120, 130];
	item('5', left, identity);
	item('7', pick([sellerDistrict || singleDistrict ? 363.8845 : 363.8689, 317.5327, 347.0095]) + buyerShift, identity);
	caption('TIN Seller', [14.61, 12.34, 14.56], [137.72, 120.63, 128.67]);
	caption('TIN Buyer', pick([374.25, 326.5625, 356.875]) + buyerShift, [137.72, 120.63, 128.67]);
	const tin: Track = [128, 112, 120];
	const segment: Track = [13, 12, 13];
	field('txtTIN1', [51, 44, 49], tin, [26, 24, 25], segment);
	field('txtTIN2', [80, 70, 76], tin, [25, 23, 25], segment);
	field('txtTIN3', [108, 96, 104], tin, [26, 23, 24], segment);
	const branchTop: Track = [129, 113, 121];
	const branchHeight: Track = [12, 10, 11];
	const sellerBranch = (values['frm1706:branch'] ?? '').length > 4;
	const buyerBranch = (values['frm1706:buyerTin'] ?? '').replace(/\D/g, '').length > 13;
	field('txtBranchCode', [136, 121, 131], sellerBranch ? branchTop : tin, [26, 24, 25], sellerBranch ? branchHeight : segment);
	// Each segment has its own rounded width and padding at print zoom.
	const buyerCells: [string, Track, Track, Track, Track, Track, Track, Track, Track][] = [
		// field, normal x/width, seller-only x/width/inset, buyer-only x/width/inset
		['txtTINB1', [411, 359, 392], [26, 23, 25], [413, 360, 394], [26, 24, 24], [0.20, 0.167, -0.5625], [409, 357, 390], [26, 24, 25], [0.67, 0.106, 0.078]],
		['txtTINB2', [440, 384, 419], [25, 24, 25], [441, 386, 421], [26, 24, 25], [0.686, -0.049, -0.343], [438, 383, 417], [26, 23, 25], [0.17, -0.111, 0.267]],
		['txtTINB3', [468, 410, 446], [26, 24, 25], [470, 412, 448], [26, 23, 25], [0.186, -0.269, -0.158], [466, 409, 445], [26, 23, 24], [0.64, -0.347, -0.518]],
		['txtBranchCodeB', [497, 436, 474], [25, 24, 24], [498, 438, 475], [26, 23, 25], [0.656, -0.489, 0.058], [495, 434, 472], [26, 24, 25], [0.14, 0.434, -0.333]]
	];
	for (const [key, x, w, sx, sw, sp, bx, bw, bp] of buyerCells) {
		const branch = key === 'txtBranchCodeB' && buyerBranch;
		if (singleDistrict) fieldInsets[key] = [sellerDistrict ? sp : bp];
		field(key, buyerBox(x, sx, bx), branch ? branchTop : tin, buyerBox(w, sw, bw), branch ? branchHeight : segment);
	}
	const rdo: Track = [136, 119, 128];
	item('6', singleDistrict ? [240.603271484375, 209.892, 229.65] : sellerDistrict ? [239.2595, 208.7202, 228.3689] : [241.89, 211, 230.87], rdo);
	caption('RDO Code', singleDistrict ? [248.422, 216.703, 237.094] : sellerDistrict ? [247.08, 215.53, 235.81] : [249.7, 217.81, 238.31], rdo);
	caption('', singleDistrict ? [285.641, 249.172, 272.5625] : [284.3, 248, 271.28], rdo, 'value', 'rdoSelect').id = 'rdoSelect';
	item('8', buyerBox(buyerDistrict ? [598.9001, 522.939, 570.6814] : [601.51, 525.22, 573.18], [602.01, 525.658, 573.65], [598.478, 522.58, 570.275]), rdo);
	caption('RDO Code', buyerBox(buyerDistrict ? [606.72, 529.75, 578.13] : [609.33, 532.03, 580.63], [609.828, 532.469, 581.094], [606.297, 529.391, 577.719]), rdo);
	caption('', singleDistrict ? [643.516, 561.859, 613.188] : [643.94, 562.22, 613.59], rdo, 'value', 'rdoSelect2').id = 'rdoSelect2';
	const partyRows: [Track, Track, Track, Track, string, string, string, string][] = [
		[[141, 124, 133], [150, 132, 142], [152, 134, 144], [14, 12, 12], "Seller's Name (et al)", "Buyer's Name (et al)", 'txtSellerName', 'txtBuyerName'],
		[[166, 146, 156], [175, 154, 165], [177, 156, 167], [13, 12, 12], "Seller's Registered Address", "Buyer's Registered Address", 'txtSellerAddress', 'txtBuyerAddress'],
		[[190, 168, 179], [199, 176, 188], [201, 178, 190], [13, 13, 13], "Seller's Residence Address (For Individual)", 'Location of Property', 'txtSellerRAddress', 'txtLocation']
	];
	partyRows.forEach(([start, base, entry, h, seller, buyer, sellerId, buyerId], i) => {
		row(start, partyRows[i + 1]?.[0] ?? [214, 191, 203], i === 2 ? [middle, [648, 565, 617]] : [middle]);
		item(String(9 + 2 * i), left, base);
		caption(seller, i === 0 ? [14.61, 12.34, 14.56] : i === 1 ? [16.77, 14.22, 16.61] : label, i ? base : [150, 132, 141]);
		field(sellerId, [20, 17, 19], entry, [312, 287, 296], h);
		item(String(10 + 2 * i), i === 2 ? [363.8845, 317.564, 347.0252] : right, base);
		caption(buyer, [376.92, i === 2 ? 328.92 : 328.91, 359.44], i ? base : [150, 132, 141]);
		field(buyerId, [379, 331, 362], entry, i === 2 ? [247, 228, 234] : [312, 287, 295], h);
	});
	item('14A', [651.197, 568.5483, 620.4783], [199, 176, 188]);
	caption('RDO Code', [670.66, 585.48, 639], [199, 176, 188]);
	caption('', [666.61, 581.98, 635.16], [209, 185, 197], 'value', 'rdoSelect3').id = 'rdoSelect3';

	// Property and relief, items 15–20
	const question: Track = [4.05, 3.14, 4.52];
	const prompt: Track = [17.08, 14.48, 16.92];
	row([214, 191, 203], [258, 229, 245]);
	item('15', question, [223, 199, 212]);
	caption('Classification of Property', prompt, [223, 199, 212]);
	const property: [Track, Track, string, string][] = [
		[[11, 9, 11], [24.9406, 21.3668, 24.4164], 'Residential', 'Agricultural'],
		[[80, 69, 76], [93.925, 81.5543, 90.1039], 'Commercial', 'Industrial'],
		[[150, 131, 144], [164.4719, 143.0855, 157.2602], 'Condominium Residential', 'Condominium Commercial']
	];
	property.forEach(([control, text, first, second], i) => {
		radio('j_id391:_' + (2 * i + 1), control, [232, 207, 220]);
		caption(first, text, [238, 212, 226], 'option');
		radio('j_id391:_' + (2 * i + 2), control, [245, 218, 232]);
		caption(second, text, [250, 223, 238], 'option');
	});
	caption('Others (Specify)', [285.9062, 249.0371, 272.8788], [238, 212, 226], 'option');
	radio('j_id391:_8', [358, 312, 341], [232, 207, 220]);
	field('classificationNote', [372, 324, 355], [229, 204, 217], [139, 128, 131], segment);
	row([258, 229, 245], [282, 252, 268]);
	item('16', left, [267, 237, 254]);
	caption('Brief Description of the Property', label, [267, 237, 253]);
	const description: Track = [278, 248, 264];
	const deed = (text: string, key: string, x: Track, entry: Track, w: Track) => {
		caption(text, x, description);
		field(key, entry, [269, 239, 256], w, [13, 13, 12]);
	};
	deed('TCT/OCT/CCT No.', 'txtTCT', [19.66, 16.75, 19.38], [83, 72, 79], [96, 87, 91]);
	deed('Area Sold (sq. m)', 'txtArea', [182.2129, 162.4087, 173.6208], [240, 213, 229], [96, 88, 91]);
	deed('Tax Dec. No.', 'txtTaxDC', [339.9801, 303.8917, 323.3129], [383, 342, 365], [117, 107, 110]);
	deed('Others', 'txtOthers', [504.0789, 452.5833, 479.0306], [528, 473, 502], [117, 108, 110]);
	row([282, 252, 268], [302, 269, 287]);
	item('17', question, [296, 263, 281]);
	caption('Is the Property being sold your principal residence? (For individual sellers only)', prompt, [296, 263, 281]);
	answer('j_id392', [456, 398, 435], [490, 427, 467], [289, 258, 275],
		[467.81, 408.06, 445.94], [501.55, 437.48, 478.08], [295, 263, 280]);
	row([302, 269, 287], [322, 287, 307]);
	item('18', question, [315, 281, 300]);
	caption('Do you intend to construct or acquire a new principal residence within 18 months from the date of disposition/sale? (For Individuals)', prompt, [315, 281, 300]);
	answer('j_id393', [474, 413, 452], [508, 442, 484], [309, 275, 294],
		[485.3, 422.56, 462.7], [519.03, 451.98, 494.84], [315, 280, 300]);
	const split: Track = [317, 276, 302];
	const dealing: Track = [364, 323, 347];
	const treaty = values['frm1706:relief'] === 'Y';
	const reliefShift = treaty ? pick([3, 2, 2]) : 0;
	row([322, 287, 307], [364 - reliefShift, 323 - reliefShift, 347 - reliefShift], [split]);
	item('19', left, [331, 295, 316]);
	caption('Does the selling price cover more than one property?', label, [331, 295, 316]);
	answer('j_id394', [132, 115, 126], [168, 146, 161], [339, 302, 323],
		[143.2, 124.7, 136.94], [179.64, 156.48, 171.66], [344, 307, 329]);
	item('20', [320.4626, 279.6265, 305.697], [331, 295, 316]);
	caption('Are you availing of tax relief under an International Tax Treaty or Special Law?', [333.5, 290.98, 318.11], [331, 295, 316]);
	answer('rdTreaty', [335, 292, 320], [377, 329, 359], [339, 302, 323],
		[346.47, 302.31, 330.48], [388.3, 338.8, 370.34], [344, 307, 329]);
	const treatyLine = pick([361, 321, 344]) - (treaty ? 2 : 0);
	caption('If yes, specify', [328.8616, 286.9584, 313.693], treatyLine, 'detail');
	if (treaty) caption('', [379.05, 330.7, 361.4], treatyLine, 'detail', 'selTreaty').id = 'frm1706:selTreaty';
	else if (compact) place(document.createElement('select'), compact.select[0], compact.select[1], compact.select[2], compact.select[3]);
	else place(document.createElement('select'), [379, 331, 361], [352, 313, 336], [108, 96, 103], [12, 10, 11]);

	// Transaction type and installment amounts
	if (!compact) offset -= reliefShift;
	row(dealing, [476, 425, 451], [split]);
	item('21', left, [373, 331, 356]);
	caption('Description of Transaction (Mark one box only)', label, [373, 331, 356]);
	const transactions: [number, string, Track, Track][] = [
		[1, 'Cash Sale', [381, 338, 364], [386, 343, 369]],
		[4, 'Foreclosure Sale', [381, 338, 364], [386, 343, 369]],
		[2, 'Exempt', [392, 348, 375], [398, 353, 381]],
		[5, 'Others', [392, 348, 375], [398, 353, 381]],
		[3, 'Installment Sale', [404, 359, 387], [410, 364, 392]]
	];
	for (const [choice, text, y, base] of transactions) {
		radio('j_id395:_' + choice, choice < 4 ? [11, 9, 11] : [99, 86, 95], y);
		caption(text, choice < 4 ? property[0][1] : [113.3469, 98.4918, 108.5883], base, 'option');
	}
	caption('If Exempt, or Others, specify', [11.6425, 9.7708, 11.7483], [426.72, 378.63, 407.67]);
	field('txtOthers21', [106, 92, 102], [417, 370, 399], [139, 128, 132]);
	caption('For Installment Sale:', [323.08, 281.91, 308.19], [373, 331, 356]);
	const terms: [string, string, Track, Track, Track][] = [
		['Selling Price', 'txtSelling', [388, 345, 371], [378, 336, 361], [14, 13, 13]],
		['Cost and Other Expenses', 'txtCost', [402, 358, 383], [392, 349, 374], [13, 12, 12]],
		['Mortgage Assumed', 'txtMortgage', [415, 370, 396], [405, 361, 386], [14, 12, 12]],
		['Total Payments during the Initial Year', 'txtTotalP', [429, 382, 408], [419, 373, 398], segment],
		['Amount of Installment this Month', 'txtAmount', [442, 394, 420], [432, 385, 411], [13, 13, 12]],
		['No. of Installments in the Contract', 'txtTotalN', [456, 407, 433], [445, 398, 423], [14, 12, 12]],
		['Date of Installment (MM/DD/YYYY)', 'txtDateMonthI', [469, 419, 445], [459, 410, 435], segment]
	];
	terms.forEach(([text, key, base, y, h], i) => {
		caption(String(22 + i), [321.0639, 280.1501, 306.2694], base, 'termNumber');
		caption(text, [340.125, 296.7547, 324.4117], base, 'terms');
		field(key, [479, 418, 457], y, i === 6 ? [18, 15, 16] : i === 5 ? [31, 27, 28] : [117, 107, 110], h, i === 6 ? 'date-part' : '');
	});
	field('txtDateDayI', [499, 436, 476], [459, 410, 435], [18, 15, 17], segment, 'date-part');
	field('txtDateYearI', [520, 453, 495], [459, 410, 435], [26, 24, 25], segment, 'date-part');

	// Valuation and taxable bases. The indicators here are empty on the printed
	// return. The computed amounts and the transaction selection carry the data.
	row([476, 425, 451], [534, 477, 506]);
	item('29', left, [485, 433, 460]);
	caption('Fair Market Value (FMV) - Valuation at the time of', label, [485, 433, 460]);
	caption('the Contract', edge, [495, 442, 469]);
	const sub: Track = [5.6414, 4.5364, 6.0306];
	const valueLabels: [string, string, Track, Track, Track, Track, Track][] = [
		['FMV of Land per latest Tax Declaration', 'txtFMVLand', [40.8598, 35.2292, 39.5778], [508.52, 454.031, 481.97], [25, 21, 24], [499, 446, 473], [497, 444, 471]],
		['FMV of Improvements per latest Tax', 'txtFMVImprovements', [41.2504, 35.5729, 39.9684], [522.52, 466.031, 494.97], [25, 22, 25], [513, 458, 486], [516, 461, 489]],
		['FMV of Land as determined by BIR Commissioner (zonal value)', 'txtFMVZonal', [328.23, 288.59, 312.7], [508.52, 454.031, 481.97], [314, 276, 299], [499, 446, 473], [497, 444, 471]],
		['FMV of Improvements as determined by BIR Commissioner (BIR Rules)', 'txtFMVBIR', [330.2347, 290.3385, 314.609], [527.52, 471.031, 499.97], [314, 276, 299], [518, 463, 491], [516, 461, 489]]
	];
	valueLabels.forEach(([text, key, x, base, box, top, y], i) => {
		caption('29' + 'ABCD'[i], i < 2 ? sub : [296.2191, 260.6979, 282.2028], base);
		const mark = compact?.control('check' + i);
		place(document.createElement('input'), mark?.[0] ?? box, mark?.[1] ?? top).type = 'checkbox';
		caption(text, x, base);
		if (i === 1) caption('Declaration', edge, [532, 475, 504]);
		field(key, i < 2 ? [182, 158, 174] : [608, 528, 579], y, i < 2 ? [96, 88, 91] : [95, 87, 91], i % 2 ? undefined : segment);
	});
	const partTwo: Track = [624, 558, 589];
	row([534, 477, 506], partTwo);
	item('30', left, [543, 485, 515]);
	caption('Determination of Taxable Base', label, [543, 485, 515]);
	const bases: [string, string, Track, Track, Track, Track, Track][] = [
		['Gross Selling Price', 'txtGross', [39.5785, 34.1198, 38.359], [554.016, 496, 525.625], [548, 490, 520], [545, 487, 517], [14, 13, 12]],
		['Bid Price (For Foreclosure Sale)', 'txtBid', [353.9222, 311.9323, 337.109], [554.016, 496, 525.625], [548, 490, 520], [545, 487, 517], [14, 13, 12]],
		['Fair Market Value of Land and Improvement', 'txtFMVLI', [40.3754, 34.8229, 39.1247], [573.016, 512, 542.625], [567, 507, 537], [559, 500, 529], segment],
		['Taxable Installment Collected (For', 'txtInstallment', [354.1984, 312.1626, 337.3601], [568.016, 508, 537.625], [562, 503, 532], [564, 504, 534], [13, 12, 12]],
		['On the Unutilized Portion of Sales Proceeds (in case', 'txtOthers30E', [39.9691, 34.4792, 38.7497], [610.016, 546, 576.625], [604, 541, 571], [606, 542, 573], [14, 13, 12]],
		['Others (Specify)', 'txtOthers30F', [353.5316, 311.5729, 336.7184], [615.016, 550, 580.625], [609, 545, 575], [606, 542, 573], [14, 13, 12]]
	];
	bases.forEach(([text, key, x, base, mark, y, h], i) => {
		caption('30' + 'ABCDEF'[i], i % 2 ? [319.5945, 281.9896, 304.39] : sub, base);
		radio('basis' + i, i % 2 ? [338, 298, 322] : [24, i ? 21 : 20, i ? 24 : 23], mark);
		caption(text, x, base);
		if (i === 3) {
			caption(track === 1 ? 'Installment' : 'Installment Sale', [467.0458, 410.5908, 444.8787], base);
			caption(track === 1 ? 'Sale Excluding Interest)' : 'Excluding Interest)', [315.59, 278.5, 300.58], [579, 518, 548]);
			const wrap = track && !(compact && treaty);
			caption('(Sum of 29A & 29B/ 29C & 29D/ 29A & 29D/29B & 29C,' + (wrap ? '' : ' whichever'), sub, [590, 528, 558]);
			caption(wrap ? 'whichever is higher)' : 'is higher)', edge, [600, 537, 567]);
		}
		if (i === 4) {
			caption('nos. 17 & 18 are applicable) (see', edge, [622, 556, 587]);
			caption('Schedule 1', [109.31, 94.97, 104.81], [622, 556, 587]);
			caption('at the back)', [147.3441, 128.151, 141.0465], [622, 556, 587]);
		}
		if (i === 5) field('txtOtherss30F', [528, 454, 504], y, [96, 87, 91], h);
		field(key, i === 5 ? [624, 541, 595] : i % 2 ? [528, 454, 504] : [218, 190, 208], y, [96, i === 5 ? 87.54 : 87, 91], h, 'basis');
	});

	// Part II, common right edge for all calculated amounts
	const tax: Track = [635, 568, 600];
	row(partTwo, tax, [], true);
	const refund: Track = [746, 669, 702];
	row(tax, refund);
	item('Part II', part, [633, 566, 598]);
	caption('Computation of Tax', [288.95, 252.03, 275.67], [633, 566, 598], 'heading');
	const amounts: [string, string, Track, Track, Track][] = [
		['31', 'txtTax', [649, 580, 613], [639, 572, 604], [13, 12, 12]],
		['32', 'txtRate', [665, 596, 628], [656, 587, 619], [13, 12, 12]],
		['33', 'txtLess', [679, 608, 640], [669, 599, 631], [14, 12, 12]],
		['34', 'txtTaxDue', [692, 620, 653], [683, 611, 643], [13, 13, 13]],
		['35D', 'txtTotalPenalties', [728, 652, 686], [718, 644, 677], [14, 12, 12]],
		['36', 'txtTotal', [742, 665, 699], [732, 656, 690], [14, 13, 12]]
	];
	for (const [n, key, baseline, y, h] of amounts) {
		if (n !== '35D') item(n, left, baseline);
		item(n, [563.08, 491.48, 536.56], baseline);
		field(key, [584, 510, 556], y, [96, 87, 91], h, n === '33' ? 'total' : 'total fixed');
	}
	const computation: Track = [21.58, 18.45, 21.19];
	caption('Taxable Base (Item 30A or 30C, whichever is higher, for cash sale, or item 30B, or item 30D, or Item 30E, or Item 30F,', [23.45, 20.09, 22.98], [644, 576, 608]);
	caption('whichever is applicable', computation, [654, 585, 617]);
	caption('6% Tax Due', [23.59, 20.2, 23.09], [665, 596, 627]);
	caption('Less: Tax Paid in Return Previously Filed, if this is an Amended Return', computation, [679, 608, 640]);
	caption('Tax Payable/(Overpayment)', computation, [692, 620, 652]);
	item('35', left, [704, 631, 664]);
	caption('Add: Penalties', [23.1812, 19.8514, 22.7149], [704, 631, 663]);
	const penalties: [string, Track, Track, Track, Track][] = [
		['Surcharge', [64.88, 56.17, 62.41], [33.34, 27.16, 32.69], [56, 47, 54], [74, 67, 70]],
		['Interest', [188.95, 164.31, 180.53], [153.17, 131.59, 146.77], [176, 151, 168], [73, 68, 70]],
		['Compromise', [304.81, 265.27, 290.83], [277.8, 240.19, 265.42], [300, 260, 287], [74, 67, 69]]
	];
	penalties.forEach(([text, title, number, entry, w], i) => {
		caption(text, title, [715, 640, 673]);
		item('35' + 'ABC'[i], number, [728, 652, 685]);
		field('txt' + text, entry, [718, 644, 677], w, [14, 12, 12], 'total');
	});
	caption('Total Amount Payable/(Overpayment)(Sum of items 34 & 35D)', [23.45, 20.09, 22.98], [742, 665, 699]);
	const declaration: Track = [767, 688, 721];
	row(refund, declaration, [[166, 144, 158]]);
	caption('If Overpayment mark one box', [19.53, 16.63, 19.25], [755, 677, 710]);
	caption('only:', [19.53, 16.63, 19.25], [765, 686, 719]);
	radio('opt37:_1', [175, 152, 167], [749, 672, 705]);
	radio('opt37:_2', [316, 276, 302], [749, 672, 705]);
	caption('To be refunded', [188.56, 164.39, 180.2], [755.016, 677, 710.625]);
	caption('To be issued a Tax Credit Certificate', [330.38, 287.97, 315.2], [755.016, 677, 710.625]);

	// Certification and Part III. Keep the payment overlay in its own coordinate space.
	for (const x of [inset, width / 2]) {
		place(document.createElement('div'), x, compact?.rows[rowIndex][0] ?? declaration, width / 2 - inset, [2, 1, 2]).className = 'property-rule';
	}
	caption('I declare, under the penalties of perjury, that this return has been made in good faith, verified by me, and to the best of my knowledge and belief,', [62.16, 54.72, 59.75], [777, 696, 732], 'oath');
	caption('is true and correct, pursuant to the provisions of the National Internal Revenue Code, as amended, and the regulations issued under authority thereof.', [50.61, 44.66, 48.75], [787, 705, 742], 'oath');
	const signatureLine: Track = [809, 725, 763];
	const signed = values['frm1706:signatory'] || values['frm1706:designation'];
	for (const [key, center] of [['signatory', 25], ['designation', 75]] as const) {
		const name = caption('', 0, signatureLine, 'item', key);
		name.id = 'frm1706:' + key;
		name.classList.add('packaged-signatory');
		name.style.left = center + '%';
		const shift = compact
			? px(center === 25 ? compact.signatureOffset : compact.designationOffset)
			: center === 25 ? '0.011px' : '-0.011px';
		name.style.transform = 'translateX(calc(-50% + ' + shift + '))';
		name.style.maxWidth = '48%';
	}
	if (signed && !compact) offset += pick([10, 9, 10]);
	item('37', [40.5, 35.38, 39.19], signatureLine);
	caption('_'.repeat(52), [50.94, 44.45, 49.11], signatureLine, 'oath');
	item('38', [454.36, 396.77, 433.09], signatureLine);
	caption('_'.repeat(31), [464.8, 405.84, 443.02], signatureLine, 'oath');
	caption('Taxpayer/Authorized Agent Signature over Printed Name', [63.48, 55.39, 61.06], [819, 734, 773], 'oath');
	caption('Title/Position of Signatory', [487.41, 425.53, 464.55], [819, 734, 773], 'oath');
	const payment = compact
		? place(document.createElement('div'), compact.payment[0], compact.payment[1])
		: place(document.createElement('div'), inset + pick([0, 0.01, 0]), [822, 736.35, 776.45]);
	payment.className = 'packaged-legacy-payment-artwork';
	const image = document.createElement('img');
	image.src = '/forms/capital-gains/1706/jurat-1706-new2024.jpg';
	image.alt = 'Part III - Details of Payment';
	payment.append(image);
	caption('Machine Validation/Revenue Official Receipt Details (If not filed with the bank)', [4.3598, 3.4167, 4.7965], [949, 848, 897]);
	paper.style.setProperty('--property-height', px(compact?.height ?? (pick([991.516, 879.831, 929.938]) + offset)));
	return page;
}

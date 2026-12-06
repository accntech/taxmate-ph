type PaymentField = { id: string; value: string };
type PaymentText = { start: number; end: number; text: string; align?: 'left' | 'right' };

// Cell positions on the 1700 × 2600 eBIRForms 2200-S page-one image, Part IV.
const rowTop: Record<string, number> = { '27': 2186, '28': 2228, '29': 2270, '30': 2340 };
const paymentFontSize = 11;
const minimumPaymentFontSize = 8.5;

// Payment boxes and printed item labels on the bundled 903 × 144 Form 2550M image.
const stockPaymentRows = [
	{ top: 41, items: [[2, 42, 15], [76, 42, 22], [193, 42, 22], [331, 42, 22], [516, 42, 22]] },
	{ top: 69, items: [[3, 70, 15], [73, 71, 22], [193, 70, 22], [331, 70, 22], [516, 70, 22]] },
	{ top: 93, items: [[3, 85, 15], [192, 91, 22], [330, 93, 22], [516, 93, 22]] },
	{ top: 116, items: [[3, 119, 15], [73, 120, 22], [196, 119, 21], [331, 119, 22], [516, 119, 22]] }
] as const;

export function reuseStockPaymentArtwork(surface: HTMLElement, firstItem: number, bound: Set<string>, part: 'III' | 'IV' = 'III'): void {
	const rows = [...surface.querySelectorAll<HTMLTableRowElement>('[data-source-page="1"] tr[data-package-payment]')];
	const wrapped = firstItem !== 19;
	const table = wrapped ? rows[1]?.querySelector<HTMLTableElement>('table[data-package-payment-grid]') ?? rows[1]?.querySelector('table')
		: rows[0]?.closest('table');
	const entries = [...table?.rows ?? []].filter(row => row.cells.length === 5 && row.querySelector('input'));
	const measure = document.createElement('canvas').getContext('2d');
	if (!table || !measure || entries.length !== stockPaymentRows.length) return;

	const width = 903;
	const height = 144;
	const artwork = document.createElement('div');
	artwork.className = 'packaged-stock-payment-artwork';
	const image = document.createElement('img');
	image.alt = `Part ${part} - Details of Payment, items ${firstItem}–${firstItem + 3}`;
	image.src = '/forms/business-tax/2550m/2550M_new.jpg';
	image.width = width;
	image.height = height;
	artwork.append(image);

	const place = (x: number, y: number, boxWidth: number, boxHeight: number, text: string) => {
		const slot = document.createElement('span');
		slot.textContent = text;
		slot.style.left = `${100 * x / width}%`;
		slot.style.top = `${100 * y / height}%`;
		slot.style.width = `${100 * boxWidth / width}%`;
		slot.style.height = `${100 * boxHeight / height}%`;
		artwork.append(slot);
		return slot;
	};
	if (part === 'IV') {
		const heading = place(3, 3, 65, 11, 'Part IV');
		heading.className = 'packaged-stock-payment-item';
	}
	measure.font = `${paymentFontSize}px Arial`;
	for (const [index, { top, items }] of stockPaymentRows.entries()) {
		for (const [column, [left, itemTop, labelWidth]] of items.entries()) {
			const label = place(left, itemTop, labelWidth, 11, `${firstItem + index}${' ABCD'[column].trim()}`);
			label.className = 'packaged-stock-payment-item';
		}
		for (const [column, cell] of [...entries[index].cells].entries()) {
			const input = cell.querySelector<HTMLInputElement>('input[data-packaged-field]');
			if (!input?.value) continue;
			const field = input.dataset.packagedField!;
			const boxes = index === 2 && column === 1 ? [] : stockPaymentText(column, input.value);
			const parts = boxes.map(part => {
				const boxWidth = part.end - part.start;
				const fontSize = Math.min(paymentFontSize, paymentFontSize * (boxWidth * 0.9 - 6) / measure.measureText(part.text).width);
				return { ...part, boxWidth, fontSize };
			});
			if (!parts.length || parts.some(part => part.fontSize < minimumPaymentFontSize)) {
				bound.delete(field);
				continue;
			}
			for (const { start, boxWidth, text, align, fontSize } of parts) {
				const slot = place(start, top, boxWidth, 18, text);
				slot.className = 'packaged-stock-payment-value';
				slot.dataset.packagedField = field;
				slot.style.fontSize = `${fontSize}px`;
				slot.style.justifyContent = align === 'right' ? 'end' : align === 'left' ? 'start' : 'center';
			}
		}
	}
	if (wrapped) {
		rows[0].remove();
		rows[1].removeAttribute('data-package-payment');
	}
	table.replaceWith(artwork);
	// The shared image already contains the receiving-office stamp area.
	surface.querySelector('[data-package-payment-receipt] :is(td[style*="35%"], [data-package-payment-stamp])')?.remove();
}

function stockPaymentText(column: number, value: string): PaymentText[] {
	switch (column) {
		case 1:
			return [{ start: 105, end: 192, text: value }];
		case 2:
			return [{ start: 218, end: 327, text: value }];
		case 3: {
			const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
			return date ? [
				{ start: 355, end: 397, text: date[1] },
				{ start: 399, end: 443, text: date[2] },
				{ start: 445, end: 514, text: date[3] }
			] : [];
		}
		case 4:
			return [{ start: 539, end: 739, text: value, align: 'right' }];
		default:
			return [];
	}
}

// Cell positions on the original eBIRForms payment images.
const legacyPaymentPositions = {
	'1706': {
		width: 990, height: 165,
		top: [47, 76, 105, 134], decimalBaseline: [71, 96, 127, 154],
		bank: [115, 207], number: [244, 352],
		date: [[389, 427], [429, 465], [468, 543]],
		whole: [576, 791], cents: [796, 816]
	},
	'1707': {
		width: 990, height: 159,
		top: [43, 71, 99, 126], decimalBaseline: [67, 95, 123, 150],
		bank: [133, 226], number: [258, 368],
		date: [[405, 442], [445, 483], [486, 561]],
		whole: [590, 783], cents: [790, 812]
	},
	'2000': {
		top: [44, 73, 101, 130], decimalBaseline: [67, 94, 121, 151],
		bank: [104, 253], number: [291, 418],
		date: [[458, 489], [492, 525], [528, 600]],
		whole: [638, 814], cents: [818, 840],
		firstFieldItem: 20, width: 852, height: 163
	},
	'2000OT': {
		top: [44, 72, 96, 121], decimalBaseline: [60, 88, 111, 137],
		bank: [103, 207], number: [250, 387],
		date: [[420, 446], [451, 479], [484, 548]],
		whole: [590, 843],
		firstFieldItem: 22, width: 852, height: 149
	}
} as const;
type LegacyPaymentCode = keyof typeof legacyPaymentPositions;

function legacyPaymentText(code: LegacyPaymentCode, field: string, row: number, value: string): PaymentText[] {
	const positions = legacyPaymentPositions[code];
	const { bank, number, date, whole } = positions;
	const documentary = 'firstFieldItem' in positions;
	switch (field) {
		case 'Bank':
			return documentary || row === 1 || row === 3 ? [{ start: bank[0], end: bank[1], text: value }] : [];
		case 'Number':
			return documentary || row ? [{ start: number[0], end: number[1], text: value }] : [];
		case 'Date': {
			const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
			return (documentary || row) && parts ? date.map(([start, end], index) => ({ start, end, text: parts[index + 1] })) : [];
		}
		case 'Amount': {
			const amount = /^(-?[\d,]+)\.(\d{2})$/.exec(value);
			if (!amount) return [];
			if (!('cents' in positions)) return [{ start: whole[0], end: whole[1], text: value, align: 'right' }];
			const { cents } = positions;
			return [
				{ start: whole[0], end: whole[1], text: amount[1], align: 'right' },
				{ start: cents[0], end: cents[1], text: amount[2], align: 'left' }
			];
		}
		default:
			return [];
	}
}

export function fillLegacyPaymentArtwork(
	code: LegacyPaymentCode, image: HTMLImageElement, fields: PaymentField[], bound: Set<string>
): void {
	const layer = image.parentElement;
	const measure = document.createElement('canvas').getContext('2d');
	if (!layer || !measure) return;
	const layout = legacyPaymentPositions[code];
	const { top, decimalBaseline } = layout;
	const firstFieldItem = 'firstFieldItem' in layout ? layout.firstFieldItem : 0;
	measure.font = `700 ${paymentFontSize}px Arial, sans-serif`;
	for (const { id, value } of fields) {
		const match = firstFieldItem
			? /^frm2000(?:OT)?:txt(Agency|Number|Date|Amount)(\d{2})$/.exec(id)
			: /^frm(?:1706|1707):payment(Bank|Number|Date|Amount)([0-3])$/.exec(id);
		if (!match) continue;
		const [, name, rowIndex] = match;
		const field = name === 'Agency' ? 'Bank' : name;
		const row = Number(rowIndex) - firstFieldItem;
		if (row < 0 || row >= top.length) continue;
		const parts = legacyPaymentText(code, field, row, value).map(part => {
			const width = part.end - part.start;
			const fontSize = Math.min(paymentFontSize, paymentFontSize * (width - 2) / measure.measureText(part.text).width);
			return { ...part, fontSize, width };
		});
		// Leave fields without a legible slot for the supplemental payment details.
		if (!parts.length || parts.some(part => part.fontSize < minimumPaymentFontSize)) continue;
		const baseline = field === 'Amount' ? decimalBaseline[row] : top[row] + 15;
		for (const part of parts) {
			const slot = document.createElement('span');
			slot.className = 'packaged-image-payment-value';
			slot.dataset.packagedField = id;
			slot.textContent = part.text;
			const y = baseline - part.fontSize;
			slot.style.left = `${100 * part.start / layout.width}%`;
			slot.style.top = `${100 * y / layout.height}%`;
			slot.style.width = `${100 * part.width / layout.width}%`;
			slot.style.fontSize = `${part.fontSize}px`;
			slot.style.justifyContent = part.align === 'left' ? 'start' : part.align === 'right' ? 'end' : 'center';
			layer.append(slot);
		}
		bound.add(id);
	}
}

function paymentText(item: string, column: string, value: string): PaymentText[] {
	switch (column) {
		case 'description':
			return item === '30' ? [{ start: 67, end: 318, text: value, align: 'left' }] : [];
		case 'bank':
			return item === '29' ? [] : [{ start: 322, end: 503, text: value }];
		case 'number':
			return [{ start: 507, end: 727, text: value }];
		case 'date': {
			// The slash separators already appear on the artwork.
			const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
			return date ? [
				{ start: 731, end: 802, text: date[1] },
				{ start: 843, end: 913, text: date[2] },
				{ start: 955, end: 1098, text: date[3] }
			] : [];
		}
		case 'amount': {
			// Align the whole and fractional parts around the printed decimal mark.
			const amount = /^(-?[\d,]+)\.(\d{2})$/.exec(value);
			return amount ? [
				{ start: 1102, end: 1507, text: amount[1], align: 'right' },
				{ start: 1550, end: 1624, text: amount[2] }
			] : [];
		}
		default:
			return [];
	}
}

export function fillBeveragePaymentArtwork(
	image: HTMLImageElement,
	fields: PaymentField[],
	bound: Set<string>
): void {
	const layer = image.parentElement;
	const measure = document.createElement('canvas').getContext('2d');
	if (!layer || !measure) return;
	const xScale = parseFloat(image.style.width) / 1700;
	const yScale = parseFloat(image.style.height) / 2600;
	const left = parseFloat(image.style.left) || 0;
	const top = parseFloat(image.style.top) || 0;
	measure.font = `700 ${paymentFontSize}px Arial, sans-serif`;
	for (const field of fields) {
		const match = /^taxmate:vat-payment:(27|28|29|30):(\w+)$/.exec(field.id);
		if (!match) continue;
		const [, item, column] = match;
		const parts = paymentText(item, column, field.value);
		const positions = parts.map(part => {
			const width = (part.end - part.start) * xScale;
			const textWidth = measure.measureText(part.text).width;
			const widthRatio = (width - 3) / textWidth;
			const fontSize = Math.max(minimumPaymentFontSize, Math.min(paymentFontSize, paymentFontSize * widthRatio));
			const scale = Math.min(1, paymentFontSize * widthRatio / fontSize);
			return { ...part, width, fontSize, scale };
		});
		// Preserve text that cannot fit legibly in the supplemental workpaper.
		if (!positions.length || positions.some(part => part.scale < 0.8)) continue;
		for (const part of positions) {
			const slot = document.createElement('span');
			slot.className = 'packaged-image-payment-value';
			slot.dataset.packagedField = field.id;
			const text = document.createElement('span');
			text.textContent = part.text;
			text.style.transform = `scaleX(${part.scale})`;
			text.style.transformOrigin = part.align ?? 'center';
			slot.append(text);
			slot.style.left = `${left + part.start * xScale}px`;
			slot.style.top = `${top + (rowTop[item] + 5) * yScale}px`;
			slot.style.width = `${part.width}px`;
			slot.style.fontSize = `${part.fontSize}px`;
			slot.style.justifyContent = part.align === 'left' ? 'start' : part.align === 'right' ? 'end' : 'center';
			layer.append(slot);
		}
		bound.add(field.id);
	}
}

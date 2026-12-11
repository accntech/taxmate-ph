import assert from 'node:assert/strict';
import { findPdfText, type PdfInspectionPage } from './pdf-inspection';

export const temporaryPdfUrl = 'file:///C:/Temp/%7B6700D4D7-8594-4158-B093-35ABCDEF1234%7D/return.pdf';

export function assertPdfBarcodeCaption(page: PdfInspectionPage, caption: string) {
	const labels = findPdfText(page, caption);
	assert.equal(labels.length, 1, `Expected one unbroken barcode caption "${caption}"`);
	const [label] = labels;
	assert(page.images.some(image => label.y0 >= image.y1 - 1 && label.y0 <= image.y1 + 6
		&& label.x0 >= image.x0 - 1 && Math.abs(label.x1 - image.x1) < 2),
		`Expected "${caption}" directly below the barcode and aligned with its right edge`);
}

function paperMargins(paper: string) {
	return paper === 'a4'
		? { horizontal: 10 * 72 / 25.4, vertical: 12 * 72 / 25.4 }
		: { horizontal: 0.45 * 72, vertical: 0.55 * 72 };
}

export function assertPdfFormSideRules(pages: PdfInspectionPage[], paper: string) {
	const { horizontal, vertical } = paperMargins(paper);
	// Chromium rounds opposite page edges independently to CSS pixels.
	const rounding = 1.5;
	const aligned = (first: number, second: number) => Math.abs(first - second) < 0.05;

	for (const [index, page] of pages.entries()) {
		const fills = page.drawings.filter(({ fill }) => fill?.length === 3 && fill.every((channel) => channel === 0));
		const sides = fills.filter((rule) => aligned(rule.x1 - rule.x0, 0.75) && rule.y1 - rule.y0 > 20);
		const caps = fills.filter((rule) => aligned(rule.y1 - rule.y0, 0.75));
		const leftSides = sides.filter((rule) => horizontal - rounding <= rule.x0 && rule.x0 < page.width / 2);
		const rightSides = sides.filter((rule) => page.width / 2 < rule.x1 && rule.x1 <= page.width - horizontal + rounding);
		const outlines = leftSides.flatMap((left) => rightSides.flatMap((right) => {
			if (Math.abs(left.x0 - (page.width - right.x1)) >= rounding
				|| !aligned(left.y0, right.y0) || !aligned(left.y1, right.y1)) return [];
			// A cap can meet the inner edge of each side or overlap the whole stroke.
			const matchingCaps = caps.filter((cap) => cap.x0 >= left.x0 - 0.05 && cap.x0 <= left.x1 + 0.05
				&& cap.x1 >= right.x0 - 0.05 && cap.x1 <= right.x1 + 0.05);
			return matchingCaps.some((cap) => aligned(cap.y0, left.y0)) && matchingCaps.some((cap) => aligned(cap.y1, left.y1))
				? [{ left, width: right.x1 - left.x0 }] : [];
		}));
		const outline = outlines.sort((first, second) => second.width - first.width)[0];
		assert(outline, `Page ${index + 1}: expected a centered closed form outline inside the paper margins`);
		assert(outline.left.y0 >= vertical - rounding, `Page ${index + 1}: form enters top margin`);
		assert(outline.left.y1 <= page.height - vertical + rounding, `Page ${index + 1}: form enters bottom margin`);
	}
}

export function assertPdfReportMargins(pages: PdfInspectionPage[], paper: string, temporaryPdfUrl?: string) {
	const { horizontal, vertical } = paperMargins(paper);
	for (const [index, page] of pages.entries()) {
		const topmost = (phrase: string) => findPdfText(page, phrase).sort((first, second) => first.y0 - second.y0)[0];
		const title = topmost('BIR Form No.');
		const pageNumber = topmost(`Page ${index + 1} of ${pages.length}`);
		assert(title && pageNumber, `Page ${index + 1}: missing report title or page number`);
		const footer = page.words.filter((word) => Math.abs(page.height - word.y1 - vertical) < 2);
		const source = footer.find(word => word.text === (temporaryPdfUrl ?? 'TaxMate'));
		const date = footer.find(word => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(word.text));
		assert(source && date && (temporaryPdfUrl || (footer.length === 3 && footer.some(word => word.text === 'PH'))),
			`Page ${index + 1}: expected ${temporaryPdfUrl ?? 'TaxMate PH'} and the date in the footer, found ${JSON.stringify(footer)}`);

		// Text bounds include font metrics and Chromium rounds print edges to pixels.
		const margins = [
			{ edge: 'header left', actual: title.x0, expected: horizontal },
			{ edge: 'header right', actual: page.width - pageNumber.x1, expected: horizontal },
			{ edge: 'header top', actual: title.y0, expected: vertical },
			{ edge: 'footer left', actual: source.x0, expected: horizontal },
			{ edge: 'footer right', actual: page.width - date.x1, expected: horizontal },
			{ edge: 'footer bottom', actual: page.height - date.y1, expected: vertical }
		];
		for (const { edge, actual, expected } of margins) {
			assert(Math.abs(actual - expected) < 2,
				`Page ${index + 1}: ${edge} margin is ${actual.toFixed(2)} pt, expected ${expected.toFixed(2)} pt`);
		}
	}
}

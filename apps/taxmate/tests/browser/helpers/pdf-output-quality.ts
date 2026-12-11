import { inspectPdf } from './pdf-inspection';
import { rasterizePdfPage } from './pdf-raster';

type RadioRegion = { page: number; checked: boolean; x: number; y: number };
type PdfSource = Uint8Array | string;

export async function auditPdfOutput(source: PdfSource, regions: RadioRegion[] | null, reference?: PdfSource) {
	const pages = await inspectPdf(source);
	const expectedFontSize = 7.38;
	const token = 'HARBORVIEW';
	const issues: string[] = [];
	const valueSpans: { page: number; text: string; size: number }[] = [];
	let circles = 0;
	let dots = 0;

	for (const [index, page] of pages.entries()) {
		const pageNumber = index + 1;
		const targets = regions?.filter((region) => region.page === pageNumber);
		const rings: { x: number; y: number; width: number }[] = [];
		const selectedDots: typeof rings = [];
		// Chromium emits radio circles as cubic Bézier paths. The size filter excludes artwork.
		for (const drawing of page.drawings) {
			if (!drawing.onlyCurves || drawing.segmentCount < 4) continue;
			const width = drawing.x1 - drawing.x0;
			const height = drawing.y1 - drawing.y0;
			if (width <= 1 || width >= 12 || height <= 1 || height >= 12) continue;
			const x = (drawing.x0 + drawing.x1) / 2;
			const y = (drawing.y0 + drawing.y1) / 2;
			// The known positions also exclude instructional bullets, which have no ring.
			if (targets && !targets.some((target) => isNear(target, { x, y }))) continue;
			circles++;
			if (drawing.fill?.length === 3 && drawing.fill.every((component) => component === 0)) {
				dots++;
				selectedDots.push({ x, y, width });
			} else {
				rings.push({ x, y, width });
			}
			if (Math.max(width, height) / Math.min(width, height) > 1.01) {
				issues.push(`page ${pageNumber}: ellipse ${width.toFixed(3)} x ${height.toFixed(3)} pt`);
			}
		}
		for (const target of targets ?? []) {
			const nearbyRings = rings.filter((ring) => isNear(ring, target));
			const nearbyDots = selectedDots.filter((dot) => isNear(dot, target));
			if (nearbyRings.length !== 1 || nearbyDots.length !== Number(target.checked)) {
				issues.push(`page ${pageNumber}: radio at ${target.x.toFixed(2)},${target.y.toFixed(2)} lacks its expected ring/dot vectors`);
			}
		}
		for (const dot of selectedDots) {
			const centered = rings.some((ring) => {
				const ratio = dot.width / ring.width;
				return isNear(ring, dot, 0.075) && ratio > 0.3 && ratio < 0.8;
			});
			if (!centered) issues.push(`page ${pageNumber}: selected dot has no concentric outer ring`);
		}
		for (const { text, size } of page.text) {
			if (!text.replace(/\s+/g, '').includes(token)) continue;
			valueSpans.push({ page: pageNumber, text, size });
			if (Math.abs(size - expectedFontSize) > 0.025) {
				issues.push(`page ${pageNumber}: input font height ${size.toFixed(3)} pt, expected ${expectedFontSize.toFixed(3)}`);
			}
		}
	}
	if (!valueSpans.length) issues.push(`input text probe '${token}' absent from actual PDF`);
	if (reference) {
		const referencePages = await inspectPdf(reference);
		if (referencePages.length !== pages.length) {
			issues.push('disabling value clipping changed pagination');
		} else {
			for (let page = 1; page <= pages.length; page++) {
				// The PDFs differ only in clipping CSS, so identical samples prove no glyph ink was lost.
				const actual = rasterizePdfPage(source, page, 216);
				const unclipped = rasterizePdfPage(reference, page, 216);
				if (actual.width !== unclipped.width || actual.height !== unclipped.height || !actual.pixels.equals(unclipped.pixels)) {
					issues.push(`page ${page}: value glyph ink differs from unclipped reference`);
				}
			}
		}
	}
	return { pages: pages.length, circles, dots, valueSpans, issues };
}

function isNear(first: { x: number; y: number }, second: { x: number; y: number }, tolerance = 1.5) {
	return Math.abs(first.x - second.x) < tolerance && Math.abs(first.y - second.y) < tolerance;
}

import { findPdfText, inspectPdf } from './pdf-inspection';
import { rasterizePdfPage } from './pdf-raster';

export async function measurePdfDivider(source: Uint8Array | string, left: number, right: number, center?: number) {
	const [page] = await inspectPdf(source);
	const [declaration] = findPdfText(page, 'penalties of perjury');
	if (!declaration) throw new Error('The declaration was not found on page one.');

	const top = center === undefined ? declaration.y0 - 10 : center - 0.35;
	const bottom = center === undefined ? declaration.y0 : center + 0.35;
	const pixelsPerPoint = 6;
	const x = Math.floor((left + 0.25) * pixelsPerPoint);
	const y = Math.floor(top * pixelsPerPoint);
	const { width, pixels } = rasterizePdfPage(source, 1, 72 * pixelsPerPoint, {
		x, y,
		width: Math.ceil((right - 0.25) * pixelsPerPoint) - x,
		height: Math.ceil(bottom * pixelsPerPoint) - y
	}, true);
	let longestRun = 0;
	for (let start = 0; start < pixels.length; start += width) {
		let run = 0;
		for (let offset = start; offset < start + width; offset++) {
			run = pixels[offset] < 128 ? run + 1 : 0;
			longestRun = Math.max(longestRun, run);
		}
	}
	return { unpaintedPoints: (width - longestRun) / pixelsPerPoint };
}

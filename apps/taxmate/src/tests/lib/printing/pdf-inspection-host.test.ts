import { describe, expect, it, vi } from 'vitest';
import { PDFDocument as PdfWriter } from 'pdf-lib';
import { Device, PDFDocument, PDFPage } from 'mupdf';
import { inspectPdf, findPdfText } from '../../../../tests/browser/helpers/pdf-inspection';

async function samplePdf() {
	const document = await PdfWriter.create();
	const page = document.addPage([100, 100]);
	page.drawText('One two one', { x: 5, y: 50, size: 10 });
	return document.save();
}

describe('PDF inspection', () => {
	it('reads glyph positions for repeated phrases and returns an empty list for absent text', async () => {
		const [page] = await inspectPdf(await samplePdf());
		expect(page).toMatchObject({ width: 100, height: 100 });
		expect(findPdfText(page, 'ONE').map(hit => hit.text)).toEqual(['One', 'one']);
		expect(findPdfText(page, 'missing')).toEqual([]);
	});

	it('releases acquired handles if MuPDF cannot prepare structured text', async () => {
		const bytes = await samplePdf();
		const cause = new Error('Could not build structured text');
		const destroyDevice = vi.spyOn(Device.prototype, 'destroy');
		const destroyPage = vi.spyOn(PDFPage.prototype, 'destroy');
		const destroyDocument = vi.spyOn(PDFDocument.prototype, 'destroy');
		vi.spyOn(PDFPage.prototype, 'toStructuredText').mockImplementation(() => { throw cause; });
		try {
			await expect(inspectPdf(bytes)).rejects.toBe(cause);
			expect(destroyDevice).toHaveBeenCalledOnce();
			expect(destroyPage).toHaveBeenCalledOnce();
			expect(destroyDocument).toHaveBeenCalledOnce();
		} finally {
			vi.restoreAllMocks();
		}
	});
});

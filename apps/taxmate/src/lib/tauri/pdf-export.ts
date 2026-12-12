import { invokePromise as invoke } from './effect-invoke'
import { Channel } from '@tauri-apps/api/core'

import type { PrintPaperSize } from '#lib/printing/profiles.ts'

export { formatNativeError as formatPdfExportError } from './format-native-error'

export function supportsPdfExport(): boolean {
	return typeof document === 'undefined' || (
		!/Android|iPhone|iPod|iPad/i.test(navigator.userAgent) &&
		!(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) &&
		!document.documentElement.hasAttribute('data-android-system-bars')
	)
}

export type PdfExportRequest = {
	jobId?: string
	formCode: string
	paperSize: PrintPaperSize
	html: string
	suggestedFilename: string
	outputPath?: string
}

export type PdfExportReceipt = {
	status: 'exported'
	paperSize: PrintPaperSize
	path: string
	message: string
}

export type PdfExportError = {
	message: string
	logPath?: string
}

export type PdfExportProgress = {
	completedSteps: number
	totalSteps: number
	stage: string
}

export type ExportPdf = (request: PdfExportRequest, onProgress?: (progress: PdfExportProgress) => void) => Promise<PdfExportReceipt>

export type PdfExportFilenameInput = {
	tin: string
	formCode: string
	year?: string
	quarter?: string
	period?: string
}

export function buildPdfExportFilename(input: PdfExportFilenameInput): string {
	return `${input.tin}-${input.formCode}-${input.period ?? `${input.year}-${input.quarter}`}.pdf`
}

export function createPdfExportClient(
	call: typeof invoke<PdfExportReceipt> = invoke<PdfExportReceipt>
): ExportPdf {
	return (request, onProgress) => call('export_form_pdf', {
		request,
		...(onProgress ? { onProgress: new Channel<PdfExportProgress>(onProgress) } : {})
	})
}

export async function exportPdfBytes(
	request: Omit<PdfExportRequest, 'outputPath'>,
	onProgress: (progress: PdfExportProgress) => void
): Promise<Uint8Array> {
	const bytes = await invoke<ArrayBuffer>('export_form_pdf_bytes', {
		request,
		onProgress: new Channel<PdfExportProgress>(onProgress)
	});
	return new Uint8Array(bytes);
}

export function cancelPdfExport(jobId: string): Promise<boolean> {
	return invoke<boolean>('cancel_pdf_export', { jobId })
}

export function openGeneratedPdf(jobId: string): Promise<void> {
	return invoke<void>('open_generated_pdf', { jobId })
}

export async function saveCertificatePdf(path: string, bytes: Uint8Array) {
	const jobId = crypto.randomUUID();
	await invoke<void>('save_certificate_pdf', { path, jobId, bytes: Array.from(bytes) });
	return { path, jobId };
}

<script lang="ts">
	import { tick } from 'svelte';
	import { save } from '@tauri-apps/plugin-dialog';
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { toast } from '#lib/components/ui/toaster/index.ts';
	import type { AgentFileDelivery } from '#lib/agent-files.ts';
	import type { CreatedReturnStatus } from '#lib/ebirforms/created-returns.ts';
	import type { FormDefinition } from '#lib/forms/index.ts';
	import { getReturnPeriod, getReturnTin } from '#lib/forms/form-runtime.ts';
	import { normalizeTinParts, type TaxpayerProfile } from '#lib/profiles/profile.ts';
	import { settings } from '#lib/settings.svelte.ts';
	import { buildPdfExportFilename, cancelPdfExport, createPdfExportClient, exportPdfBytes, formatPdfExportError, openGeneratedPdf as openSavedPdf, type PdfExportProgress } from '#lib/tauri/pdf-export.ts';

	let { busy = $bindable(false) }: { busy?: boolean } = $props();
	let isGenerating = $state(false);
	let pdfProgress = $state<PdfExportProgress>({ completedSteps: 0, totalSteps: 7, stage: 'Loading print template' });
	let isCanceling = $state(false);
	let pdfJob: { id: string; submitted: boolean; canceled: boolean } | undefined;
	let generatedPdf = $state<{ jobId: string; path: string }>();
	let focusTarget: HTMLElement | null = null;

	export async function generate(
		definition: FormDefinition,
		values: Record<string, string>,
		status: CreatedReturnStatus,
		profile: TaxpayerProfile,
		trigger?: HTMLElement,
		deliver?: AgentFileDelivery
	) {
		if (busy || generatedPdf) {
			if (deliver) throw new Error('Finish the current PDF export first.');
			return;
		}
		const active = document.activeElement;
		focusTarget = trigger ?? (active instanceof HTMLElement ? active : null);
		busy = true;
		const job = { id: crypto.randomUUID(), submitted: false, canceled: false };
		pdfJob = job;
		const { paperSize, showPdfHeaderFooter } = settings.prefs;
		try {
			const suggestedFilename = buildPdfExportFilename({ tin: normalizeTinParts(getReturnTin(definition.code, values, profile)), formCode: definition.code,
				period: getReturnPeriod(definition.code, values) });
			const outputPath = deliver ? undefined : await save({ defaultPath: suggestedFilename, filters: [{ name: 'PDF document', extensions: ['pdf'] }] }) ?? undefined;
			if (!deliver && !outputPath) { toast.info('PDF export canceled.'); return; }
			pdfProgress = { completedSteps: 0, totalSteps: 7, stage: 'Loading print template' };
			isGenerating = true;
			const updateProgress = (progress: PdfExportProgress) => {
				if (pdfJob === job && !isCanceling && !job.canceled && progress.completedSteps >= pdfProgress.completedSteps) pdfProgress = progress;
			};
			const { buildReturnReport } = await import('#lib/printing/return-report.ts');
			const html = await buildReturnReport(definition, values, status, paperSize, {
				showHeaderFooter: showPdfHeaderFooter,
				onProgress: (completedSteps, stage) => updateProgress({ completedSteps, totalSteps: 7, stage })
			});
			if (job.canceled) throw new Error('PDF export canceled.');
			updateProgress({ completedSteps: 4, totalSteps: 7, stage: 'Starting PDF renderer' });
			job.submitted = true;
			const request = { jobId: job.id, formCode: definition.code, paperSize, html, suggestedFilename };
			if (deliver) {
				deliver(suggestedFilename, await exportPdfBytes(request, updateProgress));
				return;
			}
			const receipt = await createPdfExportClient()({ ...request, outputPath }, updateProgress);
			toast.success(`PDF saved to ${receipt.path}`);
			generatedPdf = { jobId: job.id, path: receipt.path };
		} catch (error) {
			const message = formatPdfExportError(error);
			if (deliver) throw new Error(message);
			if (message === 'PDF export canceled.') toast.info(message);
			else toast.error(`PDF export failed: ${message}`);
		} finally {
			pdfJob = undefined;
			isGenerating = false;
			isCanceling = false;
			busy = false;
			if (!generatedPdf) void restoreFocus();
		}
	}
	async function cancelGeneration() {
		const job = pdfJob;
		if (!job || isCanceling) return;
		isCanceling = true;
		if (!job.submitted) { job.canceled = true; return; }
		try {
			await cancelPdfExport(job.id);
		} catch (error) {
			toast.error(`Could not cancel PDF export: ${formatPdfExportError(error)}`);
			if (pdfJob === job) isCanceling = false;
		}
	}
	async function restoreFocus() {
		const target = focusTarget;
		focusTarget = null;
		await tick();
		target?.focus({ preventScroll: true });
	}
	function dismissGeneratedPdf() {
		generatedPdf = undefined;
		void restoreFocus();
	}
	async function openGeneratedPdf() {
		if (!generatedPdf || busy) return;
		const { jobId, path } = generatedPdf;
		generatedPdf = undefined;
		busy = true;
		try {
			await openSavedPdf(jobId);
		} catch (error) {
			toast.error(`PDF saved to ${path}, but could not open it: ${formatPdfExportError(error)}`);
		} finally {
			busy = false;
			void restoreFocus();
		}
	}
</script>

{#if isGenerating}
	<Dialog open title="Generating PDF" description={isCanceling ? 'Canceling PDF generation…' : 'Please wait while your tax return is prepared.'}
		closedByBackdrop={false} closedByEscape={false} hideCloseButton>
		<div role="progressbar" aria-label="PDF generation progress" aria-valuetext={isCanceling ? 'Stopping the export…' : pdfProgress.stage} class="pdf-progress">
			<span class="pdf-progress-indicator"></span>
		</div>
		<p role="status" class="pdf-status">{isCanceling ? 'Stopping the export…' : pdfProgress.stage}</p>
		{#snippet footer()}
			<Button variant="secondary" disabled={isCanceling} onclick={cancelGeneration}>{isCanceling ? 'Canceling…' : 'Cancel'}</Button>
		{/snippet}
	</Dialog>
{/if}
{#if generatedPdf}
	<Dialog open onOpenChange={(open) => { if (!open) dismissGeneratedPdf(); }} title="Open generated PDF?"
		description="Your PDF has been saved. Open it in your default PDF viewer?">
		<p class="pdf-path">{generatedPdf.path}</p>
		{#snippet footer()}
			<Button variant="secondary" onclick={dismissGeneratedPdf}>Not now</Button>
			<Button disabled={busy} onclick={openGeneratedPdf}>Open PDF</Button>
		{/snippet}
	</Dialog>
{/if}

<style>
	.pdf-progress {
		margin-top: calc(var(--spacing) * 1);
		height: calc(var(--spacing) * 1.5);
		overflow: hidden;
		border-radius: 9999px;
		background: var(--bg-hover);
	}
	.pdf-status, .pdf-path {
		font-size: .875rem;
		line-height: 1.25rem;
		color: var(--fg-muted);
	}
	.pdf-status { margin-top: calc(var(--spacing) * 3); }
	.pdf-path { word-break: break-all; }
	.pdf-progress-indicator { display: block; width: 40%; height: 100%; border-radius: inherit; background: var(--accent); animation: pdf-activity 1.4s ease-in-out infinite; }
	@keyframes pdf-activity {
		from { transform: translateX(-100%); }
		to { transform: translateX(350%); }
	}
	@media (prefers-reduced-motion: reduce) {
		.pdf-progress-indicator { animation: none; margin-inline: auto; }
	}
</style>

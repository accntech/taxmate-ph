import { arimoFontFaceCss } from './arimo-font'
import type { PrintProfile } from './profiles'

export type PrintHtmlInput = {
	title: string
	profile: PrintProfile
	bodyHtml: string
	styleHtml: string
	assets: Record<string, string>
	footerDate?: string
	showChrome?: boolean
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

export function replaceLegacyAssetUrls(html: string, assets: Record<string, string>): string {
	return Object.entries(assets).reduce((result, [url, dataUrl]) => {
		return result.replaceAll(url, dataUrl)
	}, html)
}

export function markStylesAsPrintOnly(styleHtml: string): string {
	return styleHtml.replace(/<style(?![^>]*\bmedia=)([^>]*)>/gi, '<style media="print"$1>')
}

export function findSvelteScopeClass(html: string): string {
	return html.match(/\bs-[A-Za-z0-9_-]+\b/)?.[0] ?? ''
}

export function formatReportFormNumber(title: string): string {
	const formNumber = title.replace(/\b(\d{4})([A-Z]+)(?:v\d{4})?$/, '$1-$2')

	return formNumber.replace(/^BIR Form\s+/, 'BIR Form No. ')
}

export function formatReportDate(): string {
	return new Intl.DateTimeFormat('en-US').format(new Date())
}

export function buildPrintHtml(input: PrintHtmlInput): string {
	const scopeClass = findSvelteScopeClass(input.bodyHtml)
	const previewClass = ['print-preview-active', scopeClass].filter(Boolean).join(' ')
	const formNumber = formatReportFormNumber(input.title)
	const footerDate = input.footerDate ?? formatReportDate()
	const documentHtml = `<!doctype html>
<html lang="en" data-paper-size="${input.profile.size}">
<head>
	<meta charset="utf-8">
	<title>${escapeHtml(input.title)}</title>
	<style>
${arimoFontFaceCss}
		:root {
			--pdf-paper-width: ${input.profile.width};
			--pdf-paper-height: ${input.profile.height};
			--pdf-paper-margin: ${input.profile.margin};
			--legacy-print-scale: ${input.profile.scale};
		}

		html,
		body {
			margin: 0;
			padding: 0;
			background: #fff;
		}

		* {
			-webkit-print-color-adjust: exact;
			print-color-adjust: exact;
		}

		@media print {
			@page {
				size: ${input.profile.width} ${input.profile.height};
				margin: ${input.profile.margin};
			}

			.pdf-print-rendered {
				--pdf-report-header-space: 0.36in;
				width: 100%;
				min-height: 100%;
				color: #000;
				font-family: 'Arimo', Arial, Helvetica, sans-serif;
				font-size: 12px;
			}

			.pdf-print-rendered .print-export-root {
				display: block;
				position: static;
				width: 100%;
				margin: 0;
				overflow: visible;
			}

			.pdf-print-rendered .print-preview-active {
				margin-top: var(--pdf-report-header-space);
			}

			.pdf-print-rendered .print-page-header,
			.pdf-print-rendered .print-page-footer {
				display: none !important;
			}

			.pdf-print-rendered .legacy-container {
				position: static;
				width: 100%;
				height: auto;
				overflow: visible;
				break-after: avoid;
				break-inside: avoid;
				page-break-after: avoid;
				page-break-inside: avoid;
			}

			.pdf-print-rendered .legacy-wrapper {
				position: relative;
				width: 8.3in;
				max-width: 8.3in;
				margin: 0 auto;
				zoom: var(--legacy-print-scale);
			}

			.pdf-report-header,
			.pdf-report-footer {
				display: flex;
				position: fixed;
				/* The print area already starts inside the paper profile's margins. */
				inset-inline: 0;
				justify-content: space-between;
				color: #000;
				font-family: 'Times New Roman', Times, serif;
				font-size: 12pt;
				line-height: 1;
				z-index: 20;
			}

			.pdf-report-header {
				top: 0;
			}

			.pdf-report-footer {
				bottom: 0;
				align-items: baseline;
				gap: 0.2in;
			}

			.pdf-report-source {
				display: block;
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.pdf-report-footer > span:last-child {
				flex-shrink: 0;
				white-space: nowrap;
			}

			.pdf-form-border {
				position: absolute;
				box-sizing: border-box;
				border-inline: 1px solid #000;
				pointer-events: none;
				z-index: 2;
			}

			.pdf-form-border::before,
			.pdf-form-border::after {
				content: '';
				position: absolute;
				inset-inline: -1px;
				height: 1px;
				background: #000;
			}

			.pdf-form-border::before { top: 0; }
			.pdf-form-border::after { bottom: 0; }

			.pdf-print-rendered .legacy-container:has(> .pdf-form-border) {
				position: relative;
			}

			.legacy-container > .pdf-form-border {
				inset-block: calc(55px * var(--legacy-print-scale)) 0;
			}

			html[data-paper-size='a4'] .legacy-container:has(> .pdf-form-border) {
				left: -1px;
			}
		}
	</style>
	${markStylesAsPrintOnly(input.styleHtml)}
	<style media="print">
		html,
		body,
		.pdf-print-rendered,
		.pdf-print-rendered .print-preview-active,
		.pdf-print-rendered .print-export-root,
		.pdf-print-rendered .legacy-container,
		.pdf-print-rendered .legacy-wrapper {
			background: #fff !important;
		}

		.pdf-print-rendered .legacy-bg-strip {
			background: none !important;
		}

		.pdf-print-rendered .legacy-form-paper {
			background: #fff !important;
		}

		.pdf-print-rendered .legacy-root-table,
		.pdf-print-rendered .legacy-root-table *,
		.pdf-print-rendered .tblForm,
		.pdf-print-rendered .tblForm td,
		.pdf-print-rendered .tblForm th {
			background: #fff !important;
			background-image: none !important;
		}

		.pdf-print-rendered .legacy-radio-dot {
			background: #000 !important;
		}

		.pdf-print-rendered .legacy-text-mark {
			visibility: hidden !important;
		}

		.pdf-report-header,
		.pdf-report-header *,
		.pdf-report-footer,
		.pdf-report-footer * {
			visibility: visible !important;
		}
	</style>
</head>
<body class="pdf-print-rendered">
	${input.showChrome === false ? '' : `<div class="pdf-report-header" aria-hidden="true">
		<span>${escapeHtml(formNumber)}</span>
		<span>Page 1 of 1</span>
	</div>`}
	<div class="${previewClass}" data-paper-size="${input.profile.size}">
		${input.bodyHtml}
	</div>
	${input.showChrome === false ? '' : `<div class="pdf-report-footer" aria-hidden="true">
		<span class="pdf-report-source" data-pdf-path="">TaxMate PH</span>
		<span>${escapeHtml(footerDate)}</span>
	</div>`}
</body>
</html>`

	return replaceLegacyAssetUrls(documentHtml, input.assets)
}

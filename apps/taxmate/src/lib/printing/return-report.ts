import { mount, tick, unmount } from 'svelte';
import type { FormDefinition } from '#lib/forms/index.ts';
import { getCorporateIncomeForm } from '#lib/forms/corporate-income/index.ts';
import { corporatePaperStyles, expandLegalMixedSchedule, renderCorporatePaper } from '#lib/forms/corporate-income/printing/paper.ts';
import { getIndividualIncomeForm } from '#lib/forms/individual-income/index.ts';
import { expandJuneActivityPaper, expandRevisedActivityPaper, fitLegacyIncomePrintValues, individualIncomePaperStyles, legacy1700PrintStyles, loadIndividualIncomePaper, renderIndividualIncomeValues, renderIncomePrintChoices, visiblePaperPages } from '#lib/forms/individual-income/printing/paper.ts';
import { renderLegacy1700Print } from '#lib/forms/individual-income/form-1700/legacy-1700-print.ts';
import { renderLegacy1701Print } from '#lib/forms/individual-income/form-1701/legacy-1701-print.ts';
import { businessTaxFormNumber, getBusinessTaxForm } from '#lib/forms/business-tax/index.ts';
import { calculateReturn } from '#lib/forms/form-runtime.ts';
import { formatFiveDigitBranchCode } from '#lib/profiles/profile.ts';
import { arimoFontFaceCss } from './arimo-font';
import { buildPrintHtml, formatReportDate, formatReportFormNumber, replaceLegacyAssetUrls } from './html';
import { loadLegacyPrintArtwork } from './legacy-print-artwork';
import { getWithholdingPrintComponent, getWithholdingPrintStyles } from './withholding-print-registry';
import { getPrintProfile, type PrintPaperSize, type PrintProfile } from './profiles';

async function embedAssets(surface: HTMLElement, styles: string): Promise<{ assets: Record<string, string>; styles: string }> {
	const sources = new Set<string>();
	for (const image of surface.querySelectorAll<HTMLImageElement>('img[src]')) sources.add(image.getAttribute('src')!);
	for (const match of styles.matchAll(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/g)) sources.add(match[2]);
	const assets = await loadLegacyPrintArtwork(sources);
	for (const image of surface.querySelectorAll<HTMLImageElement>('img[src]')) {
		const source = image.getAttribute('src')!;
		if (assets[source]) image.setAttribute('src', assets[source]);
	}
	return { assets, styles: replaceLegacyAssetUrls(styles, assets) };
}

async function waitForLayout(surface: HTMLElement): Promise<void> {
	await document.fonts.ready;
	await Promise.all([...surface.querySelectorAll('img')].map(async image => {
		try {
			await image.decode();
		} catch (error) {
			throw new Error('A legacy print image could not be decoded.', { cause: error });
		}
	}));
	await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
}

function fitPrintedBranchCodes(surface: HTMLElement): void {
	for (const input of surface.querySelectorAll<HTMLInputElement>('input[maxlength], input[size]')) {
		const field = input.dataset.fieldId ?? input.dataset.incomeField ?? input.id;
		if (!/(?:branchcode(?:spouse|type|s)?|bran?chmask\d*|tinc?4(?:type)?)$/i.test(field)) continue;
		const width = input.hasAttribute('maxlength') ? input.maxLength : input.size;
		const branch = formatFiveDigitBranchCode(input.value);
		if (width >= 3 && width <= 5 && /^\d{5}$/.test(branch)) input.value = branch.slice(-width);
	}
}

function snapshotControls(surface: HTMLElement): void {
	for (const input of surface.querySelectorAll('input')) {
		input.setAttribute('value', input.value);
		if (input.checked) input.setAttribute('checked', '');
		else input.removeAttribute('checked');
	}
	for (const select of surface.querySelectorAll('select')) {
		for (const option of select.options) {
			if (option.selected) option.setAttribute('selected', '');
			else option.removeAttribute('selected');
		}
	}
	for (const textarea of surface.querySelectorAll('textarea')) textarea.textContent = textarea.value;
}

function fitSourceFrames(surface: HTMLElement): void {
	for (const frame of surface.querySelectorAll<HTMLElement>('#formPaper')) {
		frame.style.setProperty('--print-frame-border-width', getComputedStyle(frame).borderRightWidth);
		for (let attempt = 0; attempt < 6; attempt++) {
			const bounds = frame.getBoundingClientRect();
			const border = parseFloat(getComputedStyle(frame).borderRightWidth);
			const tables = [...frame.querySelectorAll('table')].map(table => table.getBoundingClientRect()).filter(table => table.width > 0);
			const right = Math.max(bounds.right - border, ...tables.map(table => table.right));
			if (right <= bounds.right - border + 0.5) break;
			// Measure fixed source layout, never the length of populated values.
			const width = Math.ceil(right - bounds.left + border + 0.5);
			frame.style.width = `${width}px`;
			frame.style.minWidth = `${width}px`;
		}
		const box = frame.getBoundingClientRect();
		const right = box.right - parseFloat(getComputedStyle(frame).borderRightWidth);
		if ([...frame.querySelectorAll('table')].some(table => table.getBoundingClientRect().right > right + 1)) {
			throw new Error('The source print frame does not enclose its fixed tables.');
		}
	}
	// Pages with a form frame share its physical width, including 2552 stock overflow.
	const sourceFrames = [...surface.querySelectorAll<HTMLElement>('.withholding-print-page-content:is(:not(.wh-continuation-page), .stock-2018-continuation) #formPaper')];
	if (sourceFrames.length < 2) return;
	const commonWidth = Math.max(0, ...sourceFrames.map(frame => frame.getBoundingClientRect().width));
	for (const frame of sourceFrames) {
		const box = frame.getBoundingClientRect();
		const border = parseFloat(getComputedStyle(frame).borderRightWidth);
		const sections = [...frame.querySelectorAll<HTMLElement>('table')].filter(table => {
			const bounds = table.getBoundingClientRect();
			return bounds.width >= (box.width - border * 2) * 0.95 &&
				Math.abs(bounds.left - box.left - border) <= 2 &&
				table.parentElement!.getBoundingClientRect().width >= (box.width - border * 2) * 0.95;
		});
		if (commonWidth > box.width + 1) {
			for (const section of sections) {
				if (section.parentElement !== frame) section.parentElement!.style.setProperty('width', '100%', 'important');
				section.style.setProperty('width', '100%', 'important');
				section.style.removeProperty('max-width');
			}
		}
		frame.style.width = `${commonWidth}px`;
		frame.style.minWidth = `${commonWidth}px`;
	}
}

/** Freeze source field geometry before applying consistent value typography. */
function fitValues(surface: HTMLElement): void {
 const candidates = [...surface.querySelectorAll<HTMLElement>(
  'input:not([type="radio"]):not([type="checkbox"]), textarea, [data-print-value], [data-print-control="select"], [data-field-id], .legacy-label-value'
 )].filter(value => !value.matches('[type="radio"], [type="checkbox"], .wh-print-check, [data-print-branch-boxes]') &&
  !(/:([YNGPF]|Q[1-4])$/.test(value.dataset.fieldId ?? '') && !value.hasAttribute('data-print-value')));
 const boxes = candidates.map(value => {
  const box = value.getBoundingClientRect();
  const style = getComputedStyle(value);
  const parent = value.parentElement!;
  const parentBox = parent.getBoundingClientRect();
  const parentStyle = getComputedStyle(parent);
  const native = value instanceof HTMLInputElement || value instanceof HTMLTextAreaElement;
  const cell = value.tagName === 'TD';
  // Positioned OCR fields must stay within their original fixed wrapper.
  const available = Math.max(0, parentBox.right - box.left - parseFloat(parentStyle.paddingRight));
  const constrained = !native && !cell && parentStyle.display !== 'inline' && available > 0;
  const onlyValue = parent.children.length === 1 && [...parent.childNodes].every(node => node === value || !node.textContent?.trim());
  const fieldWidth = constrained && onlyValue ? available : box.width;
  return { value, box, style, native, cell, available, width: constrained ? Math.min(fieldWidth || available, available) : box.width };
 });
 for (const { value, box, style, native, cell, available, width } of boxes) {
  value.dataset.normalizedPrintValue = '';
  if (width > 0 && !cell) {
   const headingValue = value.hasAttribute('data-print-value') && !value.dataset.fieldId && !native;
   value.style.width = headingValue ? 'auto' : `${width}px`;
   if (headingValue) value.style.maxWidth = `${available}px`;
   value.style.boxSizing = 'border-box';
   if (native) value.style.height = `${box.height}px`;
   else {
    value.style.display = 'inline-block';
    value.style.verticalAlign = 'top';
   }
  }
  // Isolate values embedded directly in table cells from table intrinsic sizing.
  if (cell && width > 0) {
   const text = document.createElement('span');
   text.style.cssText = `display:block;width:${Math.max(width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth), 0)}px;max-width:100%;overflow:hidden;text-overflow:clip;white-space:nowrap`;
   text.append(...value.childNodes);
   value.append(text);
  }
  value.style.setProperty('line-height', style.lineHeight === 'normal' ? '14.4px' : style.lineHeight, 'important');
  value.style.setProperty('font-size', '12px', 'important');
  value.style.setProperty('font-family', 'Arial, Helvetica, sans-serif', 'important');
  value.style.setProperty('font-weight', '400', 'important');
  const email = /email/i.test(value.dataset.fieldId ?? value.id) || value.classList.contains('legacy-email-input');
  value.style.setProperty('text-transform', email ? 'lowercase' : 'uppercase', 'important');
  value.style.setProperty('white-space', 'nowrap', 'important');
  value.style.setProperty('overflow', native ? 'clip' : 'hidden', 'important');
  value.style.setProperty('text-overflow', 'clip', 'important');
  if ((native || value.matches('[data-print-control="select"]')) && !value.hasAttribute('data-print-artwork-value')) {
   const reference = surface.querySelector<HTMLInputElement>('input:not([type="radio"]):not([type="checkbox"])');
   const thickness = reference && reference.getBoundingClientRect().height <= 16 ? 1 : 2;
   value.style.setProperty('border', `${thickness}px inset rgb(118, 118, 118)`);
   value.style.setProperty('border-radius', '0');
  }
 }
}

/** Inline SVG preserves circular paths when Chromium rounds fractional print viewports. */
function normalizeRadioControls(surface: HTMLElement): void {
 const ns = 'http://www.w3.org/2000/svg';
 for (const control of surface.querySelectorAll<HTMLElement>('input[type="radio"], .legacy-radio')) {
  const checked = control instanceof HTMLInputElement ? control.checked : control.classList.contains('legacy-radio-selected');
  let host = control;
  if (control instanceof HTMLInputElement) {
   host = document.createElement('span');
   host.className = 'pdf-radio-control';
   const style = getComputedStyle(control);
   host.style.cssText = `display:inline-block;position:relative;width:13px;height:13px;vertical-align:middle;margin:${style.margin};padding:0;border:0`;
   control.before(host);
   host.append(control);
   control.style.setProperty('position', 'absolute', 'important');
   control.style.setProperty('inset', '0', 'important');
   control.style.setProperty('margin', '0', 'important');
   control.style.setProperty('opacity', '0', 'important');
  }
  host.style.setProperty('background', 'none', 'important');
  host.style.setProperty('border', '0', 'important');
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pdf-radio-vector');
  svg.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;overflow:visible;pointer-events:none';
  const ring = document.createElementNS(ns, 'circle');
  for (const [name, value] of Object.entries({ cx: '7', cy: '7', r: '6', fill: 'white', stroke: 'black', 'stroke-width': '1' })) ring.setAttribute(name, value);
  svg.append(ring);
  if (checked) {
   const dot = document.createElementNS(ns, 'circle');
   for (const [name, value] of Object.entries({ cx: '7', cy: '7', r: '3.5', fill: 'black' })) dot.setAttribute(name, value);
   svg.append(dot);
  }
  host.append(svg);
 }
}

/** Compensate page fitting so all entered values retain a 7.38pt printed size. */
function setPrintedValueSize(surface: HTMLElement, paperSize: PrintPaperSize): void {
 const targetPixels = 7.38 / 0.75;
 for (const value of surface.querySelectorAll<HTMLElement>('[data-normalized-print-value]')) {
  const frame = value.closest<HTMLElement>('.withholding-print-page');
  const scale = frame ? Number(frame.style.getPropertyValue('--withholding-page-scale')) : Number(getPrintProfile(paperSize).scale);
  value.style.setProperty('font-size', `${targetPixels / scale}px`, 'important');
 }
}

/** Keep the full 0619-E registered name in Item 9 at the largest size that fits. */
function fit0619ETaxpayerName(surface: HTMLElement): void {
	const name = surface.querySelector<HTMLElement>('.withholding-print[data-form-code="0619E"] #txtTaxpayerName');
	const address = surface.querySelector<HTMLElement>('.withholding-print[data-form-code="0619E"] .remittance-address');
	if (!name || !address || name.scrollWidth <= name.clientWidth) return;

	name.style.letterSpacing = 'normal';
	if (name.scrollWidth <= name.clientWidth) return;
	name.style.setProperty('white-space', 'normal', 'important');
	name.style.overflowWrap = 'anywhere';
	name.style.setProperty('text-wrap', 'balance');
	name.style.setProperty('line-height', '1', 'important');

	const lowerRule = address.getBoundingClientRect().top - 2;
	const { top, bottom } = name.getBoundingClientRect();
	if (lowerRule <= top || bottom <= lowerRule) return;
	let smallest = 0;
	let largest = parseFloat(getComputedStyle(name).fontSize);
	while (largest - smallest > 0.05) {
		const size = (smallest + largest) / 2;
		name.style.setProperty('font-size', `${size}px`, 'important');
		if (name.getBoundingClientRect().bottom <= lowerRule) smallest = size;
		else largest = size;
	}
	name.style.setProperty('font-size', `${smallest}px`, 'important');
}

/** Join only the near-full-width sections to their original frame's inner edge. */
function alignSourceSections(surface: HTMLElement): void {
 for (const frame of surface.querySelectorAll<HTMLElement>('#formPaper')) {
  const bounds = frame.getBoundingClientRect();
  const border = parseFloat(getComputedStyle(frame).borderRightWidth);
  const right = bounds.right - border;
  const sections = [...frame.querySelectorAll<HTMLElement>('table, .imgClass > img')].map(element => ({ element, box: element.getBoundingClientRect(), parent: element.parentElement!.getBoundingClientRect() }));
  for (const { element, box, parent } of sections) {
   if (box.width >= (bounds.width - border * 2) * 0.95 &&
    Math.abs(box.left - bounds.left - border) <= 2 &&
    parent.width >= (bounds.width - border * 2) * 0.95 && right - box.right > 1) {
    const container = element.parentElement!;
    if (right - parent.right > 2) {
     container.style.setProperty('width', `${right - parent.left}px`, 'important');
     container.style.boxSizing = 'border-box';
    }
    const inset = right - parent.right;
    const width = inset > 0.5 && inset <= 2 &&
     (right - box.right > 2 || element.style.width.startsWith('calc('))
     ? 'calc(100% + 1px)' : '100%';
    element.style.setProperty('width', width, 'important');
    element.style.removeProperty('max-width');
   }
  }
 }
}

function printContentBoxes(page: HTMLElement): DOMRect[] {
	// Relative positioning groups in the 2013 artwork can extend past the
	// image even though the actual printed fields fit on the artwork.
	const contents = page.classList.contains('legacy-1701-ocr') ? 'img, [data-legacy-print-id]'
		: page.classList.contains('corporate-ocr') ? 'img, [data-corporate-field]'
			: page.dataset.packagePage?.startsWith('image')
				? '.packaged-image-coordinate-layer > img, [data-packaged-artwork-slice], [data-packaged-field]'
				: '*';
	return [...page.querySelectorAll(contents)].map(child => child.getBoundingClientRect()).filter(child => child.width > 0);
}

const legacyEqTableWidth = 813;

const legacy1700Borders = [[30, 821, 76, 1147], [30, 820, 30, 1130], [30, 815, 30, 1149], [46, 828, 65, 849]];
const legacy1701Borders = [[24, 798, 69, 1102], [25, 820, 45, 1104], [25, 820, 45, 980], [24, 820, 58, 1092],
	[21, 806, 47, 1080], [21, 806, 63, 1100], [21, 808, 63, 1091], [21, 806, 63, 1096],
	[21, 806, 44, 967], [21, 807, 66, 867], [21, 806, 63, 1130], [141, 1276, 55, 789]];
const corporateOcrBorders = [[90, 2444, 228, 3423], [90, 2444, 216, 2564], [64, 2438, 141, 3290],
	[64, 2439, 132, 3371], [64, 2442, 161, 3171], [64, 2456, 132, 3399], [64, 2458, 132, 3383]];

function printLengthInPixels(length: string): number {
	return parseFloat(length) * (length.endsWith('mm') ? 96 / 25.4 : 96);
}

function visibleFormBounds(content: HTMLElement): Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> {
	const artwork = content.querySelector<HTMLImageElement>('.legacy-1700-print-background, .legacy-1701-print-background')
		?? (content.classList.contains('corporate-ocr') ? content.querySelector<HTMLImageElement>('img') : null);
	if (artwork) {
		const pageNumber = Number(content.dataset.sourcePage) - 1;
		const sourceBorders = content.classList.contains('legacy-1700-ocr') ? legacy1700Borders
			: content.classList.contains('legacy-1701-ocr') ? legacy1701Borders : corporateOcrBorders;
		const edges = sourceBorders[pageNumber];
		if (edges && artwork.naturalWidth) {
			const bounds = artwork.getBoundingClientRect();
			const [left, right, top, bottom] = edges;
			return {
				left: bounds.left + bounds.width * left / artwork.naturalWidth,
				right: bounds.left + bounds.width * right / artwork.naturalWidth,
				top: bounds.top + bounds.height * top / artwork.naturalHeight,
				bottom: bounds.top + bounds.height * bottom / artwork.naturalHeight
			};
		}
	}
	const paper = content.querySelector('#formPaper, .corporate-source-frame') ?? content;
	// Schedule wrappers include white space around their visible tables.
	const schedule = content.matches('.corporate-source-sheet#modalSched1, .original-continuation, .wh-continuation-page')
		? content.querySelector('table') : null;
	return (schedule ?? paper).getBoundingClientRect();
}

const mastheadSelector = 'img:is([src$="/header_logo.png"], [src$="/header_logo1.png"], [src$="/ebirforms-7.9.6.2-header-logo.png"])';

function centerFormMastheads(mastheads: NodeListOf<HTMLImageElement>): void {
	for (const image of mastheads) {
		const page = image.closest<HTMLElement>('.withholding-print-page-content');
		if (!page) continue;
		const logo = image.getBoundingClientRect();
		if (!logo.width) continue;
		const frame = page.querySelector('.remittance-box.outer')?.getBoundingClientRect() ?? visibleFormBounds(page);
		const offset = (frame.left + frame.right - logo.left - logo.right) / 2;
		// Preserve the original row and convert the measured shift through its zoom and transforms.
		if (Math.abs(offset) > 1) image.style.translate = `${offset * image.offsetWidth / logo.width}px`;
	}
}

function centerRasterMasthead(image: HTMLImageElement, [left, top, right, bottom, frameCenter]: readonly number[]): void {
	const width = right - left;
	const height = bottom - top;
	const shift = Math.round(frameCenter - (left + right) / 2);
	const band = document.createElement('canvas');
	band.width = width + Math.abs(shift);
	band.height = height;
	const context = band.getContext('2d')!;
	context.fillStyle = '#fff';
	context.fillRect(0, 0, band.width, height);
	context.drawImage(image, left, top, width, height, Math.max(0, shift), 0, width, height);

	// Replace only the standalone masthead band, keeping the artwork and field coordinates intact.
	const overlay = document.createElement('span');
	overlay.setAttribute('aria-hidden', 'true');
	const scaleX = image.offsetWidth / image.naturalWidth;
	const scaleY = image.offsetHeight / image.naturalHeight;
	Object.assign(overlay.style, {
		position: 'absolute',
		left: `${image.offsetLeft + (left + Math.min(0, shift)) * scaleX}px`,
		top: `${image.offsetTop + top * scaleY}px`,
		width: `${band.width * scaleX}px`,
		height: `${height * scaleY}px`,
		background: `url("${band.toDataURL()}") 0 0 / 100% 100% no-repeat`
	});
	image.after(overlay);
}

function addFormBorder(frame: HTMLElement, inlineInset: string, top?: number, height?: number): HTMLElement {
	const border = document.createElement('div');
	border.className = 'pdf-form-border';
	border.setAttribute('aria-hidden', 'true');
	border.style.insetInline = inlineInset;
	if (top !== undefined && height !== undefined) {
		border.style.top = `${top}px`;
		border.style.height = `${height}px`;
	}
	frame.append(border);
	return border;
}

function alignVisibleFormBorders(surface: HTMLElement, profile: PrintProfile): void {
	const eqTable = surface.querySelector<HTMLElement>('.legacy-form-paper > .legacy-root-table');
	if (eqTable) {
		eqTable.style.width = `${legacyEqTableWidth}px`;
		eqTable.style.minWidth = `${legacyEqTableWidth}px`;
		const width = legacyEqTableWidth * Number(profile.scale);
		addFormBorder(eqTable.closest<HTMLElement>('.legacy-container')!, `calc((100% - ${width}px) / 2)`);
	}
	for (const content of surface.querySelectorAll<HTMLElement>('.withholding-print-page > .withholding-print-page-content')) {
		const frame = content.parentElement!;
		const frameBounds = frame.getBoundingClientRect();
		const zoom = Number(frame.style.getPropertyValue('--withholding-page-scale'));
		const bounds = visibleFormBounds(content);
		const remittanceGrid = content.querySelector('.remittance-box.outer')?.getBoundingClientRect();
		const { left, right } = remittanceGrid ?? bounds;
		const { top, bottom } = bounds;
		const centerOffset = (frameBounds.left + frameBounds.right - left - right) / 2;
		// The remittance canvas and raster templates can extend past the printed outline.
		const visibleFields = remittanceGrid ? '.remittance-template > *, [data-field-id]'
			: content.matches('.legacy-1700-ocr, .legacy-1701-ocr, .corporate-ocr')
				? '[data-legacy-print-id], [data-corporate-field]' : null;
		const boxes = visibleFields
			? [...content.querySelectorAll(visibleFields)]
				.map(element => element.getBoundingClientRect()).filter(box => box.width > 0)
			: printContentBoxes(content);
		const minOffset = Math.min(0, frameBounds.left - Math.min(left, ...boxes.map(box => box.left)));
		const maxOffset = Math.max(0, frameBounds.right - Math.max(right, ...boxes.map(box => box.right)));
		const offset = Math.min(maxOffset, Math.max(minOffset, centerOffset));
		// Move the fitted form without changing its proportions or clipping its contents.
		content.style.translate = `${offset / zoom}px`;
		const insetStart = left + offset - frameBounds.left;
		const insetEnd = frameBounds.right - right - offset;
		const liveFrame = content.querySelector<HTMLElement>('[data-print-live-border]');
		if (liveFrame) {
			// Draw the outline against the live frame after Chromium lays out the tables.
			liveFrame.style.position = 'relative';
			const inset = `${-parseFloat(getComputedStyle(liveFrame).borderTopWidth) * zoom}px`;
			// Leave a full-width stroke inside the sheet even if Chromium rounds the source border down.
			const outline = addFormBorder(liveFrame, '-1px');
			outline.style.insetBlock = inset;
			outline.style.zoom = String(1 / zoom);
		} else {
			addFormBorder(frame, `${insetStart}px ${insetEnd}px`, top - frameBounds.top, bottom - top);
		}
	}
}

// At fractional WebView zoom these dense rows need different rounding allowances on each paper.
const mixedScheduleAllowance = { letter: 46, a4: 38, long: 46, legal: 30 };

function fitPages(surface: HTMLElement, profile: PrintProfile, status: string, title: string, formCode: string, centerBusinessTaxPages: boolean, showHeaderFooter: boolean): void {
	const margins = profile.margin.split(/\s+/).map(printLengthInPixels);
	const width = printLengthInPixels(profile.width) - 2 * (margins[1] ?? margins[0]);
	const height = printLengthInPixels(profile.height) - 2 * margins[0] - 0.5;
	const landscapeWidth = printLengthInPixels(profile.height) - 2 * (margins[1] ?? margins[0]);
	const landscapeHeight = printLengthInPixels(profile.width) - 2 * margins[0] - 0.5;
	const footerDate = formatReportDate();
	const pages = [...surface.querySelectorAll<HTMLElement>('.withholding-print-page-content')];
	const mixedIncome = ['1702MX', '1702MXv2018', '1702MXv2018C'].includes(formCode);
	const fitIndependently = mixedIncome || formCode === '1603Qv2018';
	const uniformMixedWidth = formCode === '1702MXv2018' || formCode === '1702MXv2018C';
	let frontPageWidth = 0;
	for (const [index, page] of pages.entries()) {
		const mixedSchedule = uniformMixedWidth && page.dataset.sourcePage === '2';
		if (uniformMixedWidth) page.querySelector('.corporate-source-frame')?.setAttribute('data-print-live-border', '');
		const bounds = page.getBoundingClientRect();
		const children = printContentBoxes(page);
		const artwork = page.classList.contains('legacy-1701-ocr');
		const landscape = artwork && page.dataset.sourcePage === '12';
		const pageWidth = landscape ? landscapeWidth : width;
		const pageHeight = landscape ? landscapeHeight : height;
		const compactAlcoholArtwork = page.dataset.packagedCode === '2200A' && page.dataset.packagePage?.startsWith('image');
		const chromeBand = fitIndependently && !showHeaderFooter ? 0 : compactAlcoholArtwork ? 18 : 0.36 * 96;
		// Dense tables can grow when Chromium renders the WebView's measured HTML.
		const availableHeight = pageHeight - chromeBand * 2;
		let rendererAllowance = mixedSchedule ? mixedScheduleAllowance[profile.size] : 0;
		if (profile.size === 'letter' && formCode === '1601FQ') rendererAllowance = availableHeight * 0.06;
		if (profile.size === 'letter' && formCode === '1603Qv2018' && index === 0) rendererAllowance = 0.1 * 96;
		const contentHeight = availableHeight - rendererAllowance;
		// Match the printed frames even when the source pages have different widths.
		const matchFrontPageWidth = page.dataset.packagedCode === '1704'
			|| page.dataset.packagedCode === '1707' || page.dataset.packagedCode === '1707v2018'
			|| page.dataset.packagedCode === '1707v2021' || page.dataset.packagedCode === '1707Av2021'
			|| page.dataset.packagedCode === '1800'
			|| page.dataset.packagedCode === '1800v2018' || page.dataset.packagedCode === '1801'
			|| page.dataset.packagedCode === '1801v2018' || page.dataset.packagedCode === '2000v2018'
			|| page.dataset.packagedCode === '2000OT' || page.dataset.packagedCode === '2000OTv2018'
			|| page.dataset.packagedCode === '2200Av2020' || page.dataset.packagedCode === '2200AN'
			|| page.dataset.packagedCode === '2200ANv2018' || page.dataset.packagedCode === '2200Cv2018'
			|| page.dataset.packagedCode === '2200M' || page.dataset.packagedCode === '2200Mv2018'
			|| page.dataset.packagedCode === '2200P' || page.dataset.packagedCode === '2200Pv2020'
			|| page.dataset.packagedCode === '2200Tv2020' || page.dataset.packagedCode === '2200S';
		const sourceScheduleContinuation = page.querySelector(':scope > .packaged-source-schedule');
		const paper = sourceScheduleContinuation ? page : matchFrontPageWidth ? page.querySelector('#formPaper') : null;
		const matchScheduleWidth = page.dataset.sourcePage === '2'
			|| ((page.dataset.packagedCode === '1800' || page.dataset.packagedCode === '2200Av2020'
				|| page.dataset.packagedCode === '2200Tv2020') && page.dataset.sourcePage === '3');
		const preferredScale = fitIndependently ? 1 : paper && frontPageWidth && (sourceScheduleContinuation || matchScheduleWidth)
			? frontPageWidth / paper.getBoundingClientRect().width : Number(profile.scale);
		const sourceWidth = Math.max(artwork ? bounds.width : page.scrollWidth, ...children.map(child => child.right - bounds.left), bounds.width, 1);
		const sourceHeight = Math.max(artwork ? bounds.height : page.scrollHeight, ...children.map(child => child.bottom - bounds.top), bounds.height, 1);
		// These dense tables measure shorter after zoom. Try the front-page scale
		// first and let the mounted fit check below shrink it if the content actually overflows.
		const heightScale = (page.dataset.packagedCode === '1801v2018' || page.dataset.packagedCode === '2000v2018'
			|| page.dataset.packagedCode === '2200Av2020' || page.dataset.packagedCode === '2200Tv2020')
			&& matchScheduleWidth && frontPageWidth > 0
			? preferredScale : contentHeight / sourceHeight;
		const frame = document.createElement('section');
		frame.className = 'withholding-print-page';
		frame.dataset.sourcePage = page.dataset.sourcePage;
		if (landscape) frame.dataset.printOrientation = 'landscape';
		frame.style.setProperty('--withholding-page-width', `${pageWidth}px`);
		frame.style.setProperty('--withholding-page-height', `${pageHeight}px`);
		frame.style.setProperty('--withholding-chrome-band', `${chromeBand}px`);
		frame.style.setProperty('--withholding-source-width', `${sourceWidth}px`);
		frame.style.setProperty('--withholding-page-scale', String(Math.min(pageWidth / sourceWidth, heightScale, preferredScale)));
		page.before(frame);
		frame.append(page);
		if (showHeaderFooter) {
			const header = document.createElement('div');
			header.className = 'pdf-report-header withholding-page-header';
			header.setAttribute('aria-hidden', 'true');
			const formNumber = document.createElement('span');
			formNumber.textContent = formatReportFormNumber(title);
			const pageNumber = document.createElement('span');
			pageNumber.textContent = `Page ${index + 1} of ${pages.length}`;
			header.append(formNumber, pageNumber);

			const footer = document.createElement('div');
			footer.className = 'pdf-report-footer withholding-page-footer';
			footer.setAttribute('aria-hidden', 'true');
			const source = document.createElement('span');
			source.className = 'pdf-report-source';
			source.setAttribute('data-pdf-path', '');
			source.textContent = 'TaxMate PH';
			const date = document.createElement('span');
			date.textContent = footerDate;
			footer.append(source, date);
			frame.append(header, footer);
		}
		// Layout zoom can change table row rounding and line wrapping. Fit the
		// final mounted geometry, rather than assuming scaled source dimensions.
		const packaged = page.classList.contains('packaged-print-page');
		const standardAttempts = 6;
		for (let attempt = 0; attempt < (packaged || fitIndependently ? 16 : standardAttempts); attempt++) {
			if (uniformMixedWidth) setPrintedValueSize(page, profile.size);
			const box = page.getBoundingClientRect();
			const descendants = printContentBoxes(page);
			let actualWidth = Math.max(box.width, ...descendants.map(child => child.right - box.left));
			if (fitIndependently) {
				const outline = visibleFormBounds(page);
				const center = (outline.left + outline.right) / 2;
				actualWidth = 2 * Math.max(...[box, ...descendants].flatMap(child => [center - child.left, child.right - center]));
			}
			const actualHeight = Math.max(box.height, ...descendants.map(child => child.bottom - box.top));
			const retryFit = fitIndependently && attempt >= standardAttempts;
			// Dense schedules can reflow in small steps at fractional zoom.
			if (retryFit && actualWidth <= pageWidth + 1 && actualHeight <= contentHeight + 1) break;
			const correction = Math.min((pageWidth - 0.5) / actualWidth, (contentHeight - 0.5) / actualHeight, 1);
			if (correction >= 1) break;
			const scale = Number(frame.style.getPropertyValue('--withholding-page-scale'));
			frame.style.setProperty('--withholding-page-scale', String(scale * (packaged || retryFit ? Math.min(correction, 0.99) : correction)));
		}
		if (matchFrontPageWidth && paper && page.dataset.sourcePage === '1') {
			frontPageWidth = paper.getBoundingClientRect().width;
		}
		if (centerBusinessTaxPages && !page.querySelector('#formPaper')) {
			const box = page.getBoundingClientRect();
			const visible = [box, ...printContentBoxes(page)];
			const leftEdge = Math.min(...visible.map(child => child.left));
			const rightEdge = Math.max(...visible.map(child => child.right));
			const scale = Number(frame.style.getPropertyValue('--withholding-page-scale'));
			page.style.left = `${(pageWidth / 2 - ((leftEdge + rightEdge) / 2 - box.left)) / scale}px`;
		}
		if (uniformMixedWidth) setPrintedValueSize(page, profile.size);
		const fitted = page.getBoundingClientRect();
		const fittedChildren = printContentBoxes(page);
		if (Math.max(fitted.width, ...fittedChildren.map(child => child.right - fitted.left)) > pageWidth + 1 ||
			Math.max(fitted.height, ...fittedChildren.map(child => child.bottom - fitted.top)) > contentHeight + 1) {
			throw new Error(`${title}, page ${index + 1}: print layout exceeds the reserved page content area.`);
		}
		if (status === 'Draft') {
			const watermark = document.createElement('div');
			watermark.className = 'withholding-print-draft';
			watermark.setAttribute('aria-hidden', 'true');
			watermark.textContent = 'DRAFT';
			frame.append(watermark);
		}
	}
	// Use the most constrained original page's fit throughout the return.
	const originalPages = uniformMixedWidth ? pages : [...surface.querySelectorAll<HTMLElement>('.withholding-print-page > :is(.withholding-print-page-content:not(.original-continuation, .wh-continuation-page, .corporate-ocr, .packaged-print-page), .stock-2018-continuation, .packaged-print-page[data-packaged-code="2200Tv2020"])')];
	const sourcePages = originalPages.flatMap(content => {
		const paper = content.querySelector<HTMLElement>('#formPaper, .corporate-source-frame')
			?? (content.matches('.corporate-source-sheet') ? content : null);
		return paper ? [{ frame: content.parentElement!, content, paper }] : [];
	});
	if (sourcePages.length && (!fitIndependently || uniformMixedWidth)) {
		let commonScale = Math.min(...sourcePages.map(({ frame }) => Number(frame.style.getPropertyValue('--withholding-page-scale'))));
		const layouts = sourcePages.map(({ frame, content, paper }) => {
			frame.style.setProperty('--withholding-page-scale', String(commonScale));
			const box = content.getBoundingClientRect();
			const paperBounds = paper.getBoundingClientRect();
			const center = (paperBounds.left + paperBounds.right) / 2;
			const bounds = [box, ...printContentBoxes(content)];
			// Reserve wrapper overflow on both sides of the visible frame so moving
			// the complete layout cannot clip an ancestor table or its border.
			const radius = Math.max(...bounds.flatMap(child => [center - child.left, child.right - center])) / commonScale;
			return { frame, content, center: (center - box.left) / commonScale, radius };
		});
		commonScale = Math.min(commonScale, ...layouts.map(layout => (width - 0.5) / (2 * layout.radius)));
		for (const { frame, content, center } of layouts) {
			frame.style.setProperty('--withholding-page-scale', String(commonScale));
			content.style.left = `${width / (2 * commonScale) - center}px`;
		}
	}
	if (!pages.length && status === 'Draft') {
		const watermark = document.createElement('div');
		watermark.className = 'pdf-draft-watermark';
		watermark.setAttribute('aria-hidden', 'true');
		watermark.textContent = 'DRAFT';
		surface.append(watermark);
	}
}

function alignNativeIncomePages(surface: HTMLElement): void {
	const pages = [...surface.querySelectorAll<HTMLElement>('.withholding-print-page')].filter(frame =>
		/^\d+$/.test(frame.dataset.sourcePage ?? '') && frame.querySelector('.individual-income-sheet:not(.legacy-1700-ocr, .legacy-1701-ocr)')
	);
	if (pages.length < 2) return;
	// Side-by-side pages of one return should have the same print magnification.
	const commonScale = Math.min(...pages.map(frame => Number(frame.style.getPropertyValue('--withholding-page-scale'))));
	for (const frame of pages) frame.style.setProperty('--withholding-page-scale', String(commonScale));
}

/** Extend the declared print rules after page fitting so table layout stays intact. */
function connectPrintSectionDividers(surface: HTMLElement): void {
	for (const divider of surface.querySelectorAll<HTMLElement>('[data-print-section-divider]')) {
		const frame = divider.closest<HTMLElement>('#formPaper, .corporate-source-frame');
		const page = divider.closest<HTMLElement>('.withholding-print-page-content');
		if (!frame || !page) continue;
		const thickness = Number(divider.dataset.printSectionDivider);
		const scale = Number(page.parentElement?.style.getPropertyValue('--withholding-page-scale')) || 1;
		const source = divider.getBoundingClientRect();
		if (!source.width || thickness <= 0) continue;
		const pageBounds = page.getBoundingClientRect();
		const pageStyle = getComputedStyle(page);
		const frameBounds = frame.getBoundingClientRect();
		const frameStyle = getComputedStyle(frame);
		// The absolutely positioned rule starts at the page's padding box.
		const pageBorderLeft = parseFloat(pageStyle.borderLeftWidth);
		const top = (source.top - pageBounds.top) / scale - parseFloat(pageStyle.borderTopWidth);
		// Overlap the inner frame edge slightly to cover subpixel rounding in PDF output.
		const left = (frameBounds.left - pageBounds.left) / scale - pageBorderLeft + parseFloat(frameStyle.borderLeftWidth) - 0.5;
		const right = (frameBounds.right - pageBounds.left) / scale - pageBorderLeft - parseFloat(frameStyle.borderRightWidth) + 0.5;
		const rule = document.createElement('div');
		rule.dataset.printConnectedDivider = '';
		rule.setAttribute('aria-hidden', 'true');
		rule.style.cssText = `position:absolute;z-index:1;left:${left}px;top:${top}px;width:${right - left}px;border-top:${thickness}px solid #000`;
		page.append(rule);
	}
}

/** Keep a populated return value inside its source box, including split TINs and ZIP codes. */
function fitIncomePrintedValues(surface: HTMLElement, fieldSelector = "[data-income-field]"): void {
	const context = document.createElement('canvas').getContext('2d');
	if (!context) return;
	for (const control of surface.querySelectorAll<HTMLElement>(
		`${fieldSelector}:not([type="radio"]):not([type="checkbox"])`
	)) {
		const value = control instanceof HTMLSelectElement ? control.selectedOptions[0]?.text ?? '' :
			control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement ? control.value : control.textContent ?? '';
		if (!value || !control.clientWidth) continue;
		const style = getComputedStyle(control);
		const initialSize = parseFloat(style.fontSize);
		context.font = `400 ${initialSize}px Arial`;
		const transformed = style.textTransform === 'uppercase' ? value.toUpperCase() : value;
		const textWidth = context.measureText(transformed).width;
		const reserved = control instanceof HTMLSelectElement ? 20 : 3;
		const available = control.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - reserved;
		if (textWidth > available && available > 0) control.style.setProperty('font-size', `${initialSize * available / textWidth}px`, 'important');
	}
}

/** Export a return through its source-specific printable layout. */
export async function buildReturnReport(
	definition: FormDefinition,
	values: Record<string, string>,
	status: string,
	paperSize: PrintPaperSize,
	{ showHeaderFooter = true, onProgress }: {
		showHeaderFooter?: boolean;
		onProgress?: (completedSteps: number, stage: string) => void;
	} = {}
): Promise<string> {
	const income = getIndividualIncomeForm(definition.code);
	const corporate = getCorporateIncomeForm(definition.code);
	const legacy1700 = income?.code === '1700';
	const legacy1701 = income?.code === '1701';
	const paperProfile = getPrintProfile(paperSize);
	const businessTax = getBusinessTaxForm(definition.code);
	const profile = businessTax || legacy1700 || legacy1701 ? { ...paperProfile, scale: '1' } : paperProfile;
	const namedPage = legacy1701 ? `
		@page bir-1701-landscape { size: ${profile.height} ${profile.width}; margin: ${profile.margin}; }
		.withholding-print-page[data-print-orientation='landscape'] { page: bir-1701-landscape; }
	` : '';
	const packagedTax = businessTax?.printLayout === 'workpaper' ? await import('#lib/forms/business-tax/printing/packaged-tax-print.ts') : undefined;
	const businessTaxPrint = businessTax ? await import('#lib/forms/business-tax/printing/business-tax-print.ts') : undefined;
	const [PrintComponent, styles] = packagedTax ? [undefined, `${businessTaxPrint!.businessTaxPrintStyles}\n${packagedTax.packagedTaxPrintStyles}`] as const
		: businessTaxPrint ? [undefined, businessTaxPrint.businessTaxPrintStyles] as const : corporate ? [undefined, corporatePaperStyles] as const : income
		? [undefined, legacy1700 ? legacy1700PrintStyles : individualIncomePaperStyles] as const
		: await Promise.all([getWithholdingPrintComponent(definition.code), getWithholdingPrintStyles(definition.code)]);
	onProgress?.(1, 'Embedding print assets');
	const fontStyle = document.createElement('style');
	fontStyle.textContent = arimoFontFaceCss;
	document.head.append(fontStyle);
	const host = document.createElement('div');
	host.className = 'withholding-render-host';
	const sheetStyle = document.createElement('style');
	sheetStyle.textContent = `.print-measure-surface { all: initial; display: block; font: 12px Arial, Helvetica, sans-serif; line-height: normal; letter-spacing: normal; }\n${arimoFontFaceCss}\n${styles}`;
	const surface = document.createElement('div');
	surface.className = 'print-measure-surface';
	// Measure with the same standalone cascade as the exported document. Application
	// resets must not influence the source form's table and text geometry.
	host.style.cssText = 'position:fixed;left:-100000px;top:0;width:1200px;visibility:hidden;pointer-events:none';
	// The shadow DOM isolates selectors, but ancestor zoom still scales its DOMRects.
	// Keep those measurements in the same units as the widths written into the PDF HTML.
	const documentZoom = (parseFloat(getComputedStyle(document.documentElement).zoom) || 1) *
		(parseFloat(getComputedStyle(document.body).zoom) || 1);
	if (documentZoom !== 1) host.style.zoom = String(1 / documentZoom);
	const root = host.attachShadow({ mode: 'open' });
	root.append(sheetStyle, surface);
	document.body.append(host);
	let component: ReturnType<typeof mount> | undefined;
	try {
		const calculated = calculateReturn(definition.code, values);
		if (businessTax && packagedTax) {
			const [vertical, horizontal = vertical] = profile.margin.split(/\s+/).map(printLengthInPixels);
			await document.fonts.load('13px Arimo');
			await packagedTax.renderPackagedTaxPaper(surface, businessTax, calculated,
				printLengthInPixels(profile.width) - 2 * horizontal - 2,
				printLengthInPixels(profile.height) - 2 * vertical - 2 * 0.36 * 96 - 12);
		} else if (businessTax && businessTaxPrint) {
			await businessTaxPrint.renderBusinessTaxPaper(surface, businessTax, calculated);
		} else if (corporate) {
			await renderCorporatePaper(surface, corporate, calculated);
		} else if (income) {
			const template = document.createElement('template');
			template.innerHTML = await loadIndividualIncomePaper(definition.code);
			if (legacy1700) {
				const print = document.createElement('template');
				print.innerHTML = await loadIndividualIncomePaper('1700-ocr');
				renderLegacy1700Print(print.content, template.content, income, calculated);
				surface.append(print.content);
			} else {
				surface.append(template.content);
				expandJuneActivityPaper(surface, income, calculated);
				expandRevisedActivityPaper(surface, income, calculated);
				renderIndividualIncomeValues(surface, income, calculated);
				if (legacy1701) {
					const print = document.createElement('template');
					print.innerHTML = await loadIndividualIncomePaper('1701-ocr');
					renderLegacy1701Print(print.content, surface);
					for (const page of print.content.querySelectorAll<HTMLElement>('[data-income-page]')) {
						surface.querySelector(`[data-income-page="${page.dataset.incomePage}"]`)?.replaceWith(page);
					}
				}
			}
			const pages = new Set(visiblePaperPages(surface, income, calculated));
			for (const page of surface.querySelectorAll<HTMLElement>('[data-income-page]')) {
				if (!pages.has(page)) {
					page.remove();
					continue;
				}
				page.classList.add('withholding-print-page-content');
				page.dataset.sourcePage = page.dataset.incomePage;
				if (!legacy1700 && !legacy1701) page.dataset.incomePrintFrame = income.code;
			}
		} else if (PrintComponent) {
			component = mount(PrintComponent, { target: surface, props: { values: calculated } });
		}
		await tick();
		if (!businessTax) fitPrintedBranchCodes(surface);
		const mastheads = surface.querySelectorAll<HTMLImageElement>(mastheadSelector);
		const rasterMasthead = surface.querySelector<HTMLImageElement>(
			'[data-form-code="1621"][data-source-page="1"] > img[data-form-1621-artwork], img[src$="/for-printing-2200-s-pg1.png"]'
		);
		const embedded = await embedAssets(surface, styles);
		onProgress?.(2, 'Laying out pages');
		sheetStyle.textContent = `.print-measure-surface { all: initial; display: block; font: 12px Arial, Helvetica, sans-serif; line-height: normal; letter-spacing: normal; }\n${arimoFontFaceCss}\n${embedded.styles}`;
		await document.fonts.load('12px Arimo');
		await waitForLayout(surface);
		onProgress?.(3, 'Preparing document');
		if (!legacy1700) {
			if (income) renderIncomePrintChoices(surface, income);
			snapshotControls(surface);
			if (!businessTax) fitValues(surface);
			normalizeRadioControls(surface);
		}
		if (legacy1700 || legacy1701) fitLegacyIncomePrintValues(surface);
		if (!income && !corporate && !businessTax) {
			for (let pass = 0; pass < 3; pass++) {
				fitSourceFrames(surface);
				alignSourceSections(surface);
			}
			fitSourceFrames(surface);
		}
		const formNumber = definition.code === '2550Qv2024' ? '2550Qv2024-Q'
			: businessTax ? businessTaxFormNumber(businessTax.code)
			: income ? income.code.replace(/v\d{4}$/, '') : definition.code;
		const title = `BIR Form ${formNumber}`;
		if (definition.code === '2550Qv2024') {
			const [vertical, horizontal = vertical] = profile.margin.split(/\s+/).map(printLengthInPixels);
			businessTaxPrint?.paginateRevisedVatSchedules(surface, printLengthInPixels(profile.width) - 2 * horizontal,
				printLengthInPixels(profile.height) - 2 * vertical - 2 * 0.36 * 96 - 0.5);
		}
		fitPages(surface, profile, status, title, definition.code, Boolean(businessTax), showHeaderFooter);
		if (income) alignNativeIncomePages(surface);
		setPrintedValueSize(surface, paperSize);
		if (definition.code === '0619E') fit0619ETaxpayerName(surface);
		if (income && !legacy1700) fitIncomePrintedValues(surface);
		if (corporate) fitIncomePrintedValues(surface, '.corporate-source-sheet:not(.corporate-ocr) [data-corporate-field]');
		if (corporate && paperSize === 'legal') expandLegalMixedSchedule(surface, mixedScheduleAllowance.legal);
		businessTaxPrint?.fitBusinessTaxValues(surface);
		connectPrintSectionDividers(surface);
		alignVisibleFormBorders(surface, profile);
		packagedTax?.fitPackagedImageTextToFrame(surface);
		centerFormMastheads(mastheads);
		if (rasterMasthead && definition.code === '1621') centerRasterMasthead(rasterMasthead, [689, 98, 1103, 180, 918.5]);
		if (rasterMasthead && definition.code === '2200S') centerRasterMasthead(rasterMasthead, [665, 48, 1046, 124, 844.5]);
		return buildPrintHtml({
			title,
			profile: definition.code === '1601EQ' ? profile : { ...profile, scale: '1' },
			bodyHtml: `<div class="print-export-root${income || corporate || businessTax ? ' withholding-print' : ''}">${surface.innerHTML}</div>`,
			styleHtml: `<style>${embedded.styles}${namedPage}</style>`,
			assets: embedded.assets,
			showChrome: showHeaderFooter
		});
	} finally {
		try {
			if (component) await unmount(component);
		} finally {
			host.remove();
			fontStyle.remove();
		}
	}
}

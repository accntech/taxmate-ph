import { readFileSync } from 'node:fs';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '../../../src/lib/effect/run-promise-with-cause';
import { Device, Matrix, PDFDocument, Rect, type ColorSpace, type Path, type PDFPage, type Point, type StructuredText } from 'mupdf';

export interface PdfBox {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

interface PdfDrawing extends PdfBox {
	fill: number[] | null;
	stroke: number[] | null;
	onlyCurves: boolean;
	segmentCount: number;
	isRectangle: boolean;
}

interface PdfText extends PdfBox {
	text: string;
	size: number;
}

export interface PdfInspectionPage {
	width: number;
	height: number;
	drawings: PdfDrawing[];
	images: PdfBox[];
	text: PdfText[];
	words: PdfText[];
	lines: PdfText[][];
}

function box(points: Point[]): PdfBox {
	return {
		x0: Math.min(...points.map(([x]) => x)), y0: Math.min(...points.map(([, y]) => y)),
		x1: Math.max(...points.map(([x]) => x)), y1: Math.max(...points.map(([, y]) => y))
	};
}

function fromRect([x0, y0, x1, y1]: Rect): PdfBox {
	return { x0, y0, x1, y1 };
}

function rgb(space: ColorSpace, color: number[]): number[] {
	return space.isGray() ? [color[0], color[0], color[0]] : color;
}

function describeDrawing(path: Path, matrix: Matrix) {
	const points: Point[] = [];
	let moves = 0;
	let lines = 0;
	let curves = 0;
	const append = (x: number, y: number) => points.push([
		matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]
	]);
	path.walk({
		moveTo(x, y) { moves++; append(x, y); },
		lineTo(x, y) { lines++; append(x, y); },
		curveTo(x1, y1, x2, y2, x3, y3) { curves++; append(x1, y1); append(x2, y2); append(x3, y3); }
	});
	if (!points.length) return;
	const bounds = box(points);
	const isRectangle = moves === 1 && !curves && (lines === 3 || lines === 4)
		&& new Set(points.map((point) => point.join(','))).size === 4
		&& points.every(([x, y]) => (x === bounds.x0 || x === bounds.x1) && (y === bounds.y0 || y === bounds.y1));
	return { ...bounds, isRectangle, onlyCurves: lines === 0 && curves > 0, segmentCount: lines + curves };
}

function combineText(chars: PdfText[]): PdfText {
	return {
		...box(chars.flatMap(({ x0, y0, x1, y1 }): Point[] => [[x0, y0], [x1, y1]])),
		text: chars.map(({ text }) => text).join(''), size: chars[0].size
	};
}

export function findPdfText(page: PdfInspectionPage, phrase: string): PdfText[] {
	const query = phrase.toLowerCase();
	return page.lines.flatMap((line) => {
		const text = line.map(({ text }) => text).join('').toLowerCase();
		const matches: PdfText[] = [];
		let offset = text.indexOf(query);
		while (offset !== -1) {
			matches.push(combineText(line.slice(offset, offset + phrase.length)));
			offset = text.indexOf(query, offset + phrase.length);
		}
		return matches;
	});
}

function withPdfResource<R extends { destroy(): void }, A>(resource: R, read: (resource: R) => A): A {
	try {
		return read(resource);
	} finally {
		resource.destroy();
	}
}

function drawingDevice(drawings: PdfDrawing[], images: PdfBox[]): Device {
	return new Device({
		fillPath(path, _evenOdd, matrix, space, color) {
			const shape = describeDrawing(path, matrix);
			if (shape) drawings.push({ ...shape, fill: rgb(space, color), stroke: null });
		},
		strokePath(path, _stroke, matrix, space, color) {
			const shape = describeDrawing(path, matrix);
			if (!shape) return;
			const previous = drawings.at(-1);
			const stroke = rgb(space, color);
			if (previous?.fill && !previous.stroke && previous.segmentCount === shape.segmentCount
				&& previous.x0 === shape.x0 && previous.y0 === shape.y0 && previous.x1 === shape.x1 && previous.y1 === shape.y1) {
				previous.stroke = stroke;
			} else {
				drawings.push({ ...shape, fill: null, stroke });
			}
		},
		fillImage(_image, matrix) {
			images.push(fromRect(Rect.transform([0, 0, 1, 1], matrix)));
		}
	});
}

function readText(structured: StructuredText) {
	const text: PdfText[] = [];
	const words: PdfText[] = [];
	const lines: PdfText[][] = [];
	let line: PdfText[] = [];
	let word: PdfText[] = [];
	let span: PdfText[] = [];
	let fontName = '';
	structured.walk({
		beginLine() { line = []; },
		onChar(character, _origin, font, size, quad) {
			const glyph = { ...box([[quad[0], quad[1]], [quad[2], quad[3]], [quad[4], quad[5]], [quad[6], quad[7]]]), text: character, size };
			line.push(glyph);
			if (/\s/.test(character)) {
				if (word.length) words.push(combineText(word));
				word = [];
			} else {
				word.push(glyph);
			}
			const name = font.getName();
			if (span.length && (name !== fontName || size !== span[0].size)) {
				text.push(combineText(span));
				span = [];
			}
			span.push(glyph);
			fontName = name;
		},
		endLine() {
			if (line.length) lines.push(line);
			if (word.length) words.push(combineText(word));
			if (span.length) text.push(combineText(span));
			word = [];
			span = [];
		}
	});
	return { text, words, lines };
}

function inspectPage(page: PDFPage): PdfInspectionPage {
	const [x0, y0, x1, y1] = page.getBounds();
	const drawings: PdfDrawing[] = [];
	const images: PdfBox[] = [];
	withPdfResource(drawingDevice(drawings, images), device => {
		try {
			page.run(device, Matrix.identity);
		} finally {
			device.close();
		}
	});
	const contents = withPdfResource(page.toStructuredText(''), readText);
	return { width: x1 - x0, height: y1 - y0, drawings, images, ...contents };
}

export function inspectPdf(source: Uint8Array | string): Promise<PdfInspectionPage[]> {
	return runPromiseWithCause(Effect.try(() => {
		const bytes = typeof source === 'string' ? readFileSync(source) : source;
		return withPdfResource(new PDFDocument(bytes), document => Array.from(
			{ length: document.countPages() },
			(_, index) => withPdfResource(document.loadPage(index), inspectPage)
		));
	}));
}

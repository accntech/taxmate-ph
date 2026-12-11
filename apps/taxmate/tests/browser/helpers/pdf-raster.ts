import { execFileSync } from 'node:child_process';

type PixelCrop = { x: number; y: number; width: number; height: number };

export function rasterizePdfPage(
	source: Uint8Array | string,
	page: number,
	dpi: number,
	crop?: PixelCrop,
	grayscale = false
): { width: number; height: number; pixels: Buffer } {
	const args = ['-f', String(page), '-l', String(page), '-singlefile', '-r', String(dpi)];
	if (grayscale) args.push('-gray');
	if (crop) {
		args.push('-x', String(crop.x), '-y', String(crop.y), '-W', String(crop.width), '-H', String(crop.height));
	}
	const image = execFileSync('pdftoppm', [...args, typeof source === 'string' ? source : '-'], {
		input: typeof source === 'string' ? undefined : source,
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10_000
	});
	// Poppler writes a binary Netpbm image to stdout when no output prefix is supplied.
	const header = /^(P[56])\n(\d+) (\d+)\n255\n/.exec(image.toString('ascii', 0, 64));
	if (!header || header[1] !== (grayscale ? 'P5' : 'P6')) {
		throw new Error(`Page ${page}: expected a binary Poppler raster`);
	}
	const width = Number(header[2]);
	const height = Number(header[3]);
	const pixels = image.subarray(header[0].length);
	if (pixels.length !== width * height * (grayscale ? 1 : 3)) {
		throw new Error(`Page ${page}: Poppler raster dimensions do not match sample count`);
	}
	return { width, height, pixels };
}

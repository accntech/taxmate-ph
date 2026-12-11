import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import artworkPaths from '#lib/printing/legacy-print-artwork-paths.json';
import { loadLegacyPrintArtwork } from '#lib/printing/legacy-print-artwork.ts';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const [legacyImage] = Object.keys(artworkPaths);
const image = 'data:image/png;base64,iVBORw0KGgo=';
const directory = '/installed/eBIRForms';
const fetch = vi.fn<typeof globalThis.fetch>();

beforeEach(() => {
	vi.mocked(invoke).mockReset();
	fetch.mockReset();
	vi.stubGlobal('fetch', fetch);
	vi.stubGlobal('FileReader', class {
		result = image;
		onload?: () => void;

		readAsDataURL() {
			this.onload?.();
		}
	});
});

afterEach(() => vi.unstubAllGlobals());

it('embeds each bundled image once without consulting an old installation path', async () => {
	fetch.mockResolvedValue(new Response(new Blob([], { type: 'image/png' })));

	const assets = await Reflect.apply(loadLegacyPrintArtwork, undefined, [[legacyImage, legacyImage, image], directory]);

	expect(fetch).toHaveBeenCalledExactlyOnceWith(legacyImage, { redirect: 'error' });
	expect(invoke).not.toHaveBeenCalled();
	expect(assets).toEqual({ [legacyImage]: image });
});

it('rejects unmapped image URLs before fetching artwork', async () => {
	await expect(loadLegacyPrintArtwork(['https://example.test/form.png'])).rejects.toThrow(
		'Unrecognized legacy print image'
	);
	expect(fetch).not.toHaveBeenCalled();
});

it('rejects a bundled URL serving a non-image response', async () => {
	fetch.mockResolvedValue(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));

	await expect(loadLegacyPrintArtwork([legacyImage])).rejects.toThrow(
		'Could not load the legacy print image'
	);
});

it('checks the complete allowlist before any fetch and preserves transport rejection', async () => {
	await expect(loadLegacyPrintArtwork([legacyImage, 'unexpected'])).rejects.toThrow('Unrecognized legacy print image unexpected');
	expect(fetch).not.toHaveBeenCalled();
	const cause = new Error('offline');
	fetch.mockRejectedValue(cause);
	await expect(loadLegacyPrintArtwork([legacyImage])).rejects.toBe(cause);
});

it('reports missing artwork and the original FileReader error', async () => {
	fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
	await expect(loadLegacyPrintArtwork([legacyImage])).rejects.toThrow('Could not load the legacy print image');
	const cause = new Error('decode');
	vi.stubGlobal('FileReader', class {
		error = cause;
		onerror?: () => void;
		readAsDataURL() { this.onerror?.(); }
	});
	fetch.mockResolvedValueOnce(new Response(new Blob([], { type: 'image/jpeg' })));
	await expect(loadLegacyPrintArtwork([legacyImage])).rejects.toBe(cause);
});

it('starts distinct reads together and returns results in source order', async () => {
	const [first, second] = Object.keys(artworkPaths);
	let finish!: (response: Response) => void;
	fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
	fetch.mockResolvedValueOnce(new Response(new Blob([], { type: 'image/gif' })));
	const pending = loadLegacyPrintArtwork([first, second]);
	expect(fetch.mock.calls.map(([source]) => source)).toEqual([first, second]);
	finish(new Response(new Blob([], { type: 'image/png' })));
	expect(Object.keys(await pending)).toEqual([first, second]);
});

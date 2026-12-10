import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { UnknownException } from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '../../../src/lib/effect/run-promise-with-cause';
import { readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const mapFile = new URL('../../../src/lib/printing/legacy-print-artwork-paths.json', import.meta.url);
const sources = new Map(Object.entries(JSON.parse(readFileSync(mapFile, 'utf8')) as Record<string, string>));
const mimeTypes = new Map([
	['.png', 'image/png'],
	['.gif', 'image/gif'],
	['.jpg', 'image/jpeg'],
	['.jpeg', 'image/jpeg']
]);
function readArtwork(root: string, pathname: string): Effect.Effect<Parameters<Route['fulfill']>[0], UnknownException> {
	const asset = sources.get(pathname);
	if (!asset) return Effect.succeed({ status: 404 });
	const file = join(root, basename(root).toLowerCase() === 'img' ? asset.slice('img/'.length) : asset);
	return Effect.map(Effect.tryPromise(() => readFile(file)), body => ({
		contentType: mimeTypes.get(extname(file).toLowerCase()), body
	}));
}

/** Override the bundled artwork only when a comparison fixture is supplied. */
export async function seedLegacyPrintArtwork(page: Page) {
	const root = process.env.EBIRFORMS_PRINT_ARTWORK_DIR;
	if (!root) return;
	await page.route(url => url.pathname.startsWith('/forms/'), async route => {
		const response = await runPromiseWithCause(readArtwork(root, new URL(route.request().url()).pathname));
		await route.fulfill(response);
	});
}

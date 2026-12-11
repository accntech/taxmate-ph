import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import artworkPaths from './legacy-print-artwork-paths.json';

async function readBundledArtwork(source: string): Promise<readonly [string, string]> {
	const response = await fetch(source, { redirect: 'error' });
	const blob = response.ok ? await response.blob() : undefined;
	if (!blob || !/^image\/(?:png|jpeg|gif)$/.test(blob.type)) {
		throw new Error(`Could not load the legacy print image ${source}`);
	}
	const url = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
	return [source, url];
}

export function loadLegacyPrintArtwork(sources: Iterable<string>): Promise<Record<string, string>> {
	const entries = Effect.tryPromise(() => {
		const paths = Array.from(new Set(sources)).filter(source => !source.startsWith('data:'));
		for (const source of paths) {
			if (!Object.hasOwn(artworkPaths, source)) throw new Error(`Unrecognized legacy print image ${source}`);
		}
		return Promise.all(paths.map(readBundledArtwork));
	});
	return runPromiseWithCause(Effect.map(entries, Object.fromEntries));
}

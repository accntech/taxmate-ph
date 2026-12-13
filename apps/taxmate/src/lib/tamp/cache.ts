import { releaseSnapshot } from '#lib/release-cache.ts';
import { isTauri } from '@tauri-apps/api/core';
import { runMaintenanceCommand } from '#lib/tauri/maintenance-commands.ts';
import { parseDirectory } from './directory';

type Snapshot = { bytes: ArrayBuffer; savedAt: number; version: string | null };
export type Directory = ReturnType<typeof parseDirectory> & { savedAt: number | null; version: string | null };
const asset = '/tamp-data/taxpayers.json';

function snapshot(replacement?: Snapshot) {
	return releaseSnapshot<Snapshot>('taxmate.tamp', 'directory', 'current', replacement);
}

async function download() {
	if (isTauri()) return runMaintenanceCommand('download_tamp_taxpayers');
	const response = await fetch(asset, { cache: 'no-store', signal: AbortSignal.timeout(120_000) });
	if (!response.ok) throw new Error('Directory unavailable');
	return response.arrayBuffer();
}

async function releaseVersion() {
	if (isTauri()) return runMaintenanceCommand('tamp_release_version');
	const response = await fetch(asset, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
	const tag = response.headers.get('etag');
	if (!response.ok || !tag) throw new Error('Missing TAMP release version');
	return tag;
}

export async function cachedDirectory(): Promise<Directory | undefined> {
	try {
		const cached = await snapshot();
		if (cached?.bytes instanceof ArrayBuffer && Number.isFinite(cached.savedAt)) {
			return { ...parseDirectory(cached.bytes), savedAt: cached.savedAt, version: cached.version };
		}
	} catch {
		// Repair a corrupt cache or allow online use when storage is disabled.
	}
}

export async function refreshDirectory(current?: Directory): Promise<Directory> {
	// HEAD follows GitHub's redirect to the asset. Searches never leave this device.
	const version = await releaseVersion().catch(error => {
		if (current) throw error;
		return null;
	});
	if (version && current?.version === version) return current;

	const bytes = await download();
	const directory = parseDirectory(bytes);
	const savedAt = Date.now();
	try {
		await snapshot({ bytes, savedAt, version });
		return { ...directory, savedAt, version };
	} catch {
		return { ...directory, savedAt: null, version };
	}
}

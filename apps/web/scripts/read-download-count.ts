import { publicDownloadCount } from '../src/download-count';

export async function readDownloadCount(code: string, token: string, fetchFn = fetch): Promise<number | null> {
	if (!token || !/^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/.test(code)) return null;

	// GoatCounter defaults to one week. Include the entire history of the
	// overall event, excluding the separate platform and release events.
	const url = new URL(`https://${code}.goatcounter.com/api/v0/stats/total`);
	url.searchParams.set('start', '2026-12-16T00:00:00Z');
	url.searchParams.set('path_by_name', 'true');
	url.searchParams.set('include_paths', 'download');
	const response = await fetchFn(url, {
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
		redirect: 'error',
		signal: AbortSignal.timeout(10000),
	});
	if (!response.ok) throw new Error(`GoatCounter returned HTTP ${response.status}`);
	const { total_events: count } = await response.json();
	if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid GoatCounter event total');
	return publicDownloadCount(count);
}

if (import.meta.main) {
	const code = process.env.GOATCOUNTER_CODE?.trim().toLowerCase() ?? '';
	const token = process.env.GOATCOUNTER_API_TOKEN?.trim() ?? '';
	try {
		const count = await readDownloadCount(code, token);
		if (count !== null) console.log(`count=${count}`);
	} catch {
		console.error('Failed to read the GoatCounter download total. Check API access and availability.');
		process.exitCode = 1;
	}
}

export function publicDownloadCount(value: unknown): number | null {
	const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
	return typeof count === 'number' && Number.isSafeInteger(count) && count >= 100 ? count : null;
}

export function downloadLabel(): string | null {
	const count = publicDownloadCount(process.env.DOWNLOAD_COUNT);
	return count === null ? null : `${count.toLocaleString('en-PH')} downloads`;
}

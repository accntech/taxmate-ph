type SubmissionRecord = readonly [id: string, value: string | number | boolean];

export function formatSubmissionRecord(id: string, value: SubmissionRecord[1]): string {
	return `<div>${id}=${value}${id}=</div>`;
}

/** Keeps the raw text and per-form separator expected by the installer. */
export function formatSubmissionRecords(
	records: readonly SubmissionRecord[],
	separator: string,
	edition: '2012.0' | '2014.0'
): string {
	const body = records.map(([id, value]) => formatSubmissionRecord(id, value) + separator).join('');
	return `<?xml version='1.0'?>${separator}${body}${separator}All Rights Reserved BIR ${edition}`;
}

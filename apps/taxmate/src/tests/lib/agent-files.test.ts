import { afterEach, expect, test, vi } from 'vitest';
import { agentFileExport, agentFileImport, createAgentFileTransfers } from '#lib/agent-files.ts';

function result<T>(reply: { ok: boolean; result?: unknown }) {
	expect(reply).toMatchObject({ ok: true });
	return reply.result as T;
}

afterEach(() => vi.useRealTimers());

type FileChunk = { filename: string; size: number; base64: string; nextOffset?: number };

test('the file reader returns exact export bytes across chunk boundaries', async () => {
	vi.useFakeTimers();
	const element = {} as HTMLElement;
	const bytes = Uint8Array.from({ length: 100_000 }, (_, index) => index % 251);
	agentFileExport(async deliver => { deliver('listing.dat', bytes); })(element);
	const files = createAgentFileTransfers();
	const { fileId } = result<{ fileId: string }>(files.exportFile(element, {}));
	await vi.advanceTimersByTimeAsync(4 * 60_000);
	const received: Buffer[] = [];
	let offset: number | undefined = 0;
	while (offset !== undefined) {
		const part: FileChunk = result<FileChunk>(
			files.readFile('read_file', { fileId, offset })
		);
		expect(part).toMatchObject({ filename: 'listing.dat', size: bytes.length });
		received.push(Buffer.from(part.base64, 'base64'));
		offset = part.nextOffset;
		if (offset !== undefined) vi.advanceTimersByTime(4 * 60_000);
	}
	expect(received).toHaveLength(3);
	expect(Buffer.concat(received)).toEqual(Buffer.from(bytes));
	expect(files.readFile('release_file', { fileId })).toMatchObject({ ok: true });
	expect(files.readFile('read_file', { fileId, offset: 0 })).toMatchObject({ ok: false });
});

test('an accepted workbook chunk refreshes the upload idle deadline', async () => {
	vi.useFakeTimers();
	const element = {} as HTMLElement;
	const receive = vi.fn(async (_file: File) => {});
	agentFileImport(receive)(element);
	const files = createAgentFileTransfers();
	const { uploadId } = result<{ uploadId: string }>(files.uploadFile(element, 'begin_upload', { filename: 'listing.xlsx', size: 2 }));
	vi.advanceTimersByTime(4 * 60_000);
	expect(files.uploadFile(element, 'upload_chunk', { uploadId, offset: 0, base64: 'YQ==' })).toMatchObject({ ok: true });
	vi.advanceTimersByTime(4 * 60_000);
	expect(files.uploadFile(element, 'upload_chunk', { uploadId, offset: 1, base64: 'Yg==' })).toMatchObject({ ok: true });
	expect(receive).toHaveBeenCalledTimes(1);
	await expect(receive.mock.calls[0][0].text()).resolves.toBe('ab');
});

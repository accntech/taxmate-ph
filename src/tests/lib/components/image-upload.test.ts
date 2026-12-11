import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { uploadToCloudinary } from '#lib/components/ui/image-upload-dialog/cloudinary-upload.ts';
import { validateImageResponse } from '#lib/components/ui/image-upload-dialog/source-url-helpers.ts';

class RequestDouble {
	upload: { onprogress?: (event: Partial<ProgressEvent>) => void } = {};
	status = 200;
	responseText = '';
	open = vi.fn();
	send = vi.fn();
	abort = vi.fn();
	declare onload: () => void;
	declare onerror: () => void;
}
let xhr: RequestDouble;
beforeEach(() => {
	xhr = new RequestDouble();
	vi.stubGlobal('XMLHttpRequest', class { constructor() { return xhr; } });
});
afterEach(() => vi.unstubAllGlobals());

const options = () => ({
	blob: new Blob(['fixture']), folder: 'profiles', cloudName: 'fixture',
	uploadPreset: 'preset', onProgress: vi.fn()
});

it('sends one form, reports measurable progress and resolves the parsed response', async () => {
	const opts = options();
	const controller = new AbortController();
	const pending = uploadToCloudinary({ ...opts, signal: controller.signal });
	expect(xhr.open.mock.calls).toEqual([['POST', 'https://api.cloudinary.com/v1_1/fixture/image/upload']]);
	expect(xhr.send).toHaveBeenCalledTimes(1);
	const data = xhr.send.mock.calls[0][0] as FormData;
	expect(await (data.get('file') as Blob).text()).toBe('fixture');
	expect(data.get('folder')).toBe('profiles');
	expect(data.get('upload_preset')).toBe('preset');
	xhr.upload.onprogress!({ lengthComputable: false, total: 10, loaded: 1 });
	xhr.upload.onprogress!({ lengthComputable: true, total: 0, loaded: 0 });
	xhr.upload.onprogress!({ lengthComputable: true, total: 3, loaded: 1 });
	expect(opts.onProgress.mock.calls).toEqual([[33]]);
	xhr.responseText = '{"secure_url":"fixture"}';
	xhr.onload();
	expect(await pending).toEqual({ secure_url: 'fixture' });
	controller.abort();
	expect(xhr.abort).not.toHaveBeenCalled();
});

it.each([
	[204, '', 'Failed to parse upload response'],
	[401, '{"error":{"message":"denied"}}', 'denied'],
	[500, '{}', 'Upload failed with status 500'],
	[503, '<html>', 'Upload failed with status 503']
] as const)('preserves status %i response errors', async (status, body, message) => {
	const pending = uploadToCloudinary(options());
	xhr.status = status;
	xhr.responseText = body;
	xhr.onload();
	await expect(pending).rejects.toThrow(message);
});

it('handles network failures and explicit aborts once', async () => {
	const failed = uploadToCloudinary(options());
	xhr.onerror();
	await expect(failed).rejects.toThrow('Network error during upload');
	const controller = new AbortController();
	const aborted = uploadToCloudinary({ ...options(), signal: controller.signal });
	controller.abort();
	await expect(aborted).rejects.toThrow('Upload aborted');
	expect(xhr.abort).toHaveBeenCalledTimes(1);
});

it.each([
	[false, 'image/png', 'Failed to fetch image (403)'],
	[true, 'text/plain', 'URL does not point to an image'],
	[true, 'image/', 'URL does not point to an image'],
	[true, 'image/jpeg; charset=utf-8', null],
	[true, 'image/gif', 'Unsupported format. Allowed: jpg, png']
] as const)('validates image response and format', (ok, contentType, result) => {
	expect(validateImageResponse({ ok, status: 403, contentType }, ['jpg', 'png'])).toBe(result);
});

it('releases a pending request when its Effect fiber is interrupted', async () => {
	const { uploadImageEffect } = await import('#lib/components/ui/image-upload-dialog/cloudinary-upload.ts');
	const program = uploadImageEffect(options());
	expect(xhr.send).not.toHaveBeenCalled();
	const fiber = Effect.runFork(program);
	await Effect.runPromise(Fiber.interrupt(fiber));
	expect(xhr.abort).toHaveBeenCalledTimes(1);
});

it('preserves a synchronous send failure as a rejection and detaches abort', async () => {
	const controller = new AbortController();
	const cause = new Error('send failed');
	xhr.send.mockImplementation(() => { throw cause; });
	await expect(uploadToCloudinary({ ...options(), signal: controller.signal })).rejects.toBe(cause);
	controller.abort();
	expect(xhr.abort).not.toHaveBeenCalled();
});

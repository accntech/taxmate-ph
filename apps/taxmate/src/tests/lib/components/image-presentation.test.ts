import { expect, it, vi } from 'vitest';
import { uploadToCloudinary } from '#lib/components/ui/image-upload-dialog/cloudinary-upload.ts';
import { isUploadAbort, uploadErrorMessage } from '#lib/components/ui/image-upload-dialog/helpers.ts';
import {
	confirmCropBlob, cropCanvasOptions, cropOutputOptions
} from '#lib/components/ui/image-upload-dialog/image-cropper-helpers.ts';

it('distinguishes a cancelled upload from errors that should be shown', () => {
	expect(isUploadAbort(new Error('Upload aborted'))).toBe(true);
	expect(isUploadAbort(new Error('Upload failed'))).toBe(false);
	expect(isUploadAbort({ message: 'Upload aborted' })).toBe(false);
	expect(uploadErrorMessage(new Error('No connection'))).toBe('No connection');
	expect(uploadErrorMessage('No connection')).toBe('Upload failed');
});

it('keeps the same abort contract through the Effect-backed upload boundary', async () => {
	const controller = new AbortController();
	const abort = vi.fn();
	vi.stubGlobal('XMLHttpRequest', class {
		upload = {};
		open = vi.fn();
		send = vi.fn();
		abort = abort;
	});
	try {
		const pending = uploadToCloudinary({
			blob: new Blob(),
			cloudName: 'fixture',
			uploadPreset: 'fixture',
			folder: 'profiles',
			onProgress: vi.fn(),
			signal: controller.signal
		});
		controller.abort();
		await expect(pending.catch((failure: unknown) => {
			expect(isUploadAbort(failure)).toBe(true);
			expect(uploadErrorMessage(failure)).toBe('Upload aborted');
			throw failure;
		})).rejects.toThrow('Upload aborted');
		expect(abort).toHaveBeenCalledOnce();
	} finally {
		vi.unstubAllGlobals();
	}
});

it('keeps free crop, measured crop dimensions and transparent image output distinct', () => {
	expect(cropCanvasOptions(NaN)).toEqual({});
	expect(cropCanvasOptions(1)).toEqual({ width: 512, height: 512 });
	expect(cropCanvasOptions(16 / 9)).toEqual({ width: 512, height: 288 });
	expect(cropCanvasOptions(2 / 3)).toEqual({ width: 512, height: 768 });
	expect(cropOutputOptions('image/png')).toEqual({ mime: 'image/png' });
	expect(cropOutputOptions('image/webp')).toEqual({ mime: 'image/webp' });
	expect(cropOutputOptions('image/jpeg')).toEqual({ mime: 'image/jpeg', quality: 0.9 });
	expect(cropOutputOptions('unknown')).toEqual({ mime: 'image/jpeg', quality: 0.9 });
});

it('calls the crop callback once with the original Blob and keeps synchronous failures', () => {
	const onconfirm = vi.fn();
	const crop = new Blob(['fixture'], { type: 'image/png' });
	expect(confirmCropBlob(null, onconfirm)).toBe(false);
	expect(onconfirm).not.toHaveBeenCalled();
	expect(confirmCropBlob(crop, onconfirm)).toBe(true);
	expect(onconfirm).toHaveBeenCalledTimes(1);
	expect(onconfirm.mock.calls[0][0]).toBe(crop);
	const failure = new Error('Consumer failed');
	try {
		confirmCropBlob(crop, () => { throw failure; });
		throw new Error('Expected confirmation to throw synchronously');
	} catch (error) {
		expect(error).toBe(failure);
	}
});

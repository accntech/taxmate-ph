import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import type { ImageUploadResult } from './types';

type Options = {
	blob: Blob;
	cloudName: string;
	uploadPreset: string;
	folder: string;
	onProgress: (percent: number) => void;
	signal?: AbortSignal;
};

function parseResponse(xhr: XMLHttpRequest): Result.Result<ImageUploadResult, Error> {
	const body = Result.try(() => JSON.parse(xhr.responseText));
	if (xhr.status >= 200 && xhr.status < 300) {
		return Result.isSuccess(body) ? Result.succeed(body.success) : Result.fail(new Error('Failed to parse upload response'));
	}
	const fallback = 'Upload failed with status ' + xhr.status;
	const error = Result.try(() => new Error(Result.isSuccess(body) ? body.success?.error?.message ?? fallback : fallback));
	return Result.fail(Result.isSuccess(error) ? error.success : new Error(fallback));
}

export function uploadImageEffect({ blob, cloudName, uploadPreset, folder, onProgress, signal }: Options) {
	return Effect.tryPromise({
		try: runtimeSignal => new Promise<ImageUploadResult>((resolve, reject) => {
			const form = new FormData();
			form.append('file', blob);
			form.append('upload_preset', uploadPreset);
			form.append('folder', folder);

			const xhr = new XMLHttpRequest();
			xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`);
			function cleanup() {
				signal?.removeEventListener('abort', abort);
				runtimeSignal.removeEventListener('abort', abort);
			}
			function abort() {
				xhr.abort();
				cleanup();
				reject(new Error('Upload aborted'));
			}
			xhr.upload.onprogress = ({ lengthComputable, total, loaded }) => {
				if (lengthComputable && total > 0) onProgress(Math.round(loaded / total * 100));
			};
			xhr.onload = () => {
				cleanup();
				const response = parseResponse(xhr);
				if (Result.isFailure(response)) reject(response.failure);
				else resolve(response.success);
			};
			xhr.onerror = () => {
				cleanup();
				reject(new Error('Network error during upload'));
			};
			signal?.addEventListener('abort', abort);
			runtimeSignal.addEventListener('abort', abort);
			try {
				xhr.send(form);
			} catch (cause) {
				cleanup();
				reject(cause);
			}
		}),
		catch: cause => ({ _tag: 'ImageUploadFailure' as const, cause })
	});
}

export function uploadToCloudinary(options: Options): Promise<ImageUploadResult> {
	return runPromisePreservingError(Effect.mapError(uploadImageEffect(options), failure => failure.cause));
}

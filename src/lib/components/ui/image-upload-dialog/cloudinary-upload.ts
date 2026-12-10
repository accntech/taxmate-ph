import * as Effect from 'effect/Effect';
import * as Either from 'effect/Either';
import { runPromisePreservingError } from '$lib/effect/run-promise';
import type { ImageUploadResult } from './types';

type Options = {
	blob: Blob;
	cloudName: string;
	uploadPreset: string;
	folder: string;
	onProgress: (percent: number) => void;
	signal?: AbortSignal;
};

function parseResponse(xhr: XMLHttpRequest): Either.Either<ImageUploadResult, Error> {
	const body = Either.try(() => JSON.parse(xhr.responseText));
	if (xhr.status >= 200 && xhr.status < 300) {
		return Either.isRight(body) ? Either.right(body.right) : Either.left(new Error('Failed to parse upload response'));
	}
	const fallback = 'Upload failed with status ' + xhr.status;
	const error = Either.try(() => new Error(Either.isRight(body) ? body.right?.error?.message ?? fallback : fallback));
	return Either.left(Either.isRight(error) ? error.right : new Error(fallback));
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
				if (Either.isLeft(response)) reject(response.left);
				else resolve(response.right);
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

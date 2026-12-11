import * as Result from 'effect/Result';

export type ImageResponseDetails = {
	ok: boolean;
	status: number;
	contentType: string;
};

export function imageResponseFormat(response: ImageResponseDetails, formats: readonly string[]) {
	if (!response.ok) return Result.fail(`Failed to fetch image (${response.status})`);
	const mime = response.contentType;
	const format = mime.startsWith('image/') ? mime.slice(6).split(';', 1)[0].trim() : '';
	if (!format) return Result.fail('URL does not point to an image');
	if (formats.includes(format) || (format === 'jpeg' && formats.includes('jpg'))) return Result.succeed(format);
	return Result.fail(`Unsupported format. Allowed: ${formats.join(', ')}`);
}

export function validateImageResponse(response: ImageResponseDetails, formats: string[]): string | null {
	const result = imageResponseFormat(response, formats);
	return Result.isFailure(result) ? result.failure : null;
}

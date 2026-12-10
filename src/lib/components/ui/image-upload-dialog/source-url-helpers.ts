import * as Either from 'effect/Either';

export type ImageResponseDetails = {
	ok: boolean;
	status: number;
	contentType: string;
};

export function imageResponseFormat(response: ImageResponseDetails, formats: readonly string[]) {
	if (!response.ok) return Either.left(`Failed to fetch image (${response.status})`);
	const mime = response.contentType;
	const format = mime.startsWith('image/') ? mime.slice(6).split(';', 1)[0].trim() : '';
	if (!format) return Either.left('URL does not point to an image');
	if (formats.includes(format) || (format === 'jpeg' && formats.includes('jpg'))) return Either.right(format);
	return Either.left(`Unsupported format. Allowed: ${formats.join(', ')}`);
}

export function validateImageResponse(response: ImageResponseDetails, formats: string[]): string | null {
	const result = imageResponseFormat(response, formats);
	return Either.isLeft(result) ? result.left : null;
}

import type { APIRoute } from 'astro';
import { downloadLabel } from '../download-count';

export const GET: APIRoute = () => {
	const label = downloadLabel();
	// Keep the README image valid and invisible until the total is public.
	if (!label) {
		return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', {
			headers: { 'Content-Type': 'image/svg+xml' },
		});
	}

	const width = 36 + label.length * 7;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" role="img" aria-label="${label}">
	<title>${label}</title>
	<rect width="100%" height="22" rx="5" fill="#174d95"/>
	<path d="M13 5v8m-3-3 3 3 3-3M8 16h10" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/>
	<text x="25" y="15" fill="#fff" font-family="Verdana,sans-serif" font-size="11" font-weight="bold">${label}</text>
</svg>`;
	return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
};

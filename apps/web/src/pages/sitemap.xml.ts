import type { APIRoute } from 'astro';
import { resolvePageUrl } from '../site-seo';

export const GET: APIRoute = ({ site }) => {
	const urls = [resolvePageUrl('', site), resolvePageUrl('download/', site), resolvePageUrl('sponsor/', site)];
	const lastmod = new Date().toISOString().slice(0, 10);
	const xml = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls.flatMap((url) => ['\t<url>', `\t\t<loc>${url}</loc>`, `\t\t<lastmod>${lastmod}</lastmod>`, '\t</url>']),
		'</urlset>',
		'',
	].join('\n');

	return new Response(xml, {
		headers: { 'Content-Type': 'application/xml; charset=utf-8' },
	});
};

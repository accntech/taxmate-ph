import type { APIRoute } from 'astro';
import { resolvePageUrl } from '../site-seo';

export const GET: APIRoute = ({ site }) => {
	const sitemapUrl = resolvePageUrl('sitemap.xml', site);
	const body = ['User-agent: *', 'Allow: /', '', `Sitemap: ${sitemapUrl}`, ''].join('\n');

	return new Response(body, {
		headers: { 'Content-Type': 'text/plain; charset=utf-8' },
	});
};

import type { APIRoute } from 'astro';
import { getImage } from 'astro:assets';
import taxmateIcon512 from '../../../taxmate/src-tauri/icons/icon.png';
import { getBasePath, siteConfig } from '../site-seo';

export const GET: APIRoute = async () => {
	const base = getBasePath();
	const icon192 = await getImage({ src: taxmateIcon512, width: 192, height: 192, format: 'png' });
	const icon512 = await getImage({ src: taxmateIcon512, width: 512, height: 512, format: 'png' });

	const manifest = {
		name: siteConfig.name,
		short_name: siteConfig.name,
		description: siteConfig.description,
		lang: siteConfig.language,
		start_url: base,
		scope: base,
		display: 'browser',
		background_color: siteConfig.themeColor,
		theme_color: siteConfig.themeColor,
		icons: [
			{
				src: icon192.src,
				sizes: '192x192',
				type: 'image/png',
			},
			{
				src: icon512.src,
				sizes: '512x512',
				type: 'image/png',
			},
		],
	};

	return new Response(JSON.stringify(manifest, null, '\t') + '\n', {
		headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
	});
};

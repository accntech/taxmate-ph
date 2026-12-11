import { expect, test } from '@playwright/test';

const canonicalUrl = 'https://accntech.github.io/taxmate-ph/';
const downloadCanonicalUrl = 'https://accntech.github.io/taxmate-ph/download/';
const ogImageUrl = 'https://accntech.github.io/taxmate-ph/og-card.png';
const sitemapUrl = 'https://accntech.github.io/taxmate-ph/sitemap.xml';

test('publishes complete SEO, Open Graph, Twitter Card, and icon metadata', async ({ page, request }) => {
	const response = await page.goto('./');
	expect(response?.status()).toBe(200);

	await expect(page.locator('html')).toHaveAttribute('lang', 'en-PH');
	await expect(page).toHaveTitle('Help us get filing right – A note to the BIR from TaxMate PH');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonicalUrl);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
		'content',
		'index, follow, max-image-preview:large, max-snippet:-1',
	);

	const description = await page.locator('meta[name="description"]').getAttribute('content');
	expect(description).toBeTruthy();
	expect(description!.length).toBeGreaterThanOrEqual(110);
	expect(description!.length).toBeLessThanOrEqual(160);

	await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'TaxMate PH');
	await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonicalUrl);
	await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'en_PH');
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', ogImageUrl);
	await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/png');
	await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
	await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
	await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /TaxMate PH/);

	await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
	await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', ogImageUrl);
	await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', /TaxMate PH/);
	await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute('content', description!);

	await expect(page.locator('link[rel="icon"][sizes="any"]')).toHaveAttribute('href', '/taxmate-ph/favicon.ico');
	await expect(page.locator('link[rel="icon"][sizes="48x48"]')).toHaveAttribute('href', /.+/);
	await expect(page.locator('link[rel="icon"][sizes="192x192"]')).toHaveAttribute('href', /.+/);
	await expect(page.locator('link[rel="apple-touch-icon"][sizes="180x180"]')).toHaveAttribute('href', /.+/);
	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/taxmate-ph/site.webmanifest');
	await expect(page.locator('link[rel="sitemap"]')).toHaveAttribute('href', '/taxmate-ph/sitemap.xml');

	const heroPreloads = page.locator('link[rel="preload"][as="image"][type="image/webp"]');
	await expect(heroPreloads).toHaveCount(4);

	const ogResponse = await request.get('./og-card.png');
	expect(ogResponse.status()).toBe(200);
	expect(ogResponse.headers()['content-type']).toContain('image/png');

	const faviconResponse = await request.get('./favicon.ico');
	expect(faviconResponse.status()).toBe(200);
});

test('embeds valid JSON-LD structured data for TaxMate PH and the BIR note', async ({ page }) => {
	await page.goto('./');
	const jsonLdText = await page.locator('script[type="application/ld+json"]').textContent();
	expect(jsonLdText).toBeTruthy();

	const data = JSON.parse(jsonLdText!) as {
		'@context': string;
		'@graph': Array<Record<string, unknown>>;
	};
	expect(data['@context']).toBe('https://schema.org');

	const byType = new Map(data['@graph'].map((node) => [node['@type'], node]));
	expect(byType.has('Organization')).toBe(true);
	expect(byType.has('WebSite')).toBe(true);
	expect(byType.has('WebPage')).toBe(true);
	expect(byType.has('SoftwareApplication')).toBe(true);

	const webPage = byType.get('WebPage')!;
	expect(webPage.url).toBe(canonicalUrl);
	expect(webPage.inLanguage).toBe('en-PH');
	expect(Array.isArray(webPage.citation)).toBe(true);
	expect((webPage.citation as unknown[]).length).toBeGreaterThanOrEqual(8);

	const software = byType.get('SoftwareApplication')!;
	expect(software.name).toBe('TaxMate PH');
	expect(software.applicationCategory).toBe('FinanceApplication');
	expect(software.isAccessibleForFree).toBe(true);
	expect(software.downloadUrl).toBe(downloadCanonicalUrl);
	expect(software.offers).toMatchObject({
		'@type': 'Offer',
		price: '0',
		priceCurrency: 'PHP',
	});
});

test('serves robots.txt, sitemap.xml, site.webmanifest, and a noindex 404 page', async ({ page, request }) => {
	const robotsResponse = await request.get('./robots.txt');
	expect(robotsResponse.status()).toBe(200);
	const robotsText = await robotsResponse.text();
	expect(robotsText).toContain('User-agent: *');
	expect(robotsText).toContain('Allow: /');
	expect(robotsText).toContain(`Sitemap: ${sitemapUrl}`);

	const sitemapResponse = await request.get('./sitemap.xml');
	expect(sitemapResponse.status()).toBe(200);
	const sitemapText = await sitemapResponse.text();
	expect(sitemapText).toContain(`<loc>${canonicalUrl}</loc>`);
	expect(sitemapText).toContain(`<loc>${downloadCanonicalUrl}</loc>`);
	expect(sitemapText).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);

	const manifestResponse = await request.get('./site.webmanifest');
	expect(manifestResponse.status()).toBe(200);
	const manifest = (await manifestResponse.json()) as {
		name: string;
		start_url: string;
		scope: string;
		icons: Array<{ sizes: string; src: string }>;
	};
	expect(manifest.name).toBe('TaxMate PH');
	expect(manifest.start_url).toBe('/taxmate-ph/');
	expect(manifest.scope).toBe('/taxmate-ph/');
	expect(manifest.icons.map((icon) => icon.sizes)).toEqual(['192x192', '512x512']);

	const notFoundResponse = await page.goto('./does-not-exist');
	expect(notFoundResponse?.status()).toBe(404);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
	await expect(page.getByRole('link', { name: 'Back to TaxMate PH' })).toHaveAttribute('href', '/taxmate-ph/');
});

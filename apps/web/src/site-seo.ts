import { filingStories } from './filing-stories';

export const siteConfig = {
	name: 'TaxMate PH',
	title: 'Help us get filing right – A note to the BIR from TaxMate PH',
	description:
		'TaxMate PH’s note to the BIR on Philippine tax filing across devices, reliable eBIRForms confirmation emails, and clear VAT RELIEF & Alphalist DAT checks.',
	ogImageAlt:
		'TaxMate PH note to the BIR: We want to file. Help us get it right. Illustration of a taxpayer at a desk with tax forms and an open envelope.',
	locale: 'en_PH',
	language: 'en-PH',
	repository: 'https://github.com/accntech/taxmate-ph',
	releases: 'https://github.com/accntech/taxmate-ph/releases',
	sponsor: 'https://ko-fi.com/accountech',
	accountech: 'https://accountech.dev/',
	supportEmail: 'accntech.dev@gmail.com',
	defaultSite: 'https://accntech.github.io',
	themeColor: '#f4f7fc',
} as const;

export function getBasePath(): string {
	const raw = import.meta.env.BASE_URL || '/';
	return raw.endsWith('/') ? raw : `${raw}/`;
}

export function resolvePageUrl(relativePath = '', site?: URL): string {
	const origin = site ?? new URL(siteConfig.defaultSite);
	const clean = relativePath.replace(/^\/+/, '');
	return new URL(`${getBasePath()}${clean}`, origin).href;
}

export function resolveAssetUrl(assetSrc: string, site?: URL): string {
	const origin = site ?? new URL(siteConfig.defaultSite);
	return new URL(assetSrc, origin).href;
}

interface StructuredDataInput {
	canonicalUrl: string;
	downloadUrl: string;
	ogImageUrl: string;
	logoUrl: string;
	screenshotUrl: string;
}

export function buildStructuredData({
	canonicalUrl,
	downloadUrl,
	ogImageUrl,
	logoUrl,
	screenshotUrl,
}: StructuredDataInput) {
	const organizationId = `${canonicalUrl}#organization`;
	const websiteId = `${canonicalUrl}#website`;
	const webpageId = `${canonicalUrl}#webpage`;
	const softwareId = `${canonicalUrl}#software`;

	const citations = filingStories.flatMap((story) =>
		story.sources.map((source) => ({
			'@type': 'CreativeWork',
			name: source.label,
			url: source.href,
		})),
	);

	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': organizationId,
				name: siteConfig.name,
				url: canonicalUrl,
				email: `mailto:${siteConfig.supportEmail}`,
				sameAs: [siteConfig.repository],
				logo: {
					'@type': 'ImageObject',
					url: logoUrl,
					width: 512,
					height: 512,
				},
			},
			{
				'@type': 'WebSite',
				'@id': websiteId,
				url: canonicalUrl,
				name: siteConfig.name,
				description: siteConfig.description,
				inLanguage: siteConfig.language,
				publisher: { '@id': organizationId },
			},
			{
				'@type': 'WebPage',
				'@id': webpageId,
				url: canonicalUrl,
				name: siteConfig.title,
				headline: 'We want to file. Help us get it right.',
				description: siteConfig.description,
				inLanguage: siteConfig.language,
				isPartOf: { '@id': websiteId },
				primaryImageOfPage: {
					'@type': 'ImageObject',
					url: ogImageUrl,
					width: 1200,
					height: 630,
				},
				about: [
					{
						'@type': 'GovernmentOrganization',
						name: 'Bureau of Internal Revenue',
						alternateName: 'BIR',
						url: 'https://www.bir.gov.ph/',
					},
					{ '@id': softwareId },
				],
				citation: citations,
			},
			{
				'@type': 'SoftwareApplication',
				'@id': softwareId,
				name: siteConfig.name,
				applicationCategory: 'FinanceApplication',
				operatingSystem: 'Windows, macOS, Linux, Android',
				description:
					'Free, open-source workspace to prepare Philippine BIR eBIRForms returns, VAT RELIEF listings, and Alphalist withholding schedules on Windows, macOS, Linux, and Android.',
				url: `${canonicalUrl}#taxmate`,
				downloadUrl,
				isAccessibleForFree: true,
				offers: {
					'@type': 'Offer',
					price: '0',
					priceCurrency: 'PHP',
				},
				screenshot: {
					'@type': 'ImageObject',
					url: screenshotUrl,
					caption: 'TaxMate PH workspace in eBIRForms Light',
				},
				author: { '@id': organizationId },
				sameAs: [siteConfig.repository],
			},
		],
	};
}

interface DownloadStructuredDataInput {
	canonicalUrl: string;
	homeUrl: string;
	ogImageUrl: string;
	logoUrl: string;
	screenshotUrl: string;
	title: string;
	description: string;
	version?: string;
}

export function buildDownloadStructuredData({
	canonicalUrl,
	homeUrl,
	ogImageUrl,
	logoUrl,
	screenshotUrl,
	title,
	description,
	version,
}: DownloadStructuredDataInput) {
	const organizationId = `${homeUrl}#organization`;
	const websiteId = `${homeUrl}#website`;
	const softwareId = `${homeUrl}#software`;
	const webpageId = `${canonicalUrl}#webpage`;

	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': organizationId,
				name: siteConfig.name,
				url: homeUrl,
				email: `mailto:${siteConfig.supportEmail}`,
				sameAs: [siteConfig.repository],
				logo: {
					'@type': 'ImageObject',
					url: logoUrl,
					width: 512,
					height: 512,
				},
			},
			{
				'@type': 'WebSite',
				'@id': websiteId,
				url: homeUrl,
				name: siteConfig.name,
				description: siteConfig.description,
				inLanguage: siteConfig.language,
				publisher: { '@id': organizationId },
			},
			{
				'@type': 'WebPage',
				'@id': webpageId,
				url: canonicalUrl,
				name: title,
				headline: `Download ${siteConfig.name}`,
				description,
				inLanguage: siteConfig.language,
				isPartOf: { '@id': websiteId },
				primaryImageOfPage: {
					'@type': 'ImageObject',
					url: ogImageUrl,
					width: 1200,
					height: 630,
				},
				mainEntity: { '@id': softwareId },
			},
			{
				'@type': 'SoftwareApplication',
				'@id': softwareId,
				name: siteConfig.name,
				...(version ? { softwareVersion: version } : {}),
				applicationCategory: 'FinanceApplication',
				operatingSystem: 'Windows, macOS, Linux, Android',
				description,
				url: canonicalUrl,
				downloadUrl: canonicalUrl,
				releaseNotes: siteConfig.releases,
				isAccessibleForFree: true,
				offers: {
					'@type': 'Offer',
					price: '0',
					priceCurrency: 'PHP',
				},
				screenshot: {
					'@type': 'ImageObject',
					url: screenshotUrl,
					caption: 'TaxMate PH workspace in eBIRForms Light',
				},
				author: { '@id': organizationId },
				sameAs: [siteConfig.repository],
			},
		],
	};
}

export type PlatformId = 'windows' | 'macos' | 'linux' | 'android';

export interface DownloadArtifact {
	id: string;
	label: string;
	shortLabel: string;
	filename: string;
	url: string;
	architecture: string;
	sizeLabel: string;
	signatureUrl?: string;
}

export interface VerificationLink {
	label: string;
	url: string;
}

export interface DownloadPlatform {
	id: PlatformId;
	name: string;
	requirements: string;
	summary: string;
	installNote: string;
	artifacts: DownloadArtifact[];
	verification?: VerificationLink;
}

export interface ReleaseInfo {
	version: string;
	tag: string;
	publishedDate: string;
	publishedLabel: string;
	releaseUrl: string;
	releasesUrl: string;
}

export interface DownloadReleaseData {
	releaseInfo: ReleaseInfo;
	platforms: DownloadPlatform[];
}

export interface GitHubReleaseAsset {
	name: string;
	browser_download_url: string;
	size: number;
}

export interface GitHubReleasePayload {
	tag_name?: string;
	html_url?: string;
	published_at?: string;
	created_at?: string;
	assets?: GitHubReleaseAsset[];
}

export const GITHUB_REPO = 'accntech/taxmate-ph';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const GITHUB_LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return '';
	const megabytes = bytes / (1024 * 1024);
	if (megabytes >= 1) return `${megabytes.toFixed(1)} MB`;
	const kilobytes = bytes / 1024;
	return `${Math.max(1, Math.round(kilobytes))} KB`;
}

function extractVersion(tag: string): string {
	return tag.replace(/^taxmate-ph-v/i, '').replace(/^v/i, '').trim() || tag;
}

function formatPublishedDate(isoString: string | undefined): { publishedDate: string; publishedLabel: string } {
	if (isoString) {
		const parsed = new Date(isoString);
		if (!Number.isNaN(parsed.getTime())) {
			const publishedDate = parsed.toISOString().slice(0, 10);
			const publishedLabel = new Intl.DateTimeFormat('en-US', {
				month: 'long',
				day: 'numeric',
				year: 'numeric',
				timeZone: 'UTC',
			}).format(parsed);
			return { publishedDate, publishedLabel };
		}
	}
	return {
		publishedDate: '',
		publishedLabel: '',
	};
}

function findAsset(
	assets: GitHubReleaseAsset[],
	predicate: (asset: GitHubReleaseAsset) => boolean,
): GitHubReleaseAsset | undefined {
	return assets.find((asset) => Boolean(asset.name && asset.browser_download_url) && predicate(asset));
}

function findSignatureUrl(assets: GitHubReleaseAsset[], filename: string): string | undefined {
	const lowerTarget = `${filename.toLowerCase()}.asc`;
	return assets.find((asset) => asset.name.toLowerCase() === lowerTarget)?.browser_download_url;
}

export function parseGitHubRelease(payload: GitHubReleasePayload): DownloadReleaseData | null {
	const tag = payload.tag_name?.trim();
	const assets = Array.isArray(payload.assets) ? payload.assets : [];
	if (!tag || assets.length === 0) return null;

	const version = extractVersion(tag);
	const { publishedDate, publishedLabel } = formatPublishedDate(payload.published_at ?? payload.created_at);
	const releaseInfo: ReleaseInfo = {
		version,
		tag,
		publishedDate,
		publishedLabel,
		releaseUrl: payload.html_url?.trim() || `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(tag)}`,
		releasesUrl: GITHUB_RELEASES_URL,
	};

	const windowsExe = findAsset(assets, (a) => /\.exe$/i.test(a.name));
	const windowsCer = findAsset(assets, (a) => /\.cer$/i.test(a.name));

	const macArm = findAsset(assets, (a) => /(arm64|aarch64).*\.dmg$/i.test(a.name));
	const macIntel = findAsset(assets, (a) => /(intel|x64|x86_64).*\.dmg$/i.test(a.name));

	const linuxAppImage = findAsset(assets, (a) => /\.appimage$/i.test(a.name));
	const linuxDeb = findAsset(assets, (a) => /\.deb$/i.test(a.name));
	const linuxRpm = findAsset(assets, (a) => /\.rpm$/i.test(a.name));
	const linuxSigningKey = findAsset(assets, (a) => /signing-key.*\.asc$/i.test(a.name));

	const androidApk = findAsset(assets, (a) => /\.apk$/i.test(a.name));

	const platforms: DownloadPlatform[] = [];

	if (windowsExe) {
		platforms.push({
			id: 'windows',
			name: 'Windows',
			requirements: 'Windows 10 or 11 (64-bit)',
			summary: 'Desktop installer with automatic background updates.',
			installNote: 'Run the setup installer to get started. Future updates download and verify automatically.',
			artifacts: [
				{
					id: 'windows-x64',
					label: 'Windows installer (.exe)',
					shortLabel: 'Download for Windows',
					filename: windowsExe.name,
					url: windowsExe.browser_download_url,
					architecture: 'x64',
					sizeLabel: formatFileSize(windowsExe.size),
				},
			],
			verification: windowsCer
				? {
						label: 'Windows signing certificate (.cer)',
						url: windowsCer.browser_download_url,
					}
				: undefined,
		});
	}

	const macArtifacts: DownloadArtifact[] = [];
	if (macArm) {
		macArtifacts.push({
			id: 'macos-arm64',
			label: 'Apple Silicon (.dmg)',
			shortLabel: 'Download for macOS (Apple Silicon)',
			filename: macArm.name,
			url: macArm.browser_download_url,
			architecture: 'Apple Silicon (M1–M4)',
			sizeLabel: formatFileSize(macArm.size),
		});
	}
	if (macIntel) {
		macArtifacts.push({
			id: 'macos-intel',
			label: 'Intel Mac (.dmg)',
			shortLabel: 'Download for macOS (Intel)',
			filename: macIntel.name,
			url: macIntel.browser_download_url,
			architecture: 'Intel (x64)',
			sizeLabel: formatFileSize(macIntel.size),
		});
	}
	if (macArtifacts.length > 0) {
		platforms.push({
			id: 'macos',
			name: 'macOS',
			requirements: 'macOS 12 Monterey or later',
			summary: 'Native disk images for Apple Silicon and Intel Macs.',
			installNote: 'Open the downloaded disk image and drag TaxMate PH into your Applications folder.',
			artifacts: macArtifacts,
		});
	}

	const linuxArtifacts: DownloadArtifact[] = [];
	if (linuxAppImage) {
		linuxArtifacts.push({
			id: 'linux-appimage',
			label: 'AppImage (.AppImage)',
			shortLabel: 'Download AppImage for Linux',
			filename: linuxAppImage.name,
			url: linuxAppImage.browser_download_url,
			architecture: 'x64',
			sizeLabel: formatFileSize(linuxAppImage.size),
			signatureUrl: findSignatureUrl(assets, linuxAppImage.name),
		});
	}
	if (linuxDeb) {
		linuxArtifacts.push({
			id: 'linux-deb',
			label: 'Debian / Ubuntu (.deb)',
			shortLabel: 'Download .deb for Linux',
			filename: linuxDeb.name,
			url: linuxDeb.browser_download_url,
			architecture: 'x64',
			sizeLabel: formatFileSize(linuxDeb.size),
			signatureUrl: findSignatureUrl(assets, linuxDeb.name),
		});
	}
	if (linuxRpm) {
		linuxArtifacts.push({
			id: 'linux-rpm',
			label: 'Fedora / RHEL (.rpm)',
			shortLabel: 'Download .rpm for Linux',
			filename: linuxRpm.name,
			url: linuxRpm.browser_download_url,
			architecture: 'x64',
			sizeLabel: formatFileSize(linuxRpm.size),
			signatureUrl: findSignatureUrl(assets, linuxRpm.name),
		});
	}
	if (linuxArtifacts.length > 0) {
		platforms.push({
			id: 'linux',
			name: 'Linux',
			requirements: '64-bit Linux (x86_64)',
			summary: 'AppImage, Debian/Ubuntu, and Fedora/RHEL packages.',
			installNote: 'AppImage runs directly after marking it executable. Detached OpenPGP signatures are included.',
			artifacts: linuxArtifacts,
			verification: linuxSigningKey
				? {
						label: 'Linux OpenPGP signing key (.asc)',
						url: linuxSigningKey.browser_download_url,
					}
				: undefined,
		});
	}

	if (androidApk) {
		platforms.push({
			id: 'android',
			name: 'Android',
			requirements: 'Android 8.0 or later',
			summary: 'Signed universal APK for Android phones and tablets.',
			installNote: 'Open the downloaded APK and allow your browser to install apps when prompted.',
			artifacts: [
				{
					id: 'android-apk',
					label: 'Android APK (.apk)',
					shortLabel: 'Download for Android',
					filename: androidApk.name,
					url: androidApk.browser_download_url,
					architecture: 'Universal',
					sizeLabel: formatFileSize(androidApk.size),
				},
			],
		});
	}

	if (platforms.length === 0) return null;

	return {
		releaseInfo,
		platforms,
	};
}

export interface FetchLatestDownloadOptions {
	fetchFn?: typeof fetch;
	signal?: AbortSignal;
	token?: string;
}

export async function fetchLatestDownloadData(
	options: FetchLatestDownloadOptions = {},
): Promise<DownloadReleaseData | null> {
	const fetchImpl = options.fetchFn ?? fetch;
	const headers: Record<string, string> = {
		Accept: 'application/vnd.github+json',
	};
	if (options.token) {
		headers.Authorization = `Bearer ${options.token}`;
	}

	try {
		const response = await fetchImpl(GITHUB_LATEST_RELEASE_API_URL, {
			headers,
			signal: options.signal,
		});
		if (!response.ok) return null;
		const payload = (await response.json()) as GitHubReleasePayload;
		return parseGitHubRelease(payload);
	} catch {
		return null;
	}
}

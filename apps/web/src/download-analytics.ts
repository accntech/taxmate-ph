import type { DownloadReleaseData, PlatformId } from './downloads';

export function trackDownloadClicks(code: string, release: DownloadReleaseData) {
	const { version } = release.releaseInfo;
	if (!/^\d+\.\d+\.\d+$/.test(version)) return;

	// The device recommendation, alternatives and platform list share these URLs.
	const installers = new Map<string, PlatformId>();
	for (const platform of release.platforms) {
		for (const artifact of platform.artifacts) installers.set(artifact.url, platform.id);
	}

	function onClick(event: MouseEvent) {
		if (!event.isTrusted || event.defaultPrevented || !(event.target instanceof Element)) return;
		if (event.button !== (event.type === 'auxclick' ? 1 : 0)) return;
		if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) return;
		if (navigator.webdriver || /bot\b|crawler|spider|headless|lighthouse|phantomjs/i.test(navigator.userAgent)) return;

		const link = event.target.closest('a');
		const platform = link && installers.get(link.href);
		if (!platform) return;

		// GoatCounter deduplicates each event name per session. Keep a separate
		// overall count so a visitor choosing two platforms counts only once.
		for (const name of ['download', `download-${platform}-v${version}`]) {
			void fetch(`https://${code}.goatcounter.com/count?e=1&p=${name}`, {
				keepalive: true,
				credentials: 'omit',
				referrerPolicy: 'no-referrer',
				cache: 'no-store',
				redirect: 'error',
			}).catch(() => {
				// Analytics is optional. Leave navigation to the browser.
			});
		}
	}

	document.addEventListener('click', onClick);
	document.addEventListener('auxclick', onClick);
}

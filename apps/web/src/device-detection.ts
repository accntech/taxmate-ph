import type { PlatformId } from './downloads';

export type DetectedOs = PlatformId | 'ios' | 'unknown';
export type MacArchitecture = 'arm64' | 'x64' | null;

export interface DeviceSignals {
	userAgent: string;
	platform?: string;
	maxTouchPoints?: number;
	uaDataPlatform?: string;
	uaDataArchitecture?: string;
}

export interface DetectedDevice {
	os: DetectedOs;
	label: string;
	supported: boolean;
	platformId: PlatformId | null;
	artifactId: string | null;
	macArchitecture?: MacArchitecture;
}

export function detectDevice(signals: DeviceSignals): DetectedDevice {
	const ua = signals.userAgent || '';
	const platform = signals.platform || '';
	const maxTouchPoints = signals.maxTouchPoints ?? 0;
	const uaPlatform = (signals.uaDataPlatform || '').toLowerCase();
	const uaArch = (signals.uaDataArchitecture || '').toLowerCase();

	if (uaPlatform === 'android' || /android/i.test(ua)) {
		return {
			os: 'android',
			label: 'Android',
			supported: true,
			platformId: 'android',
			artifactId: 'android-apk',
		};
	}

	const isIpadDesktopUa = /mac/i.test(platform) && maxTouchPoints > 1;
	if (uaPlatform === 'ios' || /iphone|ipad|ipod/i.test(ua) || isIpadDesktopUa) {
		const isIpad = /ipad/i.test(ua) || isIpadDesktopUa;
		return {
			os: 'ios',
			label: isIpad ? 'iPadOS' : 'iOS',
			supported: false,
			platformId: null,
			artifactId: null,
		};
	}

	if (uaPlatform === 'windows' || /windows|win32|win64|wow64/i.test(ua) || /^win/i.test(platform)) {
		return {
			os: 'windows',
			label: 'Windows',
			supported: true,
			platformId: 'windows',
			artifactId: 'windows-x64',
		};
	}

	if (uaPlatform === 'macos' || /macintosh|mac os x/i.test(ua) || /^mac/i.test(platform)) {
		let macArchitecture: MacArchitecture = null;
		if (uaArch.includes('arm') || /arm64|aarch64/i.test(ua)) {
			macArchitecture = 'arm64';
		} else if (uaArch.includes('x86')) {
			macArchitecture = 'x64';
		}

		const label =
			macArchitecture === 'arm64'
				? 'macOS (Apple Silicon)'
				: macArchitecture === 'x64'
					? 'macOS (Intel)'
					: 'macOS';

		return {
			os: 'macos',
			label,
			supported: true,
			platformId: 'macos',
			artifactId: macArchitecture === 'x64' ? 'macos-intel' : 'macos-arm64',
			macArchitecture,
		};
	}

	if (uaPlatform === 'linux' || uaPlatform === 'chrome os' || /linux|x11|cros/i.test(ua) || /linux/i.test(platform)) {
		return {
			os: 'linux',
			label: 'Linux',
			supported: true,
			platformId: 'linux',
			artifactId: 'linux-appimage',
		};
	}

	return {
		os: 'unknown',
		label: 'Your device',
		supported: false,
		platformId: null,
		artifactId: null,
	};
}

interface NavigatorWithUaData extends Navigator {
	userAgentData?: {
		platform?: string;
		getHighEntropyValues?: (hints: string[]) => Promise<{
			architecture?: string;
			platform?: string;
		}>;
	};
}

export async function detectCurrentBrowserDevice(): Promise<DetectedDevice> {
	const nav = navigator as NavigatorWithUaData;
	const baseSignals: DeviceSignals = {
		userAgent: nav.userAgent ?? '',
		platform: nav.platform ?? '',
		maxTouchPoints: nav.maxTouchPoints ?? 0,
		uaDataPlatform: nav.userAgentData?.platform ?? '',
	};

	const initial = detectDevice(baseSignals);
	if (initial.os === 'macos' && typeof nav.userAgentData?.getHighEntropyValues === 'function') {
		try {
			const entropy = await nav.userAgentData.getHighEntropyValues(['architecture', 'platform']);
			return detectDevice({
				...baseSignals,
				uaDataPlatform: entropy.platform ?? baseSignals.uaDataPlatform,
				uaDataArchitecture: entropy.architecture ?? '',
			});
		} catch {
			return initial;
		}
	}

	return initial;
}

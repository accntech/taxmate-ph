import { invoke } from '@tauri-apps/api/core';

export type AppUpdateChannel = 'desktop' | 'android';
export type AndroidUpdate = { version: string; url: string };

export function getAppUpdateChannel() {
	return invoke<AppUpdateChannel | null>('app_update_channel');
}

export function checkAndroidUpdate() {
	return invoke<AndroidUpdate | null>('check_android_update');
}

import { runMaintenanceCommand } from './maintenance-commands';

export type AppUpdateChannel = 'desktop' | 'android';
export type AndroidUpdate = { version: string; url: string };

export function getAppUpdateChannel() {
	return runMaintenanceCommand('app_update_channel');
}

export function checkAndroidUpdate() {
	return runMaintenanceCommand('check_android_update');
}

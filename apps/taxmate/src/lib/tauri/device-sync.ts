import { writable } from 'svelte/store';
import { invokePromise } from './effect-invoke';

export type Device = {
	id: string;
	label: string;
};

export type DeviceSyncStatus = {
	phase: 'idle' | 'connecting' | 'confirm' | 'waiting' | 'connected' | 'reconnecting';
	requesting?: boolean;
	label?: string | null;
	invitation?: string | null;
	canShowBluetooth?: boolean;
	visibilityRemaining?: number | null;
	peers: Device[];
	peer?: string | null;
	code?: string | null;
	session?: string | null;
	trusted: Device[];
	error?: string | null;
};

export type DeviceSyncAction =
	| 'open' | 'status' | 'close' | 'advertise' | 'stopAdvertising'
	| 'pair' | 'confirm' | 'cancel' | 'disconnect' | 'reconnect' | 'forget'
	| 'showQr' | 'scanQr' | 'hideQr';

export function deviceSync(action: DeviceSyncAction, id?: string, target?: string) {
	return invokePromise<DeviceSyncStatus>('device_sync', { action, id, target });
}

export type SyncReviewField = {
	path: string;
	members?: string[];
	base?: unknown;
	left?: unknown;
	right?: unknown;
};

export type SyncReview = {
	id: string;
	keys: string[];
	title: string;
	kind: 'fields' | 'delete' | 'match' | 'profile' | 'filing' | 'dependency' | 'decision';
	left: string;
	right: string;
	fields: SyncReviewField[];
	canMerge: boolean;
	canSplit: boolean;
	preview?: { formCode: string; values: Record<string, string> } | null;
};

export type SyncProjectionJob = { id: string; value: unknown };

export type SyncSummary = {
	connected: boolean;
	synced: boolean;
	profiles: number | null;
	drafts: number | null;
	skipped: number;
	sent: number;
	received: number;
	pending: number;
	reviews: SyncReview[];
	jobs: SyncProjectionJob[];
	warn: boolean;
	revision: number;
	lastSyncAt?: number | null;
	error?: string | null;
};

type RecordAction = 'summary' | 'review' | 'resolve' | 'project' | 'filing';

export function syncRecords(action: RecordAction, id?: string, choices?: Record<string, string>, value?: unknown) {
	return invokePromise<SyncSummary>('device_sync_records', { action, id, choices, value });
}

export const syncSummary = writable<SyncSummary | null>(null);

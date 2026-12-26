import { writable } from 'svelte/store';
import { invokePromise } from './effect-invoke';

export type Device = {
	id: string;
	label: string;
};

export type DeviceSyncConnection = {
	id: string;
	peer: string;
	session: string;
	phase: 'connected' | 'reconnecting';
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
	connections?: DeviceSyncConnection[];
	error?: string | null;
};

export type DeviceSyncAction =
	| 'open' | 'status' | 'close' | 'advertise' | 'stopAdvertising'
	| 'pair' | 'confirm' | 'cancel' | 'disconnect' | 'reconnect' | 'forget'
	| 'showQr' | 'scanQr' | 'hideQr';

// A previous Settings instance can still be closing while a new one opens.
let pairingQueue = Promise.resolve();

export function deviceSync(action: DeviceSyncAction, id?: string, target?: string) {
	const invoke = () => invokePromise<DeviceSyncStatus>('device_sync', { action, id, target });
	// Retry only a failed read once. A missed expiry may be the last event.
	const result = pairingQueue.then(() => action === 'status' ? invoke().catch(invoke) : invoke());
	pairingQueue = result.then(() => {}, () => {});
	return result;
}

// Listen before opening discovery so changes during the initial read aren't lost.
export async function watchPairing(refresh: () => Promise<void>) {
	const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
	let stopped = false;
	let running = false;
	let queued = false;

	async function changed() {
		if (stopped) return;
		if (running) {
			queued = true;
			return;
		}
		running = true;
		try {
			do {
				queued = false;
				await refresh();
			} while (queued && !stopped);
		} finally {
			running = false;
		}
	}

	const unlisten = await getCurrentWebviewWindow().listen('taxmate-pairing-changed', changed);
	function resume() {
		if (document.visibilityState === 'visible') void changed();
	}
	document.addEventListener('visibilitychange', resume);
	return () => {
		stopped = true;
		document.removeEventListener('visibilitychange', resume);
		unlisten();
	};
}

export type SyncReviewField = {
	path: string;
	members?: string[];
	base?: unknown;
	left?: unknown;
	right?: unknown;
};

export type SyncFilingAttempt = {
	identity: string;
	attempt: string;
	recordedAt?: number | null;
	states: string[];
	decisions: { state: string; reference: string }[];
	confirmed: boolean;
	pending: boolean;
	remoteReservation: boolean;
};

export type SyncReview = {
	attempts?: SyncFilingAttempt[];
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

// Subscribe before taking the initial snapshot. Native notifications contain
// no record data and can arrive while the previous snapshot is being applied.
export function watchSyncSummary(onRevision: () => void) {
	let stopped = false;
	let running = false;
	let queued = false;
	let revision = 0;
	let pendingProjection = false;
	let unlisten: (() => void) | undefined;
	let subscribing = false;
	let reconnect: ReturnType<typeof setTimeout> | undefined;
	let retry: ReturnType<typeof setTimeout> | undefined;

	async function refresh(backoff = 0) {
		if (stopped) return;
		if (running) {
			queued = true;
			return;
		}
		running = true;
		clearTimeout(retry);
		try {
			const summary = await syncRecords('summary');
			if (stopped || !summary) return;
			syncSummary.set(summary);
			if (summary.revision !== revision) {
				revision = summary.revision;
				onRevision();
			}
			pendingProjection = summary.jobs.length > 0;
			if (pendingProjection) {
				const { projectSyncJobs } = await import('./sync-projection.ts');
				if (!stopped) await projectSyncJobs(summary.jobs);
				pendingProjection = false;
			}
		} catch {
			// Retry a transient read once. A failed merge still has durable work
			// to finish, so back off until it succeeds or a newer event arrives.
			if (!stopped && !queued && (!backoff || pendingProjection)) {
				const delay = Math.min(backoff * 2 || 500, 30_000);
				retry = setTimeout(() => void refresh(delay), delay);
			}
		} finally {
			running = false;
			if (queued && !stopped) {
				queued = false;
				void refresh();
			}
		}
	}

	async function subscribe(retried = false) {
		if (stopped || subscribing || unlisten) return;
		subscribing = true;
		clearTimeout(reconnect);
		try {
			const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
			if (stopped) return;
			unlisten = await getCurrentWebviewWindow().listen('taxmate-sync-changed', () => void refresh());
			if (stopped) return unlisten();
		} catch (error) {
			if (!stopped && !retried) reconnect = setTimeout(() => void subscribe(true), 500);
			else if (!stopped) console.warn('Could not subscribe to device sync changes', error);
		} finally {
			subscribing = false;
		}
		await refresh();
	}

	function resume() {
		if (document.visibilityState !== 'visible') return;
		if (unlisten) void refresh();
		else void subscribe();
	}

	document.addEventListener('visibilitychange', resume);
	void subscribe();
	return () => {
		stopped = true;
		clearTimeout(reconnect);
		clearTimeout(retry);
		document.removeEventListener('visibilitychange', resume);
		unlisten?.();
	};
}

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDeletionState } from '#lib/components/ui/deletion/state.svelte.ts';
import { toast } from '#lib/components/ui/toaster/toast-api.ts';
import { toastState } from '#lib/components/ui/toaster/toast-instance.svelte.ts';
import {
	toastClass, toastDuration, toastEntrance, toastExit, toastReorder, toastRole
} from '#lib/components/ui/toaster/toast-presentation.ts';
import { ToastState } from '#lib/components/ui/toaster/toast-state-class.svelte.ts';

afterEach(() => {
	toastState.dismissOutsidePage(new URL('https://example.test/test-reset'));
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('deletion publication', () => {
	it('marks unique records pending and publishes the sole mutation before removing the lease', async () => {
		const events: string[] = [];
		const state = createDeletionState({
			isExternallyLocked: id => id === 'external',
			async publish(action) {
				events.push('publish');
				return await action();
			}
		});
		const untrack = state.trackVisible('entry');
		expect(state.acquire([])).toBeNull();
		expect(state.acquire(['external'])).toBeNull();
		expect(state.isLocked('external')).toBe(true);
		const lease = state.acquire(['entry', 'entry'])!;
		expect(state.status('entry')).toBe('deleting');
		expect(state.pendingCount).toBe(1);
		expect(state.acquire(['entry'])).toBeNull();
		const result = await lease.run(() => {
			events.push('action');
			return { refreshFailed: false };
		});
		expect(result).toEqual({ refreshFailed: false });
		expect(events).toEqual(['publish', 'action']);
		expect(state.pendingCount).toBe(0);
		expect(state.status('entry')).toBe('deleted');
		expect(state.refreshCount).toBe(1);
		untrack();
		expect(state.refreshCount).toBe(0);
		await expect(lease.run(() => events.push('retry'))).rejects.toThrow('Deletion lease already used.');
		expect(events).toEqual(['publish', 'action']);
	});

	it('keeps confirmed and uncertain outcomes separate from retryable failures', async () => {
		const state = createDeletionState();
		const network = new TypeError('failed to fetch');
		await expect(state.run(['network'], () => { throw network; })).rejects.toBe(network);
		expect(state.status('network')).toBe('unconfirmed');
		expect(state.unknownCount).toBe(1);
		const badGateway = { body: { status: 502 } };
		await expect(state.run(['gateway'], () => Promise.reject(badGateway))).rejects.toBe(badGateway);
		expect(state.status('gateway')).toBe('unconfirmed');
		const unreadableResult = new SyntaxError('Could not read publication result');
		await expect(state.run(['refresh'], () => ({
			get refreshFailed() { throw unreadableResult; }
		}))).rejects.toBe(unreadableResult);
		expect(state.status('refresh')).toBe('unconfirmed');

		const conflict = { status: 409 };
		await expect(state.run(['retry'], () => Promise.reject(conflict))).rejects.toBe(conflict);
		expect(state.isLocked('retry')).toBe(false);
		await expect(state.run(['retry'], () => ({ refreshFailed: true }))).resolves.toEqual({ refreshFailed: true });
		expect(state.status('retry')).toBe('deleted');
		expect(state.refreshCount).toBe(1);
	});
});

describe('toast scheduling and public controls', () => {
	it('keeps queued durations intact and resumes only after every pause reason clears', () => {
		vi.useFakeTimers();
		vi.setSystemTime(1000);
		const state = new ToastState();
		const first = state.show('info', 'first', { duration: 100 });
		state.show('error', 'persistent');
		state.show('warning', 'short', { duration: 40 });
		const queued = state.push('normal', 'queued', { duration: 200 });
		expect(state.toasts).toBe(state.items);
		expect(state.visibleItems).toHaveLength(3);
		expect(state.visible?.id).toBe(first);
		vi.advanceTimersByTime(20);
		state.pauseVisible('document');
		state.pause(first, 'pointer');
		vi.advanceTimersByTime(100);
		expect(state.items).toHaveLength(4);
		expect(state.visible?.remaining).toBe(80);
		state.resumeVisible('document');
		expect(state.visible?.paused).toBe(true);
		vi.advanceTimersByTime(20);
		expect(state.visibleItems.map(item => item.id)).toContain(queued);
		expect(state.items.find(item => item.id === queued)?.remaining).toBe(200);
		state.resume(first, 'pointer');
		vi.advanceTimersByTime(79);
		expect(state.visible?.id).toBe(first);
		vi.advanceTimersByTime(1);
		expect(state.visible?.message).toBe('persistent');
		state.dismissOutsidePage(new URL('https://example.test/other'));
		expect(state.visibleItems).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('scopes notices to the originating path and search and keeps API variants and presentation', () => {
		vi.useFakeTimers();
		vi.stubGlobal('location', new URL('https://example.test/route?a=1#old'));
		toast('info');
		toast.success('success');
		toast.info('info method');
		toast.warning('warning');
		toast.error('error');
		const dangerId = toast.danger('danger method');
		expect(toastState.items.map(item => item.type)).toEqual(['info', 'success', 'info', 'warning', 'error', 'error']);
		toast.dismiss(dangerId);
		toast.dismiss();
		expect(toastState.items).toHaveLength(4);
		toastState.dismissOutsidePage(new URL('https://example.test/route?a=1#new'));
		expect(toastState.items).toHaveLength(4);
		toastState.dismissOutsidePage(new URL('https://example.test/route?a=2'));
		expect(toastState.items).toHaveLength(0);
		expect(toastRole('error')).toBe('alert');
		expect(toastRole('warning')).toBe('alert');
		expect(toastRole('info')).toBe('status');
		expect(toastClass('info')).toHaveLength(5);
		expect(toastDuration({ duration: null } as never)).toBeUndefined();
		expect(toastDuration({ duration: 25 } as never)).toBe('25ms');
		expect(toastEntrance(true, false)).toMatchObject({ x: 0, y: -12, duration: 240 });
		expect(toastExit(false, true)).toMatchObject({ x: 12, y: 0, duration: 0 });
		expect(toastReorder(true).duration).toBe(0);
	});
});

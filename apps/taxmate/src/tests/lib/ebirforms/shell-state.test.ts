import { expect, it, vi } from 'vitest';
import { getEbirformsShellState, registerEbirformsShellState } from '#lib/ebirforms/shell-state.svelte.ts';

it('retains and replaces the host callbacks by identity', () => {
	const initial = { restartBlocked: vi.fn().mockReturnValue(false), taxpayerLabel: vi.fn(), formLabel: vi.fn() };
	registerEbirformsShellState(initial);
	expect(getEbirformsShellState()).toBe(initial);
	const next = { restartBlocked: vi.fn().mockReturnValue(true), taxpayerLabel: vi.fn().mockReturnValue('TIN'), formLabel: vi.fn().mockReturnValue('Form') };
	registerEbirformsShellState(next);
	const active = getEbirformsShellState();
	expect(active).toBe(next);
	expect(active?.restartBlocked(true)).toBe(true);
	expect(active?.taxpayerLabel('id')).toBe('TIN');
	expect(active?.formLabel('code')).toBe('Form');
	expect(initial.restartBlocked).not.toHaveBeenCalled();
});

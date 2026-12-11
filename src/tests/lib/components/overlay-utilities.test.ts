import { afterEach, expect, it, vi } from 'vitest';

import {
	avatarImageResources, cloudinaryAvatarUrl, displayedAvatarSrc
} from '#lib/components/ui/avatar/helpers.ts';
import { DEFAULT_ERROR_STATE_MESSAGE, errorStateMessage } from '#lib/components/ui/error-state/helpers.ts';
import { getMenuPlacement } from '#lib/components/ui/menu/menu-placement.ts';
import { isActivePath as isActiveNavPath, isParent as isNavParent } from '#lib/components/ui/nav-item/types.ts';
import { activeScrollOffset, revealScrollOffset } from '#lib/components/ui/sidebar/active-scroll.ts';
import { styleAttributes } from '#lib/components/ui/styles/style-attributes.ts';
import { isActivePath, isParent } from '#lib/components/ui/types.ts';
import { lockBodyScroll } from '#lib/components/ui/utils/body-scroll-lock.ts';
import { popoverIn, popoverOut, randomIdSuffix } from '#lib/components/ui/utils/popover-motion.ts';
import { createSegmentFocus } from '#lib/components/ui/utils/segment-focus.ts';
import { watchTriggerVisibility } from '#lib/components/ui/utils/trigger-visibility.ts';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('preserves avatar transformation and inline error fallbacks', () => {
	const source = 'https://example.test/image/upload/id.jpg';
	expect(displayedAvatarSrc('   ', null)).toBeNull();
	expect(displayedAvatarSrc(` ${source} `, source)).toBeNull();
	expect(displayedAvatarSrc(` ${source} `, null)).toBe(source);
	expect(cloudinaryAvatarUrl('/local.png', 64)).toBe('/local.png');
	expect(avatarImageResources('/local.png')).toEqual({ src: '/local.png', srcset: undefined });
	expect(avatarImageResources(source, 96, [48, 96])).toEqual({
		src: 'https://example.test/image/upload/f_auto,q_auto,c_thumb,g_face,w_96,h_96/id.jpg',
		srcset: 'https://example.test/image/upload/f_auto,q_auto,c_thumb,g_face,w_48,h_48/id.jpg 48w, https://example.test/image/upload/f_auto,q_auto,c_thumb,g_face,w_96,h_96/id.jpg 96w'
	});
	expect(errorStateMessage('Detailed description', new Error('ignored'))).toBe('Detailed description');
	expect(errorStateMessage(undefined, new Error('Rendered error'))).toBe('Rendered error');
	expect(errorStateMessage(undefined, 'String error')).toBe('String error');
	expect(errorStateMessage(undefined, { message: 'unsupported' })).toBe(DEFAULT_ERROR_STATE_MESSAGE);
});

it('keeps menu alignment and scroll distances at viewport edges', () => {
	const viewport = { innerWidth: 450, innerHeight: 300 };
	expect(getMenuPlacement({ left: 370, right: 420, top: 240, bottom: 270 }, { offsetWidth: 90, offsetHeight: 100 }, viewport, 'left')).toEqual({
		side: 'right', placement: 'top', shift: 0, left: 330, top: 136
	});
	expect(getMenuPlacement({ left: 5, right: 60, top: 20, bottom: 50 }, { offsetWidth: 90, offsetHeight: 100 }, viewport, 'left')).toEqual({
		side: 'left', placement: 'bottom', shift: 3, left: 8, top: 54
	});
	const container = { top: 10, bottom: 110, height: 100 } as DOMRect;
	const above = { top: 5, bottom: 25, height: 20 } as DOMRect;
	const below = { top: 100, bottom: 120, height: 20 } as DOMRect;
	const middle = { top: 45, bottom: 65, height: 20 } as DOMRect;
	expect(revealScrollOffset(container, above)).toBe(-13);
	expect(revealScrollOffset(container, below)).toBe(18);
	expect(revealScrollOffset(container, middle)).toBeNull();
	const nodes = [
		{ checkVisibility: () => true, getBoundingClientRect: () => above },
		{ checkVisibility: () => false, getBoundingClientRect: () => below },
		{ checkVisibility: () => true, getBoundingClientRect: () => middle }
	];
	const nav = { querySelectorAll: () => nodes, getBoundingClientRect: () => container };
	expect(activeScrollOffset(nav as unknown as HTMLElement)).toBe(-5);
	expect(activeScrollOffset({ ...nav, querySelectorAll: () => [] } as unknown as HTMLElement)).toBeNull();
});

it('keeps navigation groups, path boundaries, inline styles and synchronous motion', () => {
	const nested = { label: 'Nested', children: [{ href: '/item', label: 'Item' }] };
	expect(isParent(nested)).toBe(true);
	expect(isNavParent(nested)).toBe(true);
	expect(isParent(nested.children[0])).toBe(false);
	for (const isPath of [isActivePath, isActiveNavPath]) {
		expect(isPath('/', '/')).toBe(true);
		expect(isPath('/', '/alerts')).toBe(false);
		expect(isPath('/return', '/return/1701')).toBe(true);
		expect(isPath('/return', '/returns')).toBe(false);
	}
	const attrs = styleAttributes([], 'restore-hook', 'min-width:10px');
	expect(attrs.class).toBe('restore-hook');
	expect(attrs.style).toBe('min-width:10px');
	expect(popoverIn({} as Element).css(0)).toBe('opacity: 0; transform: scale(0.97);');
	expect(popoverOut({} as Element).css(1)).toContain('pointer-events: none');
	vi.spyOn(Math, 'random').mockReturnValue(0.5);
	expect(randomIdSuffix()).toBe('i');
	const focus = [vi.fn(), vi.fn()];
	const segments = createSegmentFocus(['first', 'second'], segment =>
		({ focus: focus[segment === 'first' ? 0 : 1] }) as unknown as HTMLElement
	);
	segments.focus('first');
	segments.advanceFrom('first');
	segments.advanceFrom('second');
	segments.retreatFrom('second');
	segments.retreatFrom('first');
	expect(focus[0]).toHaveBeenCalledTimes(2);
	expect(focus[1]).toHaveBeenCalledTimes(1);
});

it('restores document scrolling only after the final overlay releases its lock', () => {
	const body = { style: { overflow: 'scroll', paddingRight: '2px' } };
	vi.stubGlobal('document', { body, documentElement: { clientWidth: 990 } });
	vi.stubGlobal('window', { innerWidth: 1000 });
	const first = lockBodyScroll();
	const second = lockBodyScroll();
	expect(body.style).toEqual({ overflow: 'hidden', paddingRight: '10px' });
	first();
	first();
	expect(body.style).toEqual({ overflow: 'hidden', paddingRight: '10px' });
	second();
	expect(body.style).toEqual({ overflow: 'scroll', paddingRight: '2px' });
});

it('coalesces visibility checks and disconnects before a stale frame can dismiss', () => {
	const viewport = Object.assign(new EventTarget(), { innerHeight: 500 });
	const rect = { top: 10, left: 10, right: 30, bottom: 30 };
	const trigger = {
		isConnected: true, getClientRects: () => [rect], getBoundingClientRect: () => rect,
		parentElement: null, contains: (hit: unknown) => hit === trigger
	};
	const panel = { contains: (hit: unknown) => hit === panel };
	const backdrop = { contains: (hit: unknown) => hit === backdrop };
	let obscured = false;
	const doc = { documentElement: { clientWidth: 500 }, elementsFromPoint: () => [panel, backdrop, obscured ? {} : trigger] };
	vi.stubGlobal('window', viewport);
	vi.stubGlobal('document', doc);
	vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible', opacity: '1', contentVisibility: 'visible' }));
	const frames = new Map<number, FrameRequestCallback>();
	let nextFrame = 0;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		frames.set(++nextFrame, callback);
		return nextFrame;
	});
	const cancelFrame = vi.fn((id: number) => frames.delete(id));
	vi.stubGlobal('cancelAnimationFrame', cancelFrame);
	const disconnect = vi.fn();
	const observe = vi.fn();
	const observer = class { observe = observe; disconnect = disconnect; };
	for (const type of ['IntersectionObserver', 'ResizeObserver', 'MutationObserver']) vi.stubGlobal(type, observer);
	const dismiss = vi.fn();
	const cleanup = watchTriggerVisibility(
		trigger as unknown as HTMLElement, panel as unknown as HTMLElement, dismiss, backdrop as unknown as HTMLElement
	);
	function tick() {
		const callback = frames.get(nextFrame)!;
		frames.delete(nextFrame);
		callback(0);
	}
	viewport.dispatchEvent(new Event('scroll'));
	viewport.dispatchEvent(new Event('resize'));
	expect(frames.size).toBe(1);
	tick();
	expect(dismiss).not.toHaveBeenCalled();
	obscured = true;
	viewport.dispatchEvent(new Event('scroll'));
	tick();
	expect(dismiss).toHaveBeenCalledOnce();
	viewport.dispatchEvent(new Event('resize'));
	expect(frames.size).toBe(1);
	cleanup();
	expect(cancelFrame).toHaveBeenCalledWith(nextFrame);
	expect(disconnect).toHaveBeenCalledTimes(3);
	expect(frames.size).toBe(0);
	viewport.dispatchEvent(new Event('resize'));
	expect(frames.size).toBe(0);
});

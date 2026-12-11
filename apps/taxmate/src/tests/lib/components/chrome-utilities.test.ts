import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, expect, it, vi } from 'vitest';

import { stylexPlugin } from '#lib/components/ui/stylex.vite.ts';

type Link = {
	href: string;
	rel: string;
	disabled: boolean;
	after: (link: Link) => void;
	remove: () => void;
	onload?: () => void;
	onerror?: () => void;
};

function createLink(href = ''): Link {
	return { href, rel: '', disabled: false, after: vi.fn(), remove: vi.fn() };
}

function exerciseStylesheetModule(document: unknown, updates?: unknown) {
	const path = new URL('../../../lib/components/ui/stylex-dev.ts', import.meta.url);
	const source = readFileSync(path, 'utf8');
	const output = ts.transpileModule(source.replace('import.meta.hot', 'updates'), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
	}).outputText;
	const exports: { refreshDevStylesheet?: (link: Link) => (() => void) | undefined } = {};
	runInNewContext(output, { exports, updates, document, URL, Date, require: createRequire(import.meta.url) });
	return exports.refreshDevStylesheet!;
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetModules();
});

it('keeps the current stylesheet until its replacement loads and removes pending HMR work', () => {
	vi.useFakeTimers();
	vi.setSystemTime(1234);
	const initial = createLink('https://fixture.test/app.css?mode=dark');
	const linked: Link[] = [];
	const createElement = vi.fn(() => {
		const link = createLink();
		linked.push(link);
		return link;
	});
	const updates = { on: vi.fn(), off: vi.fn() };
	const refresh = exerciseStylesheetModule({ createElement }, updates);
	const dispose = refresh(initial)!;
	const onUpdate = updates.on.mock.calls[0][1];
	expect(linked[0].href).toBe('https://fixture.test/app.css?mode=dark&t=1234');
	expect(initial.disabled).toBe(false);
	vi.setSystemTime(2345);
	onUpdate();
	expect(linked[0].remove).toHaveBeenCalledOnce();
	linked[0].onload!();
	expect(initial.disabled).toBe(false);
	linked[1].onload!();
	expect(initial.disabled).toBe(true);

	onUpdate();
	linked[2].onerror!();
	expect(linked[2].remove).toHaveBeenCalledOnce();
	onUpdate();
	linked[3].onload!();
	expect(linked[1].remove).toHaveBeenCalledOnce();
	dispose();
	expect(linked[3].remove).toHaveBeenCalledOnce();
	expect(updates.off).toHaveBeenCalledExactlyOnceWith('stylex:css-update', onUpdate);
	expect(exerciseStylesheetModule({ createElement })(initial)).toBeUndefined();
});

it('preserves native StyleX plugin registration and the optional HTML injection switch', () => {
	const plugin = stylexPlugin({ testing: true, htmlInjection: false });
	expect(plugin.name).toMatch(/stylex/i);
	expect(plugin.enforce).toBeUndefined();
	expect(plugin.transformIndexHtml).toBeUndefined();
	const isInjectionTarget = Reflect.get(plugin, '__stylexCssInjectionTarget') as (fileName: string) => boolean;
	expect(isInjectionTarget('_app/immutable/assets/0.fixture.css')).toBe(true);
	expect(isInjectionTarget('0.fixture.css')).toBe(true);
	expect(isInjectionTarget('1.fixture.css')).toBe(false);
	expect(stylexPlugin().name).toMatch(/stylex/i);
});

it('tracks shortcut visibility across resize suppression, hidden controls and owner cleanup', async () => {
	const window = new EventTarget();
	const clock = { now: vi.fn(() => 0) };
	const getComputedStyle = vi.fn(() => ({ display: 'block' }));
	const observe = vi.fn();
	const disconnect = vi.fn();
	let update: (entries: Pick<IntersectionObserverEntry, 'isIntersecting'>[]) => void = () => {};
	vi.stubGlobal('window', window);
	vi.stubGlobal('performance', clock);
	vi.stubGlobal('getComputedStyle', getComputedStyle);
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: typeof update) { update = callback; }
		observe = observe;
		disconnect = disconnect;
	});
	const { setTopbarShortcutsContent, clearTopbarShortcutsContent, isShortcutHidden, shortcutTarget, topbarShortcuts } =
		await import('#lib/components/ui/topbar-shortcuts/context.svelte.ts');
	const content = (() => undefined) as unknown as NonNullable<typeof topbarShortcuts.content>;
	setTopbarShortcutsContent(content);
	clearTopbarShortcutsContent(null);
	expect(topbarShortcuts.content).toBe(content);

	const element = {} as HTMLElement;
	expect(isShortcutHidden('fixture')).toBe(true);
	const action = shortcutTarget(element, 'fixture');
	expect(observe).toHaveBeenCalledExactlyOnceWith(element);
	update([{ isIntersecting: false }]);
	expect(isShortcutHidden('fixture')).toBe(false);

	window.dispatchEvent(new Event('resize'));
	clock.now.mockReturnValue(249);
	update([{ isIntersecting: true }]);
	expect(isShortcutHidden('fixture')).toBe(false);
	clock.now.mockReturnValue(250);
	getComputedStyle.mockReturnValueOnce({ display: 'none' });
	update([{ isIntersecting: true }]);
	expect(isShortcutHidden('fixture')).toBe(false);
	update([{ isIntersecting: true }]);
	expect(isShortcutHidden('fixture')).toBe(true);
	update([{ isIntersecting: false }]);
	clearTopbarShortcutsContent(content);
	expect(topbarShortcuts.content).toBeNull();
	expect(isShortcutHidden('fixture')).toBe(true);
	action.destroy();
	expect(disconnect).toHaveBeenCalledOnce();
});

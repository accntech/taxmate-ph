import { afterEach, expect, it, vi } from 'vitest';
import { supportsPdfExport } from '#lib/tauri/pdf-export.ts';

afterEach(() => vi.unstubAllGlobals());

it('allows the desktop capability check during server rendering', () => {
	vi.stubGlobal('document',undefined);
	expect(supportsPdfExport()).toBe(true);
});

it.each([
	['Windows desktop','Win32',0,false,true],
	['Android','Linux',0,false,false],
	['iPhone','iPhone',5,false,false],
	['Desktop Safari','MacIntel',1,false,true],
	['Desktop Safari','MacIntel',5,false,false],
	['Embedded','Linux',0,true,false]
])('checks PDF availability for %s, %s, %s touches and native bars %s', (userAgent,platform,maxTouchPoints,bars,expected) => {
	vi.stubGlobal('navigator',{ userAgent,platform,maxTouchPoints });
	const hasAttribute = vi.fn().mockReturnValue(bars);
	vi.stubGlobal('document',{documentElement:{ hasAttribute }});
	expect(supportsPdfExport()).toBe(expected);
	if (hasAttribute.mock.calls.length) expect(hasAttribute).toHaveBeenCalledWith('data-android-system-bars');
});

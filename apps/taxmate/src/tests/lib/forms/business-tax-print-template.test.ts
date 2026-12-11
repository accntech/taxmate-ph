import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import { afterEach, expect, test, vi } from 'vitest';

import {
	loadPrintTemplate, loadPrintTemplateEffect
} from '#lib/forms/business-tax/printing/print-template.ts';

afterEach(() => vi.unstubAllGlobals());

test('defers DOM creation and template loading until the Effect runs', async () => {
	const template = { innerHTML: '' };
	const createElement = vi.fn(() => template);
	const load = vi.fn().mockResolvedValue('<table></table>');
	vi.stubGlobal('document', { createElement });

	const program = loadPrintTemplateEffect(load, 'schedule', '2552');
	expect(createElement).not.toHaveBeenCalled();
	expect(load).not.toHaveBeenCalled();

	await expect(Effect.runPromise(program)).resolves.toBe(template);
	expect(createElement).toHaveBeenCalledExactlyOnceWith('template');
	expect(load).toHaveBeenCalledOnce();
	expect(template.innerHTML).toBe('<table></table>');
});

test('reports the template context in Effect and preserves the cause at the Promise boundary', async () => {
	const template = { innerHTML: 'unchanged' };
	vi.stubGlobal('document', { createElement: vi.fn(() => template) });
	const failure = new Error('missing template chunk');
	const load = vi.fn().mockRejectedValue(failure);

	const result = await Effect.runPromise(Effect.result(loadPrintTemplateEffect(load, 'packaged-paper', '2552')));
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) {
		expect(result.failure).toEqual({ _tag: 'PrintTemplateFailure', code: '2552', kind: 'packaged-paper', cause: failure });
	}
	await expect(loadPrintTemplate(load, 'packaged-paper', '2552')).rejects.toBe(failure);
	expect(template.innerHTML).toBe('unchanged');
	expect(load).toHaveBeenCalledTimes(2);
});

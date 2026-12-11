import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';

type PrintTemplateKind = 'paper' | 'packaged-paper' | 'schedule' | 'corporate-paper';
type PrintTemplateFailure = {
	_tag: 'PrintTemplateFailure';
	kind: PrintTemplateKind;
	code: string;
	cause: unknown;
};

export function loadPrintTemplateEffect(
	load: () => Promise<string>,
	kind: PrintTemplateKind,
	code: string
): Effect.Effect<HTMLTemplateElement, PrintTemplateFailure> {
	return Effect.tryPromise({
		try: async () => {
			const template = document.createElement('template');
			template.innerHTML = await load();
			return template;
		},
		catch: cause => ({ _tag: 'PrintTemplateFailure', kind, code, cause })
	});
}

export function loadPrintTemplate(load: () => Promise<string>, kind: PrintTemplateKind, code: string) {
	return runPromisePreservingError(Effect.mapError(loadPrintTemplateEffect(load, kind, code), failure => failure.cause));
}

import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { paperRenderer } from './paper-layout';
import { expandPaper, type PaperSource } from './paper-patterns';

type PrintTemplateKind = 'paper' | 'packaged-paper' | 'individual-paper' | 'corporate-paper';
type PrintTemplateFailure = {
	_tag: 'PrintTemplateFailure';
	kind: PrintTemplateKind;
	code: string;
	cause: unknown;
};

export function loadPrintTemplateEffect(
	load: () => Promise<PaperSource>,
	kind: PrintTemplateKind,
	code: string,
	create = false
): Effect.Effect<DocumentFragment, PrintTemplateFailure> {
	return Effect.tryPromise({
		try: async () => {
			const layout = expandPaper(await load(), create);
			return paperRenderer(layout)(layout.sheets);
		},
		catch: cause => ({ _tag: 'PrintTemplateFailure', kind, code, cause })
	});
}

export function loadPrintTemplate(load: () => Promise<PaperSource>, kind: PrintTemplateKind, code: string, create = false) {
	return runPromisePreservingError(Effect.mapError(loadPrintTemplateEffect(load, kind, code, create), failure => failure.cause));
}

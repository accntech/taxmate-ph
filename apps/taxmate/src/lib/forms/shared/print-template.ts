import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { paperRenderer, type PaperLayout } from './paper-layout';

type PrintTemplateKind = 'paper' | 'packaged-paper' | 'individual-paper' | 'corporate-paper';
type PrintTemplateFailure = {
	_tag: 'PrintTemplateFailure';
	kind: PrintTemplateKind;
	code: string;
	cause: unknown;
};

export function loadPrintTemplateEffect(
	load: () => Promise<PaperLayout>,
	kind: PrintTemplateKind,
	code: string
): Effect.Effect<DocumentFragment, PrintTemplateFailure> {
	return Effect.tryPromise({
		try: async () => {
			const layout = await load();
			return paperRenderer(layout)(layout.sheets);
		},
		catch: cause => ({ _tag: 'PrintTemplateFailure', kind, code, cause })
	});
}

export function loadPrintTemplate(load: () => Promise<PaperLayout>, kind: PrintTemplateKind, code: string) {
	return runPromisePreservingError(Effect.mapError(loadPrintTemplateEffect(load, kind, code), failure => failure.cause));
}

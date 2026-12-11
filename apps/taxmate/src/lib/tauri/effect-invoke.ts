import { invoke } from '@tauri-apps/api/core';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';

export type NativeCommandFailure<Command extends string = string> = {
	_tag: 'NativeCommandFailure';
	command: Command;
	cause: unknown;
};

export function invokeEffect<A, Command extends string = string>(
	...args: [command: Command, args?: Parameters<typeof invoke>[1], options?: Parameters<typeof invoke>[2]]
): Effect.Effect<A, NativeCommandFailure<Command>> {
	return Effect.tryPromise({
		try: () => invoke<A>(...args),
		catch: cause => ({ _tag: 'NativeCommandFailure', command: args[0], cause })
	});
}

export function invokePromise<A>(...args: Parameters<typeof invoke>): Promise<A> {
	return runPromisePreservingError(Effect.mapError(invokeEffect<A>(...args), failure => failure.cause));
}

/** Injected transports retain their original call and Promise semantics. */
export function createEffectTransport(call: typeof invoke = invoke): typeof invoke {
	return call === invoke ? invokePromise : call;
}

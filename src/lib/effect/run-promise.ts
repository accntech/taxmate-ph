import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

/** Preserve the expected rejection value for callers of a Promise-based API. */
export async function runPromisePreservingError<A, E>(program: Effect.Effect<A, E>): Promise<A> {
	const result = await Effect.runPromise(Effect.result(program));
	if (Result.isFailure(result)) throw result.failure;
	return result.success;
}

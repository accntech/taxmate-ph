import * as Effect from 'effect/Effect';
import * as Either from 'effect/Either';

/** Preserve the expected rejection value for callers of a Promise-based API. */
export async function runPromisePreservingError<A, E>(program: Effect.Effect<A, E>): Promise<A> {
	const result = await Effect.runPromise(Effect.either(program));
	if (Either.isLeft(result)) throw result.left;
	return result.right;
}

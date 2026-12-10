import type { UnknownException } from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { runPromisePreservingError } from './run-promise';

/** Expose an adapter failure's original cause at a public Promise boundary. */
export function runPromiseWithCause<A, E extends UnknownException | { readonly cause: unknown }>(program: Effect.Effect<A, E>) {
  return runPromisePreservingError(Effect.mapError(program, failure => failure.cause));
}

import * as Effect from 'effect/Effect';

/** Run a release command and report its original diagnostic to the shell. */
export function runCommand(command: () => Promise<void>): Promise<void> {
  return Effect.runPromise(Effect.catchAll(Effect.tryPromise(command), ({ cause }) =>
    Effect.sync(() => {
      console.error(cause instanceof Error ? cause.message : cause);
      process.exitCode = 1;
    })
  ));
}

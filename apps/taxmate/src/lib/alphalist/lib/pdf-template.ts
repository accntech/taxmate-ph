import * as Effect from "effect/Effect";
import { runPromiseWithCause } from "#lib/effect/run-promise-with-cause.ts";

export function loadPdfTemplate(url: string, unavailableMessage: string) {
  return runPromiseWithCause(Effect.gen(function* () {
    const response = yield* Effect.tryPromise(() => fetch(url));
    return yield* Effect.tryPromise(async () => {
      if (!response.ok) throw new Error(unavailableMessage);
      return response.arrayBuffer();
    });
  }));
}

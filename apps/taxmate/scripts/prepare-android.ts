import { copyFileSync, cpSync, existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

function prepareAndroid(nativeRoot: string) {
  return Effect.try(() => {
    const main = join(nativeRoot, 'gen/android/app/src/main');
    const resources = join(main, 'res');
    if (!existsSync(resources)) throw new Error('Initialize the Android project with bun run tauri android init first.');

    cpSync(join(nativeRoot, 'icons/android'), resources, {
      recursive: true,
      filter: path => !basename(path).startsWith('.')
    });
    const kotlin = join(main, 'java/ph/taxmate/desktop');
    for (const name of ['MainActivity.kt', 'TaxMateDataKey.kt']) {
      copyFileSync(join(nativeRoot, 'android', name), join(kotlin, name));
    }
  });
}

const result = Effect.runSync(Effect.result(prepareAndroid(resolve(import.meta.dirname, '../src-tauri'))));
if (Result.isFailure(result)) throw result.failure.cause;

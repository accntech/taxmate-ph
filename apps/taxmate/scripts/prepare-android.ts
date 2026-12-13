import { copyFileSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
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
    const manifest = join(main, 'AndroidManifest.xml');
    const source = readFileSync(manifest, 'utf8');
    const permissions = [
      // Let the WebView report connectivity changes for failed update checks.
      ['ACCESS_NETWORK_STATE', ''],
      ['ACCESS_LOCAL_NETWORK', ''],
      ['CHANGE_WIFI_MULTICAST_STATE', ''],
      ['CAMERA', ''],
      ['BLUETOOTH', ' android:maxSdkVersion="30"'],
      ['BLUETOOTH_ADMIN', ' android:maxSdkVersion="30"'],
      ['BLUETOOTH_ADVERTISE', ''],
      ['BLUETOOTH_CONNECT', '']
    ]
      .filter(([name]) => !source.includes(`"android.permission.${name}"`))
      .map(([name, attributes]) => `    <uses-permission android:name="android.permission.${name}"${attributes} />`);
    if (permissions.length > 0) {
      const updated = source.replace(/<manifest\b[^>]*>/, match => [match, ...permissions].join('\n'));
      if (updated === source) throw new Error('Could not add local network permissions to the Android manifest.');
      writeFileSync(manifest, updated);
    }

    const kotlin = join(main, 'java/ph/taxmate/desktop');
    for (const name of ['MainActivity.kt', 'TaxMateDataKey.kt', 'TaxMateBluetooth.kt']) {
      copyFileSync(join(nativeRoot, 'android', name), join(kotlin, name));
    }
  });
}

const result = Effect.runSync(Effect.result(prepareAndroid(resolve(import.meta.dirname, '../src-tauri'))));
if (Result.isFailure(result)) throw result.failure.cause;

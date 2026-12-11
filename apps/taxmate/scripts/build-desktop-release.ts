import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

function signingVariable(name: string) {
  return Config.schema(Schema.Trim.check(Schema.isNonEmpty()), name);
}

const build = Effect.gen(function* () {
  const publicKey = yield* signingVariable('TAURI_UPDATER_PUBLIC_KEY');
  yield* signingVariable('TAURI_SIGNING_PRIVATE_KEY');
  const config = {
    bundle: { createUpdaterArtifacts: true },
    plugins: {
      updater: {
        pubkey: publicKey,
        endpoints: ['https://github.com/accntech/taxmate-ph/releases/latest/download/latest.json'],
        requireSignedVersion: true,
        windows: { installMode: 'passive' }
      }
    }
  };
  return yield* Effect.promise(() => Bun.spawn(
    ['bun', 'run', 'tauri', 'build', ...process.argv.slice(2), '--config', JSON.stringify(config), '--', '--locked'],
    { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }
  ).exited);
});

process.exit(await Effect.runPromise(Effect.catch(build, () => Effect.sync(() => {
  console.error('Set TAURI_UPDATER_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY before building a desktop release.');
  return 1;
}))));

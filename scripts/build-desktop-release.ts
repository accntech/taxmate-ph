const publicKey = process.env.TAURI_UPDATER_PUBLIC_KEY?.trim();

if (!publicKey || !process.env.TAURI_SIGNING_PRIVATE_KEY?.trim()) {
  console.error(
    "Set TAURI_UPDATER_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY before building a desktop release.",
  );
  process.exit(1);
}

const config = {
  bundle: { createUpdaterArtifacts: true },
  plugins: {
    updater: {
      pubkey: publicKey,
      endpoints: ["https://github.com/accntech/taxmate-ph/releases/latest/download/latest.json"],
      requireSignedVersion: true,
      windows: { installMode: "passive" },
    },
  },
};

const build = Bun.spawn(
  [
    "bun",
    "run",
    "tauri",
    "build",
    ...process.argv.slice(2),
    "--config",
    JSON.stringify(config),
    "--",
    "--locked",
  ],
  { stdin: "inherit", stdout: "inherit", stderr: "inherit" },
);

process.exit(await build.exited);

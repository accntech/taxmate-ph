import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const repository = "accntech/taxmate-ph";

function inventory(version: string) {
  const prefix = `TaxMate-PH-${version}`;
  const packages = {
    "windows-x86_64-nsis": `${prefix}-windows-x64-setup.exe`,
    "darwin-aarch64-app": `${prefix}-macos-arm64.app.tar.gz`,
    "darwin-x86_64-app": `${prefix}-macos-intel.app.tar.gz`,
    "linux-x86_64-appimage": `${prefix}-linux-x64.AppImage`,
    "linux-x86_64-deb": `${prefix}-linux-x64.deb`,
    "linux-x86_64-rpm": `${prefix}-linux-x64.rpm`,
  };
  const assets = [
    "TaxMate-PH-Windows.cer",
    `${prefix}-macos-arm64.dmg`,
    `${prefix}-macos-intel.dmg`,
    "TaxMate-PH-Linux-signing-key.asc",
    "TaxMate-PH-android.apk",
    `${prefix}-android.aab`,
  ];
  for (const [platform, name] of Object.entries(packages)) {
    assets.push(name);
    if (platform.startsWith("linux-")) assets.push(`${name}.asc`);
  }
  return { packages, assets };
}

async function requireAssets(directory: string, names: string[]) {
  for (const name of names) {
    const path = join(directory, name);
    const file = Bun.file(path);
    if (!(await file.exists()) || file.size === 0) {
      throw new Error(`Missing or empty release asset: ${path}`);
    }
  }
}

async function writeManifest(
  directory: string,
  version: string,
  packages: Record<string, string>,
  publicKey: string,
  notes: string,
) {
  const platforms: Record<string, { signature: string; url: string }> = {};
  const download = `https://github.com/${repository}/releases/download/taxmate-ph-v${version}`;
  const temp = await mkdtemp(join(tmpdir(), "taxmate-updater-"));
  try {
    const pub = join(temp, "updater.pub");
    const sig = join(temp, "updater.minisig");
    await Bun.write(
      pub,
      Uint8Array.fromBase64((await Bun.file(publicKey).text()).trim(), { lastChunkHandling: "strict" }),
    );
    for (const [platform, name] of Object.entries(packages)) {
      const signature = (await Bun.file(join(directory, `${name}.sig`)).text()).trim();
      await Bun.write(sig, Uint8Array.fromBase64(signature, { lastChunkHandling: "strict" }));
      const result = Bun.spawnSync(["minisign", "-Vm", join(directory, name), "-p", pub, "-x", sig]);
      if (!result.success) {
        throw new Error(`Updater signature verification failed for ${name}\n${result.stderr.toString().trim()}`);
      }
      const trustedComment = (result.stdout.toString() + result.stderr.toString())
        .split(/\r?\n/)
        .find((line) => line.startsWith("Trusted comment: "));
      const fields = trustedComment?.slice("Trusted comment: ".length).split("\t");
      if (!fields?.includes(`version:${version}`)) {
        throw new Error(`Unexpected authenticated version in ${name}.sig`);
      }
      platforms[platform] = { signature, url: `${download}/${encodeURIComponent(name)}` };
      console.log(`Verified updater signature for ${name}`);
    }
    await Bun.write(
      join(directory, "latest.json"),
      JSON.stringify({ version, notes, platforms }, null, 2) + "\n",
    );
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

type UploadedAsset = { name: string; state: string; size: number; digest?: string | null };

async function verifyUpload(directory: string, names: string[], receipt: string) {
  const uploaded: UploadedAsset[] = await Bun.file(receipt).json();
  const byName = new Map(uploaded.map((asset) => [asset.name, asset]));
  const missing = names.filter((name) => !byName.has(name)).sort();
  const unexpected = [...byName.keys()].filter((name) => !names.includes(name)).sort();
  if (missing.length || unexpected.length) {
    throw new Error(
      `GitHub asset names differ. Missing ${JSON.stringify(missing)}; unexpected ${JSON.stringify(unexpected)}`,
    );
  }

  for (const name of names) {
    const asset = byName.get(name)!;
    const file = Bun.file(join(directory, name));
    if (asset.state !== "uploaded" || asset.size !== file.size) {
      throw new Error(`GitHub state or size differs for ${name}`);
    }
    const checksum = new Bun.CryptoHasher("sha256");
    for await (const chunk of file.stream()) checksum.update(chunk);
    if (asset.digest !== `sha256:${checksum.digest("hex")}`) {
      throw new Error(`GitHub SHA-256 differs for ${name}`);
    }
  }
  console.log(`Verified ${names.length} uploaded assets by SHA-256`);
}

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: { notes: { type: "string" } },
  });
  const [version, directory, command, input, ...extra] = positionals;
  if (!version || !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version)) {
    throw new Error("Version must be X.Y.Z");
  }
  const usage = "Usage: bun release-assets.ts <version> <directory> " +
    "<manifest <public-key> [--notes <text>] | list | verify <receipt>>";
  if (!directory || extra.length || (values.notes !== undefined && command !== "manifest")) {
    throw new Error(usage);
  }

  const { packages, assets } = inventory(version);
  const published = [...assets, "latest.json"];
  if (command === "list" && !input) {
    await requireAssets(directory, published);
    for (const name of published) console.log(join(directory, name));
    return;
  }
  if (!input || (command !== "manifest" && command !== "verify")) {
    throw new Error(usage);
  }
  if (command === "manifest") {
    const signatures = Object.values(packages).map((name) => `${name}.sig`);
    await requireAssets(directory, [...assets, ...signatures]);
    await writeManifest(directory, version, packages, input, values.notes ?? "");
    return;
  }

  await requireAssets(directory, published);
  await verifyUpload(directory, published, input);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

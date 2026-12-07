import { chmod, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

async function hasCertificateTable(target: string) {
  const executable = Bun.file(target);
  const dosHeader = Buffer.from(await executable.slice(0, 64).arrayBuffer());
  if (dosHeader.length !== 64 || dosHeader.toString("ascii", 0, 2) !== "MZ") {
    throw new Error("Not a PE executable.");
  }

  const offset = dosHeader.readUInt32LE(0x3c);
  const peHeader = Buffer.from(await executable.slice(offset, offset + 192).arrayBuffer());
  if (peHeader.length < 26 || peHeader.readUInt32LE(0) !== 0x4550) {
    throw new Error("Not a valid PE executable.");
  }

  const magic = peHeader.readUInt16LE(24);
  if (magic !== 0x10b && magic !== 0x20b) {
    throw new Error("Unsupported PE optional header.");
  }
  const securityDirectory = 24 + (magic === 0x20b ? 112 : 96) + 32;
  if (peHeader.length < securityDirectory + 8) {
    throw new Error("PE certificate table entry is truncated.");
  }
  return peHeader.readUInt32LE(securityDirectory) !== 0 ||
    peHeader.readUInt32LE(securityDirectory + 4) !== 0;
}

async function sign(target: string) {
  const name = basename(target);
  if (await hasCertificateTable(target)) {
    console.log(`Preserved existing signature: ${name}`);
    return;
  }

  const certificate = join(homedir(), ".config/taxmate-ph/windows-signing/taxmate-ph-windows.p12");
  const keychain = Bun.spawnSync([
    "/usr/bin/security", "find-generic-password",
    "-s", "ph.taxmate.desktop.windows-signing", "-a", "taxmate-ph-windows", "-w",
  ]);
  if (!keychain.success) throw new Error("Could not read the Windows signing password from Keychain.");

  const temporary = await mkdtemp(join(dirname(target), ".taxmate-sign-"));
  try {
    const signed = join(temporary, name);
    const result = Bun.spawnSync([
      process.env.TAXMATE_OSSLSIGNCODE ?? "osslsigncode", "sign", "-h", "sha256",
      "-pkcs12", certificate, "-readpass", "-", "-n", "TaxMate PH", "-in", target, "-out", signed,
    ], { stdin: keychain.stdout, stdout: "inherit", stderr: "inherit" });
    if (!result.success) throw new Error(`osslsigncode failed for ${name}.`);
    await chmod(signed, (await stat(target)).mode & 0o777);
    await rename(signed, target);
    console.log(`Signed: ${name}`);
  } finally {
    keychain.stdout.fill(0);
    await rm(temporary, { recursive: true, force: true });
  }
}

try {
  const [target, ...extra] = Bun.argv.slice(2);
  if (!target || extra.length) throw new Error("Usage: bun sign-windows.ts <executable>");
  await sign(target);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

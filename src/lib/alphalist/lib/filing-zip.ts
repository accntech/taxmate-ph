import * as Effect from "effect/Effect";
import { runPromiseWithCause } from "$lib/effect/run-promise-with-cause";
import type { CertificateKind } from "./certificate-options";
import { datFilename, exportDat } from "./dat";
import { filingLabel, type Entry, type Filing, type Profile, type Workspace } from "./domain";
import { returnPeriod } from "./return-data";

export function canUseDat(filing: Filing) {
  return filing.form !== "SAWT" || !!filing.sawtReturn;
}

export async function recipientCertificate(filing: Filing, profile: Profile, workspace: Pick<Workspace, "recipients">, kind: CertificateKind, entry: Entry) {
  const [{ buildCertificate }, { certificateTemplate }] = await Promise.all([
    import("./certificate-pdf"), import("./certificate-templates"),
  ]);
  const metadata = workspace.recipients.find(({ values }) =>
    values.tin === entry.values.tin && values.branch_code === entry.values.branch_code)?.values;
  return {
    name: `${kind}-${filing.year}-${profile.tin}-${entry.values.tin}-${entry.values.branch_code}.pdf`,
    content: await buildCertificate(await certificateTemplate(kind), kind, filing, profile, entry, metadata),
  };
}

function filingDocuments(filing: Filing, workspace: Workspace) {
  const profile = workspace.profiles.find(profile => profile.id === filing.profileId);
  if (!profile) throw new Error("The filing has no withholding agent.");
  if (!canUseDat(filing)) throw new Error("Open Import and set the SAWT return form before generating files.");

  const period = returnPeriod(filing, workspace.filings);
  const sources = period.sources.flatMap(({ filing: source }) => {
    if (!source) return [];
    const records = workspace.entries.filter(entry => entry.filingId === source.id);
    return records.length ? [{ filing: source, records }] : [];
  });
  if (!sources.length) throw new Error("Add at least one recipient record for this reporting period.");

  const files = sources.map(({ filing: source, records }) => {
    try {
      return { name: datFilename(source, profile), content: exportDat(source, profile, records) };
    } catch (cause) {
      throw new Error(`${source.form} · ${filingLabel(source)}. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  });

  const tag = filing.sawtReturn || filing.form;
  const tin = profile.tin + profile.branch;
  const date = `${period.label}${filing.amended ? "-amended" : ""}`;
  return { profile, sources, files, date, name: `alphalist-${tag}-${tin}-${date}.zip` };
}

export function buildFilingZip(filing: Filing, workspace: Workspace) {
  return runPromiseWithCause(Effect.gen(function* () {
    const { profile, sources, files, date, name } = yield* Effect.try(() => filingDocuments(filing, workspace));
    const [{ CFB }, { buildFilingWorkbooks }] = yield* Effect.tryPromise(() =>
      Promise.all([import("xlsx"), import("./filing-workbook")])
    );
    const workbooks = yield* Effect.tryPromise(() => buildFilingWorkbooks(filing, profile, sources, date));
    return yield* Effect.try(() => {
      const archive = CFB.utils.cfb_new();
      const encoder = new TextEncoder();
      for (const { name, content } of files) {
        CFB.utils.cfb_add(archive, `alphalist-output/DAT Files/${name}`, encoder.encode(content));
      }
      for (const { name, bytes } of workbooks) {
        CFB.utils.cfb_add(archive, `alphalist-output/${name}`, bytes);
      }
      return { name, bytes: new Uint8Array(CFB.write(archive, { fileType: "zip", type: "array", compression: true })) };
    });
  }));
}

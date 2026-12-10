import { archiveTabs, archiveTaxes, archivedSelection, archivedTemplateFor, archiveTemplateNames } from "./archive-filings";
import { certificateOptions, type CertificateKind } from "./certificate-options";
import { datFilename, exportDat } from "./dat";
import { displayName, exportCsv, formFor, type Entry, type Filing, type Profile, type Workspace } from "./domain";
import { returnCode, returnNames, returnPeriod } from "./return-data";

type OutputKind = "dat" | "csv" | "worksheet" | "legacy" | "report" | "return" | "certificates";
type Output = { kind: OutputKind; label: string; available: boolean };

export function canUseDat(filing: Filing) {
  return filing.form !== "SAWT" || !!filing.sawtReturn;
}

export function filingOutputs(filing: Filing, records: Entry[]): Output[] {
  const hasRecords = records.length > 0;
  const code = returnCode(filing.form);
  const legacy = archivedTemplateFor(filing);
  const certificates = [...new Set(records.flatMap(record => certificateOptions(filing, record)))].sort();
  const outputs: Output[] = [
    { kind: "dat", label: "DAT file", available: hasRecords && canUseDat(filing) },
    { kind: "csv", label: "CSV records", available: hasRecords },
    { kind: "worksheet", label: "Excel records", available: hasRecords },
    { kind: "report", label: "Filing report PDF", available: hasRecords },
  ];
  if (legacy) outputs.push({
    kind: "legacy",
    label: `Legacy ${archiveTemplateNames[legacy].split(" · ", 1)[0]} workbook`,
    available: hasRecords,
  });
  if (code) outputs.push({ kind: "return", label: `BIR Form ${returnNames[code]} PDF`, available: true });
  if (certificates.length) outputs.push({
    kind: "certificates",
    label: `${certificates.length === 1 ? "Form" : "Forms"} ${certificates.join(", ")} PDFs`,
    available: true,
  });
  return outputs;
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

export async function buildFilingZip(
  filing: Filing,
  workspace: Workspace,
  selected: OutputKind[],
) {
  const profile = workspace.profiles.find(profile => profile.id === filing.profileId);
  if (!profile) throw new Error("The filing has no withholding agent.");
  const records = workspace.entries.filter(entry => entry.filingId === filing.id);
  const outputs = filingOutputs(filing, records).filter(output => output.available && selected.includes(output.kind));
  if (!outputs.length) throw new Error("Select at least one file to generate.");
  const period = returnPeriod(filing, workspace.filings);
  const tag = filing.sawtReturn || filing.form;
  const tin = profile.tin + profile.branch;
  const date = `${period.label}${filing.amended ? "-amended" : ""}`;
  const { CFB } = await import("xlsx");
  const archive = CFB.utils.cfb_new();
  const encoder = new TextEncoder();
  const fileNames = new Set<string>();
  function add(name: string, content: string | Uint8Array, folder = "") {
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "_");
    let path = folder + safeName;
    for (let counter = 2; fileNames.has(path.toLowerCase()); counter++) {
      const dot = safeName.lastIndexOf(".");
      path = `${folder}${safeName.slice(0, dot)}-${counter}${safeName.slice(dot)}`;
    }
    fileNames.add(path.toLowerCase());
    CFB.utils.cfb_add(archive, path, typeof content === "string" ? encoder.encode(content) : content);
  }
  for (const { kind, label } of outputs) {
    try {
      switch (kind) {
        case "dat":
          add(datFilename(filing, profile), exportDat(filing, profile, records));
          break;
        case "csv":
          add(`${tag}-${date}-records.csv`, exportCsv(filing, records));
          break;
        case "worksheet": {
          const { exportWorksheet } = await import("./worksheets");
          add(`${tag}-${date}-records.xlsx`, exportWorksheet(filing, records));
          break;
        }
        case "report": {
          const { buildFilingReport } = await import("./filing-report");
          add(`Alphalist-${tag}-${tin}-${date}-report.pdf`, await buildFilingReport(filing, profile, records));
          break;
        }
        case "legacy": {
          const legacy = archivedTemplateFor(filing)!;
          const sources = archivedSelection(legacy, filing, workspace.filings);
          const monthly = formFor(filing).period === "month";
          const { fillArchivedWorkbook } = await import("./archived-workbook");
          const legacyPeriod = { year: filing.year, amended: filing.amended, month: monthly ? filing.month : undefined };
          const workbook = await fillArchivedWorkbook(legacy, profile, legacyPeriod, archiveTabs(sources, workspace.entries),
            monthly ? archiveTaxes(sources, workspace) : undefined);
          add(`${legacy.toUpperCase()}-${tin}-${date}-legacy.xlsx`, workbook);
          break;
        }
        case "return": {
          const code = returnCode(filing.form)!;
          const [{ buildReturnPdf }, { returnTemplate }] = await Promise.all([
            import("./return-pdf"), import("./return-templates"),
          ]);
          const content = await buildReturnPdf(await returnTemplate(code), code, filing, profile, workspace, { prefill: false });
          add(`BIR-${returnNames[code]}-${period.label}-${tin}${filing.amended ? "-amended" : ""}.pdf`, content);
          break;
        }
        case "certificates":
          for (const entry of records) {
            for (const certificate of certificateOptions(filing, entry)) {
              try {
                const { name, content } = await recipientCertificate(filing, profile, workspace, certificate, entry);
                add(name, content, `Certificates/Form ${certificate}/`);
              } catch (cause) {
                throw new Error(`${displayName(entry.values) || entry.values.tin}. ${cause instanceof Error ? cause.message : String(cause)}`);
              }
            }
          }
          break;
      }
    } catch (cause) {
      throw new Error(`${label}. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  return {
    name: `alphalist-${tag}-${tin}-${date}.zip`,
    bytes: new Uint8Array(CFB.write(archive, { fileType: "zip", type: "array", compression: true })),
  };
}

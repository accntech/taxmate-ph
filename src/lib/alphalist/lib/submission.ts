import { datFilename, importDat } from "./dat";
import type { Filing, Profile } from "./domain";

const emailForms = new Set(["1600VT", "1600PT", "1601EQ", "1601FQ", "1604C", "1604E", "1604F", "SAWT"]);
export const supportsEmailDraft = (filing: Filing) =>
  emailForms.has(filing.form) && (filing.form !== "SAWT" || !!filing.sawtReturn);

export function submissionDraft(filing: Filing, profile: Profile, dat: Uint8Array) {
  if (!supportsEmailDraft(filing))
    throw new Error("An eSubmission email draft is unavailable for this return.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(dat);
  const entries = importDat(filing, profile, text);
  if (!entries.length) throw new Error("Choose a validated DAT with at least one detail record.");
  const name = datFilename(filing, profile);
  const boundary = `alphalist-${crypto.randomUUID()}`;
  // 57 bytes encode to a MIME line of 76 base64 characters.
  const encoded: string[] = [];
  for (let offset = 0; offset < dat.length; offset += 57)
    encoded.push(btoa(String.fromCharCode(...dat.subarray(offset, offset + 57))));
  const message = [
    "X-Unsent: 1",
    "To: esubmission@bir.gov.ph",
    `Subject: ${name}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Please find the attached Alphalist DAT file.",
    "",
    `--${boundary}`,
    `Content-Type: application/octet-stream; name="${name}"`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename="${name}"`,
    "",
    ...encoded,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return { filename: name.replace(/\.dat$/i, ".eml"), message };
}

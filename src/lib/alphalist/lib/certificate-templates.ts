import form2304 from "./certificate-templates/2304.pdf?url";
import form2306 from "./certificate-templates/2306.pdf?url";
import form2307 from "./certificate-templates/2307.pdf?url";
import form2316 from "./certificate-templates/2316.pdf?url";
import type { CertificateKind } from "./certificate-options";

const templates: Record<CertificateKind, string> = {
  "2304": form2304,
  "2306": form2306,
  "2307": form2307,
  "2316": form2316,
};

export async function certificateTemplate(kind: CertificateKind) {
  const response = await fetch(templates[kind]);
  if (!response.ok)
    throw new Error(`Form ${kind} template could not be opened.`);
  return response.arrayBuffer();
}

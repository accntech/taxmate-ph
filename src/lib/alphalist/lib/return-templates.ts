import { loadPdfTemplate } from "./pdf-template";
import type { ReturnCode } from "./return-data";

const templates = import.meta.glob<string>("./return-templates/*.pdf", {
  eager: true, import: "default", query: "?url",
});

export function returnTemplate(code: ReturnCode) {
  return loadPdfTemplate(templates[`./return-templates/${code}.pdf`], `The official BIR ${code} template could not be loaded.`);
}

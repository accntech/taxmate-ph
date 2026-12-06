import type { ReturnCode } from "./return-data";

const templates = import.meta.glob<string>("./return-templates/*.pdf", {
  eager: true, import: "default", query: "?url",
});

export async function returnTemplate(code: ReturnCode) {
  const result = await fetch(templates[`./return-templates/${code}.pdf`]);
  if (!result.ok) throw new Error(`The official BIR ${code} template could not be loaded.`);
  return result.arrayBuffer();
}

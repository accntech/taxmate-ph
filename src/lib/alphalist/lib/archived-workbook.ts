import { CFB, utils } from "xlsx";
import type { Profile } from "./domain";
import { archivedExcelMaps } from "./archived-excel-maps";
import birLookups from "./bir-lookups.json";

export type ArchiveTemplate = "1600" | "1601e" | "1601f" | "1604cf" | "1604e";
export type ArchiveValue = string | number | null;
export type ArchiveTab = { name: string; columns: string[]; rows: ArchiveValue[][] };
export type ArchivePeriod = { year: number; month?: number; amended: boolean };
export type ArchiveTax = { atc: string; base: number; rate: number; tax: number };

const templates = import.meta.glob<string>("./archived-excel/*.xlsx", {
  eager: true, import: "default", query: "?url",
});
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const drawingText = "http://schemas.openxmlformats.org/drawingml/2006/main";
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
const contentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
const xml = "http://www.w3.org/XML/1998/namespace";
const parser = new DOMParser();
const serializer = new XMLSerializer();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type ArchivePart = { content: Uint8Array; size: number; type: number };
type ArchivePackage = { FullPaths: string[]; FileIndex: ArchivePart[] };

function xmlPart(container: ArchivePackage, name: string): Document {
  const part: ArchivePart | null = CFB.find(container, `/${name}`);
  if (!part) throw new Error(`The archived template is missing ${name}.`);
  const document = parser.parseFromString(decoder.decode(part.content), "application/xml");
  if (document.getElementsByTagName("parsererror").length)
    throw new Error(`The archived template contains invalid XML in ${name}.`);
  return document;
}

function storePart(container: ArchivePackage, name: string, document: Document) {
  const bytes = encoder.encode(serializer.serializeToString(document));
  const part: ArchivePart | null = CFB.find(container, `/${name}`);
  if (part) {
    part.content = bytes;
    part.size = bytes.byteLength;
  } else {
    CFB.utils.cfb_add(container, name, bytes);
  }
}

function element(parent: Document | Element, namespace: string, name: string, attributes: Record<string, string> = {}) {
  const node = (parent.ownerDocument ?? parent as Document).createElementNS(namespace, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function partPath(owner: string, target: string) {
  const segments = target.startsWith("/") ? [] : owner.split("/").slice(0, -1);
  for (const segment of target.split("/")) {
    if (segment === "..") segments.pop();
    else if (segment && segment !== ".") segments.push(segment);
  }
  return segments.join("/");
}

function relatedPart(container: ArchivePackage, prior: string, relation: string) {
  const slash = prior.lastIndexOf("/");
  const parts = xmlPart(container, `${prior.slice(0, slash)}/_rels/${prior.slice(slash + 1)}.rels`);
  const link = Array.from(parts.getElementsByTagNameNS(packageRelationships, "Relationship"))
    .find((item) => item.getAttribute("Id") === relation);
  if (!link || link.getAttribute("TargetMode") === "External")
    throw new Error("The archived template has an invalid workbook relationship.");
  return partPath(prior, link.getAttribute("Target") ?? "");
}

function clean(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function writeShapes(document: Document, values: Record<string, string>) {
  const shapes = new Map(Array.from(document.getElementsByTagNameNS(drawing, "sp")).map((shape) => [
    shape.getElementsByTagNameNS(drawing, "cNvPr")[0]?.getAttribute("name"), shape,
  ]));
  for (const [name, text] of Object.entries(values)) {
    if (!text) continue;
    const shape = shapes.get(name);
    if (!shape) throw new Error(`The archived template does not contain the mapped field ${name}.`);
    let body = shape.getElementsByTagNameNS(drawing, "txBody")[0];
    if (!body) {
      body = element(shape, drawing, "xdr:txBody");
      shape.insertBefore(body, Array.from(shape.children).find((child) => child.localName === "extLst") ?? null);
      const options = element(body, drawingText, "a:bodyPr", {
        wrap: "none", lIns: "10000", rIns: "10000", tIns: "0", bIns: "0", anchor: "ctr",
      });
      options.append(element(options, drawingText, "a:normAutofit"));
      body.append(options, element(body, drawingText, "a:lstStyle"));
    }
    for (const paragraph of Array.from(body.getElementsByTagNameNS(drawingText, "p"))) paragraph.remove();
    const paragraph = element(body, drawingText, "a:p");
    const run = element(paragraph, drawingText, "a:r");
    run.append(element(run, drawingText, "a:rPr", { lang: "en-PH", sz: "850", b: "1" }));
    const content = element(run, drawingText, "a:t");
    content.setAttributeNS(xml, "xml:space", "preserve");
    content.textContent = clean(text);
    run.append(content);
    paragraph.append(run);
    body.append(paragraph);
  }
}

function writeCell(document: Document, address: string, value: ArchiveValue, rows: Map<number, Element>) {
  if (value === null || value === "") return;
  const position = utils.decode_cell(address);
  const row = rows.get(position.r + 1);
  if (!row) throw new Error(`The archived template does not contain Excel row ${position.r + 1}.`);
  let cell = Array.from(row.children).find((child) => child.getAttribute("r") === address);
  if (cell?.getElementsByTagNameNS(spreadsheet, "f").length) return;
  if (!cell) {
    cell = element(document, spreadsheet, "c", { r: address });
    row.insertBefore(cell, Array.from(row.children).find((child) =>
      utils.decode_cell(child.getAttribute("r") ?? "A1").c > position.c) ?? null);
  }
  const numeric = typeof value === "number";
  cell.setAttribute("t", numeric ? "n" : "inlineStr");
  const content = element(cell, spreadsheet, numeric ? "v" : "is");
  if (numeric) {
    if (!Number.isFinite(value)) throw new Error("A workbook amount is invalid.");
    content.textContent = String(value);
  } else {
    const text = element(content, spreadsheet, "t");
    text.textContent = clean(value);
    text.setAttributeNS(xml, "xml:space", "preserve");
    content.append(text);
  }
  cell.replaceChildren(content);
  return cell;
}

function writeTaxComputation(
  container: ArchivePackage, workbook: Document, worksheet: Document,
  template: ArchiveTemplate, amounts: ArchiveTax[],
) {
  const layout = archivedExcelMaps[template].calculation;
  if (!layout || !amounts.length) return false;
  if (amounts.length > layout.lastRow - layout.firstRow + 1) return false;
  const rows = new Map(Array.from(worksheet.getElementsByTagNameNS(spreadsheet, "row"))
    .map((row) => [Number(row.getAttribute("r")), row]));
  const stylesPath = "xl/styles.xml";
  const styles = xmlPart(container, stylesPath);
  const xfs = styles.getElementsByTagNameNS(spreadsheet, "cellXfs")[0];
  const styleIndexes = new Map<string, string>();
  function format(cell: Element | undefined, numberFormat: string) {
    if (!cell) return;
    const current = cell.getAttribute("s") ?? "0";
    const key = `${current}/${numberFormat}`;
    let id = styleIndexes.get(key);
    if (!id) {
      const style = xfs.children[Number(current)].cloneNode(true) as Element;
      style.setAttribute("numFmtId", numberFormat);
      style.setAttribute("applyNumberFormat", "1");
      id = String(xfs.children.length);
      xfs.append(style);
      styleIndexes.set(key, id);
    }
    cell.setAttribute("s", id);
  }
  amounts.forEach((amount, index) => {
    const number = layout.firstRow + index;
    const { description, atc, base, rate, tax } = layout.columns;
    const label = birLookups.atcs[amount.atc as keyof typeof birLookups.atcs];
    writeCell(worksheet, `${description}${number}`, label ?? "", rows);
    writeCell(worksheet, `${atc}${number}`, amount.atc, rows);
    format(writeCell(worksheet, `${base}${number}`, amount.base / 100, rows), "4");
    format(writeCell(worksheet, `${rate}${number}`, amount.rate / 10000, rows), "10");
    format(writeCell(worksheet, `${tax}${number}`, amount.tax / 100, rows), "4");
  });
  xfs.setAttribute("count", String(xfs.children.length));
  storePart(container, stylesPath, styles);
  workbook.getElementsByTagNameNS(spreadsheet, "calcPr")[0]?.setAttribute("fullCalcOnLoad", "1");
  return true;
}

function appendTabs(container: ArchivePackage, workbook: Document, tabs: ArchiveTab[]) {
  if (!tabs.length) return;
  const sheetList = workbook.getElementsByTagNameNS(spreadsheet, "sheets")[0];
  const relsPath = "xl/_rels/workbook.xml.rels";
  const rels = xmlPart(container, relsPath);
  const typesPath = "[Content_Types].xml";
  const types = xmlPart(container, typesPath);
  let sheetId = Math.max(...Array.from(sheetList.children, (item) => Number(item.getAttribute("sheetId"))));
  for (const tab of tabs) {
    if (!tab.rows.length) continue;
    sheetId++;
    const relationshipId = `rIdAlphalist${sheetId}`;
    const filename = `worksheets/alphalist-${sheetId}.xml`;
    const sheetNode = element(sheetList, spreadsheet, "sheet", { name: tab.name, sheetId: String(sheetId) });
    sheetNode.setAttributeNS(relationships, "r:id", relationshipId);
    sheetList.append(sheetNode);
    rels.documentElement.append(element(rels, packageRelationships, "Relationship", {
      Id: relationshipId, Type: `${relationships}/worksheet`, Target: filename,
    }));
    types.documentElement.append(element(types, contentTypes, "Override", {
      PartName: `/xl/${filename}`, ContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
    }));
    const document = parser.parseFromString(`<worksheet xmlns="${spreadsheet}"/>`, "application/xml");
    const root = document.documentElement;
    const endColumn = utils.encode_col(tab.columns.length - 1);
    root.append(element(root, spreadsheet, "dimension", { ref: `A1:${endColumn}${tab.rows.length + 1}` }));
    const views = element(root, spreadsheet, "sheetViews");
    const view = element(views, spreadsheet, "sheetView", { workbookViewId: "0" });
    view.append(element(view, spreadsheet, "pane", { ySplit: "1", topLeftCell: "A2", activePane: "bottomLeft", state: "frozen" }));
    views.append(view);
    root.append(views);
    const columns = element(root, spreadsheet, "cols");
    tab.columns.forEach((column, i) => columns.append(element(columns, spreadsheet, "col", {
      min: String(i + 1), max: String(i + 1), width: String(Math.min(42, Math.max(14, column.length + 3))), customWidth: "1",
    })));
    root.append(columns);
    const data = element(root, spreadsheet, "sheetData");
    root.append(data);
    [tab.columns, ...tab.rows].forEach((values, i) => {
      const row = element(data, spreadsheet, "row", { r: String(i + 1) });
      const rows = new Map([[i + 1, row]]);
      for (let column = 0; column < values.length; column++) {
        const address = utils.encode_cell({ r: i, c: column });
        writeCell(document, address, values[column], rows);
      }
      data.append(row);
    });
    root.append(element(root, spreadsheet, "autoFilter", { ref: `A1:${endColumn}${tab.rows.length + 1}` }));
    storePart(container, `xl/${filename}`, document);
  }
  storePart(container, relsPath, rels);
  storePart(container, typesPath, types);
}

export async function fillArchivedWorkbook(
  template: ArchiveTemplate,
  profile: Profile,
  period: ArchivePeriod,
  tabs: ArchiveTab[],
  amounts?: ArchiveTax[],
) {
  const source = await fetch(templates[`./archived-excel/${template}.xlsx`]);
  if (!source.ok) throw new Error("The archived Excel template could not be loaded.");
  const container: ArchivePackage = CFB.read(new Uint8Array(await source.arrayBuffer()), { type: "array" });
  const workbookPath = "xl/workbook.xml";
  const workbook = xmlPart(container, workbookPath);
  const map = archivedExcelMaps[template];
  const sheet = Array.from(workbook.getElementsByTagNameNS(spreadsheet, "sheet"))
    .find((item) => item.getAttribute("name") === map.sheet);
  if (!sheet) throw new Error("The archived workbook is missing the original return sheet.");
  const sheetPath = relatedPart(container, workbookPath, sheet.getAttributeNS(relationships, "id") ?? "");
  const worksheet = xmlPart(container, sheetPath);
  const originalDrawing = worksheet.getElementsByTagNameNS(spreadsheet, "drawing")[0];
  const drawingPath = relatedPart(container, sheetPath, originalDrawing?.getAttributeNS(relationships, "id") ?? "");
  const shapes = xmlPart(container, drawingPath);
  const fields: Record<string, string> = {
    [map.amended[period.amended ? 0 : 1]]: "X",
    [map.tin[0]]: profile.tin.slice(0, 3),
    [map.tin[1]]: profile.tin.slice(3, 6),
    [map.tin[2]]: profile.tin.slice(6, 9),
    [map.branch]: profile.branch,
    [map.rdo]: profile.rdo,
    [map.name]: profile.name.toUpperCase(),
    [map.address]: profile.address.toUpperCase(),
  };
  if (map.year) fields[map.year] = String(period.year);
  if (map.month && period.month) fields[map.month] = String(period.month).padStart(2, "0");
  if (map.phone && profile.phone) fields[map.phone] = profile.phone;
  if (map.signatory && profile.signatory) fields[map.signatory] = profile.signatory.toUpperCase();
  if (map.withheld && amounts)
    fields[map.withheld[amounts.some((item) => item.tax > 0) ? 0 : 1]] = "X";
  writeShapes(shapes, fields);
  storePart(container, drawingPath, shapes);
  const wroteAmounts = amounts && writeTaxComputation(container, workbook, worksheet, template, amounts);
  if (wroteAmounts) storePart(container, sheetPath, worksheet);
  const extraTaxTab = amounts?.length && !wroteAmounts ? [{
    name: "Tax computation",
    columns: ["ATC", "Tax base", "Tax rate (%)", "Tax withheld"],
    rows: amounts.map((item) => [item.atc, item.base / 100, item.rate / 100, item.tax / 100]),
  }] : [];
  appendTabs(container, workbook, [...extraTaxTab, ...tabs]);
  storePart(container, workbookPath, workbook);
  return new Uint8Array(CFB.write(container, { fileType: "zip", type: "array", compression: true }));
}

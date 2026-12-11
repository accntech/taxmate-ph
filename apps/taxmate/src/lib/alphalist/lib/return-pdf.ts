import {
  PDFDocument, StandardFonts, TextAlignment, drawLine, rgb, type PDFPage,
} from "pdf-lib";
import type { AnnualWithholdingQuarterReview } from "#lib/forms/carry-forward/annual-withholding-receipts.ts";
import { cents, decimal, type Filing, type Profile, type Workspace } from "./domain";
import { returnAmounts, returnNames, returnPeriod, type ReturnCode } from "./return-data";

type Span = [left: number, right: number];
type Line = [top: number, bottom: number];
type Check = [left: number, top: number, size?: number];
type Background = {
  year: Span; yearY: Line; shortYear?: boolean;
  month?: Span; quarter?: Check[];
  amended: [Check, Check]; withheld?: [Check, Check]; sheets: Span;
  tin: Span[]; tinY: Line; rdo: Span;
  name: Line; address: [Line, Line]; zip: Span;
  phone: Span; contactY: Line; email: Span; emailY: Line;
  category?: [Check, Check]; topAgent?: [Check, Check];
  relief?: { boxes: [Check, Check]; span: Span; line: Line };
  signatory: { x: number[]; line: Line };
  left: number; right: number;
};

const monthly: Background = {
  year: [159, 187], shortYear: true, yearY: [107, 126], month: [101, 130],
  amended: [[270, 110], [304, 110]], withheld: [[429, 110], [461, 110]],
  sheets: [569, 595], tin: [[214, 256], [270, 313], [328, 370], [385, 455]],
  tinY: [141, 159], rdo: [555, 595], name: [172, 188],
  address: [[201, 215], [216, 234]], zip: [539, 595],
  phone: [113, 285], contactY: [235, 253], email: [29, 595], emailY: [266, 282],
  category: [[439, 238], [509, 238]],
  relief: { boxes: [[196, 287], [243, 287]], span: [369, 595], line: [283, 301] },
  signatory: { x: [30, 284, 595], line: [656, 685] }, left: 29, right: 595,
};
const quarterly: Background = {
  year: [32, 90], yearY: [110, 128],
  quarter: [[117, 115], [161, 115], [204, 115], [248, 115]],
  amended: [[305, 115], [349, 115]], withheld: [[406, 115], [449, 115]],
  sheets: [522, 551], tin: [[233, 276], [291, 334], [349, 391], [406, 477]],
  tinY: [145, 162], rdo: [549, 594], name: [176, 190],
  address: [[200, 217], [217, 234]], zip: [534, 594],
  phone: [104, 276], contactY: [235, 252], email: [104, 594], emailY: [253, 270],
  category: [[447, 238], [519, 238]],
  signatory: { x: [18, 305, 594], line: [680, 705] }, left: 18, right: 594,
};
const annual: Background = {
  year: [165, 207], shortYear: true, yearY: [116, 135],
  amended: [[306, 120], [356, 120]], sheets: [552, 591],
  tin: [[238, 279], [294, 336], [351, 393], [408, 476]],
  tinY: [153, 172], rdo: [547, 591], name: [185, 204],
  address: [[217, 237], [237, 257]], zip: [532, 591],
  phone: [23, 182], contactY: [288, 307], email: [183, 591], emailY: [288, 307],
  category: [[177, 258], [240, 258]], topAgent: [[493, 258], [543, 258]],
  signatory: { x: [23, 309, 591], line: [818, 851] }, left: 23, right: 591,
};
const layouts: Record<ReturnCode, Background> = {
  "1600VT": monthly,
  "1600PT": {
    ...monthly, yearY: [112, 131], tinY: [146, 162], name: [175, 191],
    amended: [[270, 114], [304, 114]], withheld: [[429, 114], [461, 114]],
    address: [[204, 221], [221, 239]], contactY: [240, 257], emailY: [271, 288],
    category: [[441, 242], [508, 242]],
    relief: { boxes: [[201, 291], [247, 291]], span: [367, 595], line: [288, 306] },
    signatory: { x: [30, 284, 595], line: [641, 675] },
  },
  "1601EQ": quarterly,
  "1601FQ": {
    ...quarterly, yearY: [116, 134],
    quarter: [[117, 120], [161, 120], [204, 120], [248, 120]],
    amended: [[305, 120], [349, 120]], withheld: [[406, 120], [449, 120]],
    tinY: [149, 166], name: [178, 195], address: [[206, 223], [223, 242]],
    contactY: [243, 260], emailY: [261, 279], category: [[447, 245], [519, 245]],
    relief: { boxes: [[175, 284], [218, 284]], span: [348, 594], line: [280, 296] },
    signatory: { x: [18, 305, 594], line: [705, 717] },
  },
  "1621": {
    ...quarterly, yearY: [146, 166],
    quarter: [[117, 150], [161, 150], [204, 150], [248, 150]],
    amended: [[305, 150], [349, 150]], withheld: [[406, 150], [449, 150]],
    tinY: [181, 201], name: [215, 231], address: [[245, 263], [263, 283]],
    contactY: [284, 305], emailY: [306, 326], category: [[447, 287], [519, 287]],
    signatory: { x: [18, 594], line: [626, 663] },
  },
  "1604C": annual,
  "1604E": {
    ...annual, yearY: [122, 142], tinY: [159, 178], name: [191, 210],
    amended: [[306, 126], [356, 126]], address: [[222, 242], [242, 263]],
    category: [[177, 264], [240, 264]], topAgent: [[492, 264], [541, 264]],
    contactY: [295, 313], emailY: [295, 313], phone: [23, 179], email: [180, 591],
    signatory: { x: [23, 309, 591], line: [761, 804] },
  },
  "1604F": {
    ...annual, year: [128, 183], shortYear: false, yearY: [112, 129],
    amended: [[312, 113], [366, 113]], sheets: [561, 590],
    tin: [[228, 271], [286, 328], [343, 386], [401, 473]], tinY: [146, 164],
    rdo: [547, 591], name: [177, 194], address: [[204, 224], [224, 242]],
    phone: [16, 171], email: [172, 591], contactY: [273, 290], emailY: [273, 290],
    category: [[172, 245], [228, 245]], topAgent: [[487, 245], [545, 245]],
    relief: { boxes: [[185, 293], [230, 293]], span: [358, 591], line: [291, 310] },
    signatory: { x: [16, 302, 591], line: [805, 855] },
    left: 16,
  },
};

function wrap(value: string, max: number) {
  let cut = value.length <= max ? value.length : value.lastIndexOf(" ", max);
  if (cut < 1) cut = max;
  return [value.slice(0, cut), value.slice(cut).trimStart()];
}

function remittanceAmounts(principal: number, penalties: number) {
  return {
    "tax withheld": decimal(principal),
    penalties: decimal(penalties),
    "total amount remitted": Number.isSafeInteger(principal + penalties) ? decimal(principal + penalties) : "",
  };
}

function expandedRemittances(review: readonly AnnualWithholdingQuarterReview[]) {
  const rows = [1, 2, 3, 4].map(quarter => {
    const match = review.find(row => row.quarter === quarter);
    if (match?.status !== "reconciled" || match.recordedPrincipal === undefined || match.recordedPenalties === undefined) return;
    return {
      principal: Math.round(match.recordedPrincipal * 100),
      penalties: Math.round(match.recordedPenalties * 100),
      receipt: match.receipts.length === 1 ? match.receipts[0] : undefined,
    };
  });
  return (row: number, total: boolean): Record<string, string> => {
    if (total) {
      if (!rows.every(item => item !== undefined)) return {};
      const principal = rows.reduce((sum, item) => sum + item.principal, 0);
      const penalties = rows.reduce((sum, item) => sum + item.penalties, 0);
      return Number.isSafeInteger(principal) && Number.isSafeInteger(penalties) ? remittanceAmounts(principal, penalties) : {};
    }
    const entry = rows[row];
    if (!entry) return {};
    const { receipt } = entry;
    return {
      ...remittanceAmounts(entry.principal, entry.penalties),
      "date of remittance": receipt ? receipt.paidOn.slice(5).replace("-", "/") + "/" + receipt.paidOn.slice(0, 4) : "",
      "bank or agency": receipt?.bank ?? "",
      "payment reference": receipt?.reference ?? "",
    };
  };
}

export async function buildAnnualRemittancePdf(
  filing: Filing, profile: Profile, workspace: Pick<Workspace, "entries" | "filings">,
  review: readonly AnnualWithholdingQuarterReview[],
) {
  const { returnTemplate } = await import("./return-templates");
  const bytes = await buildReturnPdf(await returnTemplate("1604E"), "1604E", filing, profile, workspace, {
    prefill: false, annualRemittances: review,
  });
  const amendment = filing.amended ? "-amended" : "";
  return { name: `BIR-1604-E-${filing.year}-${profile.tin}${profile.branch}${amendment}.pdf`, bytes };
}

export async function buildReturnPdf(
  template: ArrayBuffer | Uint8Array, code: ReturnCode, filing: Filing, profile: Profile,
  workspace: Pick<Workspace, "entries" | "filings">,
  options: {
    prefill: boolean;
    missingMonthsInactive?: boolean;
    noTreaty?: boolean;
    annualRemittances?: readonly AnnualWithholdingQuarterReview[];
  },
) {
  if (filing.form !== code || filing.profileId !== profile.id)
    throw new Error("The official return template does not match the selected filing.");
  const period = returnPeriod(filing, workspace.filings);
  const calculate = options.prefill && period.frequency !== "year";
  if (calculate && period.missing.length && !options.missingMonthsInactive)
    throw new Error("Confirm the months without a filing had no activity, or turn off filling the computation from saved records.");
  if (calculate && code === "1601FQ" && !options.noTreaty)
    throw new Error("Confirm that no payees qualified for treaty or special-law relief, or turn off filling the computation from saved records.");
  const amounts = calculate ? returnAmounts(filing, workspace) : undefined;
  const pdf = await PDFDocument.load(template);
  const form = pdf.getForm();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const heading = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [first, second] = pdf.getPages();
  const p = layouts[code];
  const clean = (value: string) => value.trim().replace(/\s+/g, " ");
  const name = clean(profile.name.toUpperCase());
  const tin = profile.tin + profile.branch.padStart(5, "0");
  const phone = profile.phone.replace(/[^\d]/g, "");
  const slots = ([left, right]: Span) => Math.round((right - left) / 14.4);

  function field(
    page: PDFPage, label: string, [left, right]: Span, [top, bottom]: Line,
    value = "", count?: number, rightAligned = false, ruled = false,
  ) {
    const input = form.createTextField(label);
    const text = clean(value);
    const width = right - left;
    if (count && text.length > count)
      throw new Error(`${label} exceeds the printed BIR boxes. Review the filing and turn off filling the computation from saved records if needed.`);
    let measured: number;
    try {
      measured = text ? font.widthOfTextAtSize(text, 9) : 0;
    } catch {
      throw new Error(`${label} contains a character the return’s PDF font cannot print.`);
    }
    if (count) {
      input.setMaxLength(count);
      input.enableCombing();
      input.setAlignment(TextAlignment.Center);
    } else if (rightAligned) input.setAlignment(TextAlignment.Right);
    if (text) input.setText(text);
    const inset = ruled || count ? 2.5 : 1;
    const height = Math.min(16, bottom - top - inset - 0.8);
    input.addToPage(page, {
      x: left + 0.4, y: page.getHeight() - bottom + inset,
      width: width - 0.8, height, borderWidth: 0, borderColor: undefined,
      backgroundColor: undefined, font,
    });
    const available = count ? (width - 1) / count : width - 3;
    const fit = measured && !count ? 9 * available / measured : 9;
    input.setFontSize(Math.min(9, fit, height * 0.76));
  }

  function ruledField(page: PDFPage, label: string, span: Span, line: Line, value = "") {
    const count = slots(span);
    field(page, label, span, line, value, value.length <= count ? count : undefined, false, true);
  }

  function choices(label: string, labels: string[], boxes: Check[], selected?: string) {
    const input = form.createRadioGroup(label);
    boxes.forEach(([x, top, size = 13], index) => {
      const option = labels[index];
      input.addOptionToPage(option, first, {
        x: x + 0.7, y: first.getHeight() - top - size + 0.7,
        width: size - 1.4, height: size - 1.4, borderWidth: 0, backgroundColor: undefined,
      });
    });
    if (selected) input.select(selected);
    input.updateAppearances((_group, widget) => {
      const { width, height } = widget.getRectangle();
      const margin = 2;
      const first = { x: margin, y: margin };
      const second = { x: width - margin, y: height - margin };
      const color = rgb(0, 0, 0);
      return {
        on: [
          ...drawLine({ start: first, end: second, thickness: 1, color }),
          ...drawLine({ start: { x: first.x, y: second.y }, end: { x: second.x, y: first.y }, thickness: 1, color }),
        ],
        off: [],
      };
    });
  }

  function decimalField(
    page: PDFPage, label: string, left: number, dot: number, right: number, line: Line,
    value: number | undefined, { defaultAmount = true, decimalWidth = 14 } = {},
  ) {
    const [whole, fraction] = value === undefined && !defaultAmount ? ["", ""] : decimal(value ?? 0).split(".");
    field(page, `${label} - pesos`, [left, dot], line, whole, undefined, true, true);
    field(page, `${label} - centavos`, [dot + decimalWidth, right], line, fraction, 2);
  }

  field(first, "Return year", p.year, p.yearY,
    String(filing.year).slice(p.shortYear ? 2 : 0), p.shortYear ? 2 : 4);
  if (p.month)
    field(first, "Return month", p.month, p.yearY, String(filing.month).padStart(2, "0"), 2);
  if (p.quarter) choices("Quarter", ["1", "2", "3", "4"], p.quarter, String(period.quarter));
  choices("Amended return", ["Yes", "No"], p.amended, filing.amended ? "Yes" : "No");
  if (p.withheld)
    choices("Any taxes withheld", ["Yes", "No"], p.withheld, amounts ? amounts.tax > 0 ? "Yes" : "No" : undefined);
  field(first, "Number of sheets attached", p.sheets, p.yearY);
  let offset = 0;
  p.tin.forEach((span, i) => {
    const count = i === 3 ? 5 : 3;
    field(first, i === 3 ? "TIN branch" : `TIN segment ${i + 1}`, span, p.tinY, tin.slice(offset, offset + count), count);
    offset += count;
  });
  field(first, "RDO code", p.rdo, p.tinY, profile.rdo, 3);
  ruledField(first, "Withholding agent name", [p.left, p.right], p.name, name);
  const [address1, address2] = wrap(clean(profile.address.toUpperCase()), slots([p.left, p.right]));
  ruledField(first, "Registered address", [p.left, p.right], p.address[0], address1);
  ruledField(first, "Registered address continued", [p.left, p.zip[0] - 70], p.address[1], address2);
  field(first, "ZIP code", p.zip, p.address[1], "", 4);
  ruledField(first, "Contact number", p.phone, p.contactY, phone);
  ruledField(first, "Email address", p.email, p.emailY);
  if (p.category) choices("Agent category", ["Private", "Government"], p.category);
  if (p.topAgent) choices("Top withholding agent", ["Yes", "No"], p.topAgent);
  if (p.relief) {
    choices("Availing of tax relief", ["Yes", "No"], p.relief.boxes, calculate && code === "1601FQ" ? "No" : undefined);
    field(first, "Specify tax relief", p.relief.span, p.relief.line);
  }
  const officerSpan: Span = p.signatory.x.length === 2 ? [160, 452]
    : profile.classification === "I" ? [p.signatory.x[0] + 4, p.signatory.x[1] - 5]
    : [p.signatory.x[1] + 4, p.signatory.x[2] - 5];
  field(first, "Signatory printed name and designation", officerSpan, p.signatory.line, profile.signatory.toUpperCase());
  const accreditation: Record<ReturnCode, Line> = {
    "1600PT": [692, 712], "1600VT": [702, 722],
    "1601EQ": [726, 748], "1601FQ": [738, 762], "1621": [681, 704],
    "1604C": [870, 892], "1604E": [825, 845], "1604F": [875, 897],
  };
  const agentFields: Span[] = p.month ? [[129, 259], [329, 429], [490, 595]]
    : period.frequency === "year" ? [[106, 275], [346, 428], [508, p.right]]
      : [[133, 275], [348, 434], [506, p.right]];
  const credentialLabels = ["Tax agent accreditation or attorney roll number", "Accreditation date of issue", "Accreditation date of expiry"];
  credentialLabels.forEach((label, i) =>
    field(first, label, agentFields[i], accreditation[code]));

  if (second) {
    const headers: Partial<Record<ReturnCode, [Span, Span, Line]>> = {
      "1600PT": [[34, 233], [234, 595], [123, 140]],
      "1600VT": [[35, 235], [236, 595], [115, 132]],
      "1601EQ": [[18, 218], [219, 594], [112, 130]],
      "1601FQ": [[18, 218], [219, 594], [117, 136]],
      "1621": [[18, 218], [219, 594], [110, 129]],
      "1604E": [[22, 223], [224, 591], [121, 141]],
      "1604F": [[21, 226], [227, 598], [100, 118]],
    };
    const header = headers[code];
    if (header) {
      field(second, "Page 2 TIN", header[0], header[2], tin, 14);
      const shortName = ["1601EQ", "1601FQ", "1604E", "1604F"].includes(code) && profile.classification === "I"
        ? profile.lastName.toUpperCase() || name : name;
      ruledField(second, "Page 2 withholding agent name", header[1], header[2], shortName);
    }
  }

  function table(
    page: PDFPage, label: string, columns: string[], edges: number[], cuts: number[], totalsFrom?: number,
    rowValues?: (row: number, total: boolean) => Record<string, string>,
  ) {
    for (let row = 0; row < cuts.length - 1; row++) {
      const total = totalsFrom !== undefined && row === cuts.length - 2;
      const values = rowValues?.(row, total);
      columns.forEach((column, i) => {
        if (total && i < totalsFrom) return;
        const monetary = ["tax withheld", "amount", "penalties", "adjustment", "total amount remitted"].includes(column);
        field(page, `${label} ${total ? "total" : row + 1} ${column}`,
          [edges[i], edges[i + 1]], [cuts[row], cuts[row + 1]], values ? values[column] ?? "" : monetary ? decimal(0) : "",
          undefined, monetary);
      });
    }
  }

  const overflow: string[][] = [];
  let overflowColumns: string[] = [];
  if (period.frequency === "year") {
    const dates = ["date of remittance", "bank or agency", "payment reference"];
    const cash = ["tax withheld", "penalties", "total amount remitted"];
    if (code === "1604C") {
      choices("Employee refunds released", ["Yes", "No"], [[217, 318, 8], [264, 318, 8]]);
      field(first, "Date of employee refunds", [470, 591], [308, 327]);
      decimalField(first, "Overremittance on compensation tax", 182, 350, 394, [327, 348], undefined);
      field(first, "First crediting month", [561, 591], [327, 348], "", 2);
      table(first, "1601-C month", [...dates, "tax withheld"], [98, 225, 351, 475, 591],
        [388, 401, 415, 428, 442, 455, 468, 482, 495, 509, 522, 536, 549, 563], 3);
      table(first, "1601-C continuation month", ["adjustment", "penalties", "total amount remitted"],
        [98, 262, 427, 591], [592, 605, 619, 632, 646, 659, 672, 686, 699, 713, 726, 740, 753, 767], 0);
    } else if (code === "1604E") {
      const edges = [85, 162, 243, 333, 414, 504, 591];
      const remittances = options.annualRemittances && expandedRemittances(options.annualRemittances);
      table(first, "1601-EQ quarter", [...dates, ...cash], edges, [384, 399, 414, 428, 443, 458], 3, remittances);
      table(first, "1606 month", [...dates, ...cash], edges,
        [515, 530, 545, 560, 575, 590, 605, 620, 635, 650, 665, 680, 695, 709], 3, remittances && (() => ({})));
    } else {
      const edges = [86, 187, 287, 388, 489, 591];
      const columns = [dates[0], dates[2], ...cash];
      table(first, "1601-FQ quarter", columns, edges, [360, 386, 406, 427, 448, 469], 2);
      table(first, "1602Q quarter", columns, edges, [510, 531, 552, 573, 594, 615], 2);
      table(first, "1603Q quarter", columns, edges, [657, 679, 700, 721, 743, 764], 2);
    }
  } else if (code !== "1604C" && code !== "1604E" && code !== "1604F") {
    const isMonthly = code === "1600VT" || code === "1600PT";
    const baseSpan = isMonthly ? [116, 290, 334] : [104, 276, 319];
    const withheldSpan = isMonthly ? [381, 554, 595] : [391, 549, 594];
    const amountLines: Record<string, [number, number[], number[]]> = {
      "1600VT": [13, [334, 352, 370, 388, 406, 424], [442, 462, 480, 498, 516, 534, 552, 570, 588, 606]],
      "1600PT": [13, [339, 357, 375, 392, 410, 429], [445, 461, 476, 492, 508, 523, 539, 555, 571, 586]],
      "1601EQ": [13, [295, 313, 330, 348, 365, 383, 400], [418, 435, 453, 470, 488, 505, 522, 540, 557, 575, 592, 610, 627]],
      "1601FQ": [14, [322, 340, 358, 377, 395, 414, 432], [450, 468, 486, 505, 523, 541, 559, 578, 596, 614, 632, 650, 669]],
      "1621": [13, [359, 380], [400, 421, 442, 463, 484, 511, 532, 553, 573, 595]],
    };
    const [firstItem, detailCuts, summaryCuts] = amountLines[code];
    const detailCount = detailCuts.length - 1;
    for (let i = 0; i < detailCount; i++) {
      const row = amounts?.rows[i];
      const item = firstItem + i;
      const line: Line = [detailCuts[i], detailCuts[i + 1]];
      if (code !== "1621") {
        field(first, `Item ${item} ATC`, isMonthly ? [43, 116] : [32, 104], line, row?.atc, 5);
        if (code === "1601FQ") decimalField(first, `Item ${item} tax rate`, 319, 348, 377, line, row?.rate, { defaultAmount: false });
        else field(first, `Item ${item} tax rate`, isMonthly ? [334, 363] : [319, 391], line, row ? decimal(row.rate) : "");
      }
      decimalField(first, `Item ${item} tax base`, baseSpan[0], baseSpan[1], baseSpan[2], line, row?.base);
      decimalField(first, `Item ${item} withheld`, withheldSpan[0], withheldSpan[1], withheldSpan[2], line, row?.tax);
    }
    for (let i = 0; i < summaryCuts.length; i++) {
      const item = firstItem + detailCount + i;
      const top = i === 0 ? detailCuts[detailCount] : summaryCuts[i - 1];
      const line: Line = [code === "1621" && item === 19 ? 491 : top, summaryCuts[i]];
      const value = !amounts || code === "1621" ? undefined
        : i === 0 || (code === "1601FQ" && i === 2) ? amounts.tax
        : code === "1601FQ" && i === 1 ? 0 : undefined;
      decimalField(first, `Item ${item} withheld or remitted`, withheldSpan[0], withheldSpan[1], withheldSpan[2], line, value);
    }
    if (code === "1601EQ")
      choices("Over-remittance option", ["Refund", "Tax credit certificate", "Carry forward"], [[191, 629], [268, 629], [413, 629]]);
    const paymentCuts = {
      "1600PT": [743, 761, 779, 798, 829],
      "1600VT": [750, 768, 786, 805, 835],
      "1601EQ": [773, 790, 807, 826, 853],
      "1601FQ": [784, 802, 820, 839, 869],
      "1621": [727, 748, 768, 789, 819],
    }[code]!;
    for (let i = 0; i < 4; i++) {
      const line: Line = [paymentCuts[i] + (i === 3 ? 11 : 0), paymentCuts[i + 1]];
      if (i === 3)
        field(first, "Other payment particulars", [121, 375], [paymentCuts[i], paymentCuts[i] + 11]);
      if (i !== 2)
        field(first, `Payment ${i + 1} bank or agency`, [121, isMonthly ? 184 : 190], line);
      field(first, `Payment ${i + 1} reference number`, [isMonthly ? 185 : 191, isMonthly ? 285 : 276], line);
      field(first, `Payment ${i + 1} date MMDDYYYY`, [isMonthly ? 285 : 276, withheldSpan[0]], line, "", 8);
      decimalField(first, `Payment ${i + 1} amount`, withheldSpan[0], withheldSpan[1], withheldSpan[2], line, undefined, { defaultAmount: false });
    }
    if (second && code === "1601FQ") {
      const columns = ["treaty code or country", "ATC", "nature of payment", "amount", "rate", "tax withheld"];
      table(second, "Treaty detail", columns, [37, 136, 179, 321, 435, 478, 594], [197, 210, 223, 237, 250, 264, 277], 5);
    }
    if (amounts && code !== "1621") {
      overflowColumns = ["ATC", "Tax base", "Tax rate", "Tax withheld"];
      overflow.push(...amounts.rows.slice(detailCount).map((row) =>
        [row.atc, decimal(row.base), `${decimal(row.rate)}%`, decimal(row.tax)]));
    }
    if (second && code === "1621") {
      const detail = amounts?.entries.map(({ values: v }, index) => [
        String(index + 1), v.registered_name.toUpperCase(), v.tin + v.branch_code.padStart(5, "0"),
        v.date_death, decimal(cents(v.income_payment)), decimal(cents(v.actual_amt_wthld)), v.date_wtheld,
      ]) ?? [];
      const columns = ["No", "Estate name", "TIN", "Date of death", "Withdrawal", "Tax withheld", "Date withheld"];
      const edges = [18, 45, 175, 248, 334, 420, 521, 594];
      for (let row = 0; row < 5; row++)
        columns.forEach((column, i) => {
          if (i > 0) field(second, `Estate ${row + 1} ${column}`,
            [edges[i], edges[i + 1]], [186 + row * 13.35, 199.35 + row * 13.35], detail[row]?.[i] ?? (i === 4 || i === 5 ? decimal(0) : ""), undefined, i === 4 || i === 5);
        });
      field(second, "Schedule 1 total withdrawals", [335, 420], [253, 266], decimal(amounts?.base ?? 0), undefined, true);
      field(second, "Schedule 1 total tax withheld", [421, 521], [253, 266], decimal(amounts?.tax ?? 0), undefined, true);
      overflowColumns = columns;
      overflow.push(...detail.slice(5));
    }
  }
  const continuationPages = Math.ceil(overflow.length / 36);
  for (let part = 0; part < continuationPages; part++) {
    const page = pdf.addPage([612, 936]);
    const title = `BIR Form ${returnNames[code]} - ${code === "1621" ? "Schedule 1" : "Tax computation"} continuation`;
    page.drawText(title, { x: 28, y: 892, size: 14, font: heading });
    field(page, "Continuation " + (part + 1) + " filer", [28, 584], [52, 71], `${name}  |  ${tin}  |  ${period.label}`);
    page.drawText(`Continuation page ${part + 1} of ${continuationPages}. The main return totals include these lines.`, {
      x: 28, y: 846, size: 9, font,
    });
    const columns: Span[] = code === "1621"
      ? [[28, 62], [62, 196], [196, 282], [282, 354], [354, 428], [428, 506], [506, 584]]
      : [[28, 167], [167, 306], [306, 445], [445, 584]];
    overflowColumns.forEach((label, i) =>
      page.drawText(label, { x: columns[i][0] + 2, y: 818, size: 9, font: heading }));
    overflow.slice(part * 36, (part + 1) * 36).forEach((row, index) => {
      const top = 125 + index * 20;
      const bottom = top + 19;
      page.drawLine({ start: { x: 28, y: 936 - bottom }, end: { x: 584, y: 936 - bottom }, thickness: 0.3, color: rgb(0.65, 0.65, 0.65) });
      row.forEach((value, i) => field(page, `Continuation ${part + 1} line ${index + 1} ${overflowColumns[i]}`, columns[i], [top, bottom], value));
    });
  }
  pdf.setTitle(`BIR Form ${returnNames[code]} - ${period.label}`);
  try {
    form.updateFieldAppearances(font);
    return await pdf.save();
  } catch {
    throw new Error("A value contains a character the return’s PDF font cannot draw. Review the saved name and address.");
  }
}

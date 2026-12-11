import {
  PDFDocument,
  StandardFonts,
  TextAlignment,
  type PDFPage,
  type PDFFont,
} from "pdf-lib";
import {
  cents,
  displayName,
  issues,
  type Entry,
  type Filing,
  type Profile,
} from "./domain";
import { presentCompensation } from "./payroll";
import {
  certificateOptions,
  type CertificateKind,
} from "./certificate-options";

const amountFormat = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function printable(text: string, font: PDFFont, size: number) {
  const line = text.trim().replace(/\s+/g, " ");
  try {
    return { line, width: font.widthOfTextAtSize(line, size) };
  } catch {
    throw new Error(
      "The certificate font could not print a character in the saved name or address. Review the record and use the BIR template for names the font does not support.",
    );
  }
}

function pageWriter(document: PDFDocument, page: PDFPage, font: PDFFont) {
  const height = page.getHeight();
  const form = document.getForm();
  // Coordinates are measured from the top left of the first page at 72 dpi.
  function text(
    value: string,
    x: number,
    baseline: number,
    width: number,
    align: "left" | "right" | "center" = "left",
    size = 8.5,
  ) {
    if (!value.trim()) return;
    const line = printable(value, font, size);
    const fontSize = line.width > width ? (size * width) / line.width : size;
    if (fontSize < 5)
      throw new Error("A certificate field is too long to print legibly.");
    const freeSpace = Math.max(0, width - (line.width * fontSize) / size);
    const offset =
      align === "right" ? freeSpace : align === "center" ? freeSpace / 2 : 0;
    page.drawText(line.line, {
      x: x + offset,
      y: height - baseline,
      size: fontSize,
      font,
    });
  }
  function digits(value: string, centers: number[], baseline: number) {
    for (const [index, char] of Array.from(value).entries()) {
      const center = centers[index];
      if (center === undefined)
        throw new Error(
          "An identification number exceeds the certificate boxes.",
        );
      text(char, center - 5, baseline, 10, "center");
    }
  }
  function field(
    name: string,
    x: number,
    top: number,
    width: number,
    boxHeight: number,
    options: { count?: number; value?: string; multiline?: boolean } = {},
  ) {
    const input = form.createTextField(name);
    if (options.count) {
      input.setMaxLength(options.count);
      input.enableCombing();
      input.setAlignment(TextAlignment.Center);
    }
    if (options.multiline) input.enableMultiline();
    if (options.value) {
      printable(options.value, font, 8);
      input.setText(options.value);
    }
    input.addToPage(page, {
      x,
      y: height - top - boxHeight,
      width,
      height: boxHeight,
      borderWidth: 0,
      backgroundColor: undefined,
      font,
    });
    const lineWidth = options.value
      ? printable(options.value, font, 8).width
      : 0;
    input.setFontSize(
      lineWidth > width - 4 && !options.multiline && !options.count
        ? Math.max(5, (8 * (width - 4)) / lineWidth)
        : 8,
    );
  }
  function employerType() {
    const group = form.createRadioGroup("Present Employer Type");
    for (const [label, x] of [
      ["Main employer", 117],
      ["Secondary employer", 200],
    ] as const)
      group.addOptionToPage(label, page, {
        x,
        y: height - 418,
        width: 11,
        height: 11,
        borderWidth: 0,
        backgroundColor: undefined,
      });
  }
  function amount(value: number, x: number, baseline: number, width: number) {
    text(amountFormat.format(value / 100), x, baseline, width, "right");
  }
  return { text, digits, field, employerType, amount };
}

type PageWriter = ReturnType<typeof pageWriter>;
const tin2316 = [
  93, 106, 118, 142, 154, 167, 192, 204, 217, 243, 257, 270, 283, 298,
];
const boxes = (first: number, step: number, count: number) =>
  Array.from({ length: count }, (_, index) => first + step * index);
const pad = (n: number) => String(n).padStart(2, "0");
const dateDigits = (year: number, month: number, day: number) =>
  `${pad(month)}${pad(day)}${year}`;
const lastDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();
const amountFrom = (values: Entry["values"], key: string) =>
  cents(values[key] || "0");

export function compensationCertificate(filing: Filing, entry: Entry) {
  const a = (key: string) => amountFrom(entry.values, key);
  const { exempt, taxable, nonTaxable, present } = presentCompensation(
    entry.values,
    entry.schedule,
  );
  const previous = a("prev_total_taxable");
  const presentWithheld =
    a("pres_tax_wthld") + a("amt_wthld_dec") - a("over_wthld");
  const previousWithheld = a("prev_tax_wthld");
  const credit = a("tax_credit_pera");
  for (const [key, total] of [
    ["pres_total_nontax_comp_income", nonTaxable],
    ["pres_total_comp", present],
    ["pres_nontax_gross_comp_income", nonTaxable + present],
    ["gross_comp_income", present + previous],
  ] as const) {
    if (entry.values[key]?.trim() && a(key) !== total)
      throw new Error(
        "The saved compensation totals disagree with the line items. Review the employee's non-taxable, taxable and combined compensation before generating Form 2316.",
      );
  }
  if (entry.values.net_taxable_comp_income?.trim() &&
      (filing.year >= 2018
        ? a("net_taxable_comp_income") !== present + previous
        : a("net_taxable_comp_income") > present + previous)) {
    throw new Error("Review the employee's net taxable compensation before generating Form 2316.");
  }
  if (presentWithheld < 0)
    throw new Error(
      "The withholding refund exceeds present-employer withholding for this employee.",
    );
  for (const date of [
    entry.values.employment_from,
    entry.values.employment_to,
  ]) {
    if (date && !date.startsWith(`${filing.year}-`))
      throw new Error(
        "Enter employment dates within the filing year before generating Form 2316.",
      );
  }
  return {
    exempt,
    taxable,
    nonTaxable,
    present,
    previous,
    presentWithheld,
    previousWithheld,
    credit,
    due: a("tax_due"),
  };
}

function write2316(
  w: PageWriter,
  filing: Filing,
  p: Profile,
  e: Entry,
  metadata?: Entry["values"],
) {
  const v = e.values;
  const comp = compensationCertificate(filing, e);
  const employment = (date: string | undefined, x: number) => {
    if (date)
      w.digits(date.slice(5).replace("-", ""), boxes(x + 8.5, 17.25, 4), 106);
    else
      w.field(
        x < 400 ? "Employment Period From MMDD" : "Employment Period To MMDD",
        x + 1,
        95,
        67,
        14,
        { count: 4 },
      );
  };
  w.digits(String(filing.year), boxes(134, 17.5, 4), 106);
  employment(v.employment_from, 388);
  employment(v.employment_to, 513);
  w.digits(v.tin + v.branch_code.padStart(5, "0"), tin2316, 134);
  w.text(displayName(v), 45, 160, 205, "left", 9);
  w.field("Employee RDO Code", 264, 150, 37, 13, { count: 3 });
  w.field("Employee Registered Address", 43, 177, 209, 13, {
    value: metadata?.certificate_address,
  });
  w.field("Employee Registered Address ZIP", 262, 177, 44, 13, { count: 4 });
  w.field("Employee Local Home Address", 43, 203, 209, 13);
  w.field("Employee Local Home ZIP", 262, 203, 44, 13, { count: 4 });
  w.field("Employee Foreign Address", 43, 230, 263, 13);
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    metadata?.certificate_birth_date || "",
  );
  w.field("Employee Birth Date MMDDYYYY", 48, 255, 99, 13, {
    count: 8,
    value: birth ? birth[2] + birth[3] + birth[1] : undefined,
  });
  w.field("Employee Contact Number", 168, 255, 138, 13, { count: 11 });
  const minimumWage = e.schedule === "D2";
  w.amount(minimumWage ? amountFrom(v, "pres_nontax_basic_smw_day") : 0, 212, 284, 94);
  w.amount(minimumWage ? amountFrom(v, "pres_nontax_basic_smw_month") : 0, 212, 303, 94);
  if (minimumWage) w.text("X", 49, 320, 12, "center", 10);
  w.digits(p.tin + p.branch.padStart(5, "0"), tin2316, 346);
  w.text(p.name, 45, 372, 258, "left", 9);
  w.field("Present Employer Registered Address", 43, 389, 210, 13, {
    value: p.address,
  });
  w.field("Present Employer ZIP", 260, 388, 46, 14, { count: 4 });
  w.employerType();
  for (const [label, x, width, count] of [
    ["First", 87, 38, 3],
    ["Second", 137, 38, 3],
    ["Third", 187, 36, 3],
    ["Branch", 236, 69, 5],
  ] as const)
    w.field(`Previous Employer TIN ${label}`, x, 432, width, 14, { count });
  w.field("Previous Employer Name", 43, 458, 263, 13);
  w.field("Previous Employer Registered Address", 43, 485, 209, 13);
  w.field("Previous Employer ZIP", 261, 485, 45, 13, { count: 4 });

  const withheld = comp.presentWithheld + comp.previousWithheld;
  [
    comp.present + comp.nonTaxable,
    comp.nonTaxable,
    comp.present,
    comp.previous,
    comp.present + comp.previous,
    comp.due,
    comp.presentWithheld,
    comp.previousWithheld,
    withheld,
    comp.credit,
    withheld + comp.credit,
  ].forEach((value, n) =>
    w.amount(
      value,
      210,
      [522, 542, 562, 581, 601, 622, 643, 658, 679, 700, 719][n],
      96,
    ),
  );
  comp.exempt.forEach((value, n) =>
    w.amount(value, 486, [153, 173, 193, 212, 232, 251, 270, 290, 309][n], 96),
  );
  w.amount(comp.nonTaxable, 486, 329, 96);
  // The September 2021 template prints fixed amount boxes even for components
  // outside the three compensation buckets captured by the Alphalist.
  for (const [baseline, value] of [
    [366, comp.taxable[0]], [385, 0], [405, 0], [424, 0], [444, 0],
    [471, 0], [489, 0], [514, 0], [534, 0], [554, 0], [573, comp.taxable[1]],
    [592, 0], [612, 0], [641, comp.taxable[2]], [660, 0], [679, comp.present],
  ]) w.amount(value, 486, baseline, 96);
  if (comp.taxable[2]) w.text("Other taxable compensation", 344, 641, 128);
  w.amount(0, 541, 823, 37);
  w.text(p.signatory, 64, 768, 230, "center");
  w.text(displayName(v), 64, 799, 230, "center");
  if (/^Y(?:ES)?$/i.test(v.subs_filing || "")) {
    w.text(p.signatory, 64, 878, 230, "center");
    w.text(displayName(v), 382, 892, 139, "center");
  }
}

function writeTaxCertificate(
  w: PageWriter,
  kind: "2306" | "2307",
  f: Filing,
  p: Profile,
  e: Entry,
  metadata?: Entry["values"],
) {
  const v = e.values;
  const creditable = kind === "2307";
  const isQap = f.form === "1601EQ";
  const isAnnual = f.form === "1604F";
  const fromMonth = isAnnual
    ? 1
    : isQap
      ? f.month - ((f.month - 1) % 3)
      : f.month;
  const toMonth = isQap ? fromMonth + 2 : f.month;
  w.digits(
    dateDigits(f.year, fromMonth, 1),
    boxes(creditable ? 158 : 155, 13, 8),
    119,
  );
  w.digits(
    dateDigits(f.year, toMonth, lastDay(f.year, toMonth)),
    boxes(creditable ? 406 : 404, 13, 8),
    119,
  );
  const tin = (base: number) =>
    [0, 10, 24, 51, 63, 77, 102, 116, 129, 152, 166, 179, 192, 206].map(
      (x) => x + base,
    );
  w.digits(
    v.tin + v.branch_code.padStart(5, "0"),
    tin(creditable ? 214 : 208),
    149,
  );
  w.digits(p.tin + p.branch.padStart(5, "0"), tin(creditable ? 215 : 207), 264);
  w.text(displayName(v), 37, 176, 550, "left", 9);
  w.text(p.name, 37, 291, 550, "left", 9);
  w.field("Payee Registered Address", 35, creditable ? 193 : 191, 500, 14, {
    value: metadata?.certificate_address,
  });
  w.field("Payee ZIP", 543, creditable ? 193 : 191, 48, 14, { count: 4 });
  w.field(
    "Payee Foreign Address",
    35,
    creditable ? 222 : 221,
    creditable ? 555 : 428,
    14,
  );
  if (!creditable) w.field("Payee ICR Number", 468, 221, 123, 14);
  w.field("Payor Registered Address", 35, creditable ? 309 : 307, 500, 14, {
    value: p.address,
  });
  w.field("Payor ZIP", 543, creditable ? 309 : 307, 48, 14, { count: 4 });
  const atc = f.form === "1621" ? "WI165" : v.atc_code || "";
  const description =
    v.nature_income ||
    (f.form === "1621"
      ? "Withdrawal from decedent's deposit"
      : v.fringe_benefit
        ? "Fringe benefits"
        : "");
  const payment = cents(v.monetary_value || v.income_payment || "0");
  const tax = amountFrom(v, "actual_amt_wthld");
  if (creditable) {
    const business =
      /^W[BV]/.test(atc) || ["1600VT", "1600PT"].includes(f.form);
    const y = business ? 545 : 376;
    const total = business ? 681 : 512;
    w.field("Nature of Income Payment", 21, y - 9, 152, 11, {
      value: description,
    });
    w.text(atc, 177, y, 43, "center");
    const month = (f.month - 1) % 3;
    const expandedRows = [376, 390, 403, 417, 430, 444, 458, 471, 485, 499, 512];
    const businessRows = [545, 559, 572, 586, 599, 613, 627, 640, 654, 668, 681];
    for (const baseline of [...expandedRows, ...businessRows]) {
      const populated = baseline === y || baseline === total;
      for (let column = 0; column < 3; column++) {
        w.amount(populated && column === month ? payment : 0, 222 + column * 73, baseline, 67);
      }
      w.amount(populated ? payment : 0, 441, baseline, 66);
      w.amount(populated ? tax : 0, 513, baseline, 80);
    }
    w.text(p.signatory, 22, 746, 572, "center");
  } else {
    w.field("Nature of Income Payment", 21, 349, 240, 11, {
      value: description,
    });
    w.text(atc, 265, 358, 70, "center");
    for (let row = 0; row <= 10; row++) {
      const baseline = 358 + row * 13;
      const populated = row === 0 || row === 10;
      w.amount(populated ? payment : 0, 340, baseline, 125);
      w.amount(populated ? tax : 0, 470, baseline, 123);
    }
    w.text(p.signatory, 22, 551, 458, "center");
  }
}

function write2304(
  w: PageWriter,
  f: Filing,
  p: Profile,
  e: Entry,
  metadata?: Entry["values"],
) {
  const v = e.values;
  const corporate = Boolean(v.registered_name);
  w.digits(String(f.year), boxes(113, 13.25, 4), 127);
  const tin = [111, 123, 135, 158, 170, 182, 205, 217, 229, 255, 267, 279];
  // The 1999 form has room for three branch digits. Preserve the full code on its line.
  const legacyTin = (value: string, branch: string, baseline: number) => {
    w.digits(value, tin.slice(0, 9), baseline);
    w.field(`Branch Code ${baseline}`, 249, baseline - 13, 37, 17, {
      count: 4,
      value: branch,
    });
  };
  legacyTin(v.tin, v.branch_code, 176);
  legacyTin(p.tin, p.branch, 438);
  if (corporate) w.text(v.registered_name, 39, 216, 244);
  else
    [v.last_name, v.first_name, v.middle_name].forEach((s, i) =>
      w.text(s || "", 68, 254 + i * 24, 214),
    );
  if (p.classification === "N") w.text(p.name, 39, 472, 245);
  else
    [p.lastName, p.firstName, p.middleName].forEach((s, i) =>
      w.text(s, 68, 507 + i * 23, 214),
    );
  w.field("Payee Registered Address", 67, 324, 218, 15, {
    value: metadata?.certificate_address,
  });
  w.field("Payee ZIP", 236, 341, 49, 18, { count: 4 });
  w.field("Payee Foreign Address", 67, 371, 218, 14);
  w.field("Payor Registered Address", 67, 576, 218, 39, {
    value: p.address,
    multiline: true,
  });
  w.field("Payor ZIP", 237, 621, 48, 18, { count: 4 });
  const rows: Record<string, number> = {
    II110: 202,
    II051: 226,
    II060: 248,
    II070: 273,
    II120: 297,
    II090: 320,
    IC170: 409,
    IC130: 433,
    IC140: 457,
    IC120: 481,
    IC021: 504,
    IC160: 546,
  };
  const baseline = rows[v.atc_code] ?? (corporate ? 588 : 359);
  if (!rows[v.atc_code])
    w.field(
      "Other Non-Withheld Income Description",
      315,
      baseline - 12,
      143,
      15,
      { value: v.nature_income || "Other non-withheld income" },
    );
  const income = amountFrom(v, "income_payment");
  for (const y of [...Object.values(rows), 359, 380, 588, 612, 637]) {
    const amount = y === baseline || y === 637 ? income : 0;
    const [whole, fraction] = amountFormat.format(amount / 100).split(".");
    w.text(whole, 475, y, 73, "right");
    w.text(fraction, 557, y, 15);
  }
  w.text(p.signatory, 65, 700, 225, "center");
}

export async function buildCertificate(
  template: ArrayBuffer | Uint8Array,
  kind: CertificateKind,
  filing: Filing,
  p: Profile,
  entry: Entry,
  metadata?: Entry["values"],
) {
  if (
    entry.filingId !== filing.id ||
    p.id !== filing.profileId ||
    !certificateOptions(filing, entry).includes(kind)
  )
    throw new Error("This record does not support the selected certificate.");
  const problems = issues(entry, filing);
  if (problems.length) throw new Error(problems.join(" "));
  const document = await PDFDocument.load(template);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const w = pageWriter(document, document.getPage(0), font);
  if (kind === "2316") write2316(w, filing, p, entry, metadata);
  else if (kind === "2304") write2304(w, filing, p, entry, metadata);
  else writeTaxCertificate(w, kind, filing, p, entry, metadata);
  document.setTitle(`BIR Form ${kind} - ${filing.year}`);
  document.getForm().updateFieldAppearances(font);
  return document.save({ updateFieldAppearances: false });
}

import {
  formFor,
  issues,
  profileSchema,
  uid,
  type Entry,
  type Filing,
  type Profile,
  type Workspace,
} from "./domain";

type DbfRow = Record<string, string>;
type Column = { name: string; kind: string; width: number; start: number };
const decoder = new TextDecoder("windows-1252");

export function readLegacyDbf(bytes: Uint8Array, required: readonly string[]) {
  if (
    bytes.byteLength < 33 ||
    ![0x03, 0x30, 0x31, 0x32, 0x83, 0xf5].includes(bytes[0])
  )
    throw new Error("Choose a Visual FoxPro DBF file from Alphalist.");
  if (![0, 0x03, 0x57].includes(bytes[29]))
    throw new Error(
      "This DBF uses a different code page from the Alphalist Windows installation.",
    );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(4, true);
  const headerLength = view.getUint16(8, true);
  const recordLength = view.getUint16(10, true);
  if (
    recordLength === 0 ||
    headerLength < 33 ||
    headerLength + count * recordLength > bytes.length
  )
    throw new Error("The DBF header or records are incomplete.");
  const columns: Column[] = [];
  const names = new Set<string>();
  let start = 1;
  let descriptor = 32;
  for (
    ;
    descriptor < headerLength && bytes[descriptor] !== 0x0d;
    descriptor += 32
  ) {
    if (descriptor + 32 > headerLength)
      throw new Error("The DBF column descriptors are incomplete.");
    const name = decoder
      .decode(bytes.subarray(descriptor, descriptor + 11))
      .split("\0")[0]
      .trim()
      .toLowerCase();
    const kind = String.fromCharCode(bytes[descriptor + 11]);
    const width = bytes[descriptor + 16];
    if (!name || !width || names.has(name))
      throw new Error("Invalid columns in the DBF file.");
    names.add(name);
    columns.push({ name, kind, width, start });
    start += width;
  }
  if (
    descriptor >= headerLength ||
    start !== recordLength ||
    !required.every((key) => names.has(key))
  )
    throw new Error(
      "This DBF does not have the expected Alphalist table layout.",
    );
  const selected = columns.filter((column) => /^([CNFDL])$/.test(column.kind));
  if (!required.every((key) => selected.some(({ name }) => name === key)))
    throw new Error("The DBF uses unsupported data types for required fields.");
  return function* records(): Generator<{ line: number; row: DbfRow }> {
    for (let index = 0; index < count; index++) {
      const offset = headerLength + index * recordLength;
      if (bytes[offset] === 0x2a) continue; // FoxPro deleted record flag.
      if (bytes[offset] !== 0x20)
        throw new Error(`Invalid DBF record flag at row ${index + 1}.`);
      const row: DbfRow = {};
      for (const { name, kind, width, start } of selected) {
        const cell = decoder
          .decode(bytes.subarray(offset + start, offset + start + width))
          .replace(/\0/g, "")
          .trim();
        row[name] =
          kind === "D" && /^\d{8}$/.test(cell) && cell !== "00000000"
            ? `${cell.slice(0, 4)}-${cell.slice(4, 6)}-${cell.slice(6)}`
            : kind === "D" && cell === "00000000"
              ? ""
              : cell;
      }
      yield { line: index + 1, row };
    }
  };
}

function branch(code: string) {
  return /^\d{1,4}$/.test(code) ? code.padStart(4, "0") : code;
}

// ALPHADTL's stored DBF names come from its field descriptors. Long names are
// the corresponding EFSBIR.DBC field aliases, including collision suffixes.
export const detailAliases: Record<string, string> = {
  registered_name: "registered",
  middle_name: "middle_nam",
  branch_code: "branch_cod",
  employment_from: "employment",
  employment_to: "employmen2",
  status_code: "status_cod",
  subs_filing: "subs_filin",
  factor_used: "factor_use",
  actual_amt_wthld: "actual_amt",
  income_payment: "income_pay",
  pres_taxable_salaries: "pres_taxab",
  pres_taxable_13th_month: "pres_taxa2",
  pres_tax_wthld: "pres_tax_w",
  pres_nontax_salaries: "pres_nonta",
  pres_nontax_13th_month: "pres_nont2",
  prev_taxable_salaries: "prev_taxab",
  prev_taxable_13th_month: "prev_taxa2",
  prev_tax_wthld: "prev_tax_w",
  prev_nontax_salaries: "prev_nonta",
  prev_nontax_13th_month: "prev_nont2",
  pres_nontax_sss_gsis_oth_cont: "pres_nont3",
  prev_nontax_sss_gsis_oth_cont: "prev_nont3",
  amt_wthld_dec: "amt_wthld_",
  heath_premium: "heath_prem",
  fringe_benefit: "fringe_ben",
  monetary_value: "monetary_v",
  net_taxable_comp_income: "net_taxabl",
  gross_comp_income: "gross_comp",
  prev_nontax_de_minimis: "prev_nont4",
  prev_total_nontax_comp_income: "prev_total",
  prev_taxable_basic_salary: "prev_taxa3",
  pres_nontax_de_minimis: "pres_nont4",
  pres_taxable_basic_salary: "pres_taxa3",
  pres_total_comp: "pres_total",
  pres_total_nontax_comp_income: "pres_tota2",
  prev_nontax_gross_comp_income: "prev_nont5",
  prev_nontax_basic_smw: "prev_nont6",
  prev_nontax_holiday_pay: "prev_nont7",
  prev_nontax_overtime_pay: "prev_nont8",
  prev_nontax_night_diff: "prev_nont9",
  prev_nontax_hazard_pay: "prev_non10",
  pres_nontax_gross_comp_income: "pres_nont5",
  pres_nontax_basic_smw_day: "pres_nont6",
  pres_nontax_basic_smw_month: "pres_nont7",
  pres_nontax_basic_smw_year: "pres_nont8",
  pres_nontax_holiday_pay: "pres_nont9",
  pres_nontax_overtime_pay: "pres_non10",
  pres_nontax_night_diff: "pres_non11",
  pres_nontax_hazard_pay: "pres_non12",
  prev_total_taxable: "prev_tota2",
  nontax_basic_sal: "nontax_bas",
  tax_basic_sal: "tax_basic_",
  nationality: "nationalit",
  reason_separation: "reason_sep",
  employment_status: "employmen3",
  date_wtheld: "date_wthel",
  tax_credit_pera: "tax_credit",
  nature_income: "atc_desc",
};

export function importLegacyDetails(
  filing: Filing,
  agent: Profile,
  bytes: Uint8Array,
): Entry[] {
  const actualForm = filing.form === "SAWT" ? filing.sawtReturn : filing.form;
  const actualPeriod = `${filing.year}-${String(filing.month).padStart(2, "0")}`;
  const schemas = formFor(filing).schedules;
  const rows = readLegacyDbf(bytes, [
    "form_type",
    "employer_t",
    "employer_b",
    "retrn_peri",
    "schedule_n",
    "tin",
    "branch_cod",
  ]);
  const entries: Entry[] = [];
  for (const { line, row } of rows()) {
    if (
      row.form_type.toUpperCase() !== actualForm ||
      row.employer_t !== agent.tin ||
      branch(row.employer_b) !== agent.branch ||
      !row.retrn_peri.startsWith(`${actualPeriod}-`)
    )
      continue;
    const schema =
      schemas.length === 1
        ? schemas[0]
        : schemas.find((item) => item.id === row.schedule_n.toUpperCase());
    if (!schema)
      throw new Error(
        `DBF row ${line} has an unknown schedule for this filing.`,
      );
    const values = Object.fromEntries(
      schema.fields.map(({ key }) => [
        key,
        row[detailAliases[key] ?? key] ?? "",
      ]),
    );
    values.branch_code = branch(values.branch_code);
    if (values.atc_code) values.atc_code = values.atc_code.toUpperCase();
    const entry: Entry = {
      id: uid(),
      filingId: filing.id,
      schedule: schema.id,
      values,
    };
    const problems = issues(entry, filing);
    if (problems.length)
      throw new Error(`DBF row ${line}: ${problems.join(" ")}`);
    entries.push(entry);
  }
  if (!entries.length)
    throw new Error(
      "No legacy DBF records match this withholding agent, form and return month.",
    );
  return entries;
}

const partyFields = [
  "tin",
  "branch_cod",
  "tpclsf",
  "registered",
  "last_name",
  "first_name",
  "middle_nam",
];
const partyKey = (tin: string, branchCode: string) => `${tin}-${branchCode}`;

export function importLegacyProfiles(
  bytes: Uint8Array,
  saved: Profile[],
): Profile[] {
  const rows = readLegacyDbf(bytes, [...partyFields, "rdo_code"]);
  const existing = new Set(
    saved.map((profile) => partyKey(profile.tin, profile.branch)),
  );
  const added: Profile[] = [];
  for (const { line, row } of rows()) {
    const code = branch(row.branch_cod);
    const key = partyKey(row.tin, code);
    if (existing.has(key)) continue;
    const name =
      row.tpclsf === "I"
        ? [row.last_name, row.first_name, row.middle_nam]
            .filter(Boolean)
            .join(", ")
        : row.registered;
    const parsed = profileSchema.safeParse({
      id: uid(),
      name,
      tin: row.tin,
      branch: code,
      rdo: row.rdo_code,
      classification: row.tpclsf,
      firstName: row.first_name,
      lastName: row.last_name,
      middleName: row.middle_nam,
      address: [row.substreet, row.street, row.barangay, row.district, row.city]
        .filter(Boolean)
        .join(", "),
      phone: row.phone || "",
      signatory: "",
    });
    if (!parsed.success)
      throw new Error(
        `DBF row ${line} has incomplete withholding agent registration.`,
      );
    added.push(parsed.data);
    existing.add(key);
  }
  return added;
}

export function importLegacyRecipients(
  bytes: Uint8Array,
  saved: Workspace["recipients"],
): Workspace["recipients"] {
  const rows = readLegacyDbf(bytes, [...partyFields, "birth_date"]);
  const existing = new Set(
    saved.map(({ values }) => partyKey(values.tin, values.branch_code)),
  );
  const added: Workspace["recipients"] = [];
  for (const { line, row } of rows()) {
    const code = branch(row.branch_cod);
    const key = partyKey(row.tin, code);
    if (existing.has(key)) continue;
    const values = {
      tin: row.tin,
      branch_code: code,
      registered_name: row.registered,
      last_name: row.last_name,
      first_name: row.first_name,
      middle_name: row.middle_nam,
      certificate_address: [row.address1, row.address2]
        .filter(Boolean)
        .join(", "),
      certificate_birth_date: row.birth_date,
    };
    if (
      !/^\d{9}$/.test(values.tin) ||
      !/^\d{4}$/.test(values.branch_code) ||
      ![values.registered_name, values.first_name, values.last_name].some(
        Boolean,
      )
    )
      throw new Error(`DBF row ${line} has incomplete recipient registration.`);
    added.push({ id: uid(), values });
    existing.add(key);
  }
  return added;
}

import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { readWorkbook } from "minkexcel";
import { expect, it } from "vitest";
import type { Entry, Filing, Profile, Workspace } from "#lib/alphalist/lib/domain.ts";
import { buildFilingZip } from "#lib/alphalist/lib/filing-zip.ts";

it("bundles the populated months of one QAP quarter with its Excel report", async () => {
  const profile: Profile = {
    id: "agent", name: "TEST COMPANY", tin: "999001111", branch: "0000", rdo: "039",
    classification: "N", firstName: "", lastName: "", middleName: "", address: "", phone: "", signatory: "",
  };
  const september: Filing = {
    id: "sep", profileId: profile.id, form: "1601EQ", year: 2026, month: 9, amended: false,
  };
  const july = { ...september, id: "jul", month: 7 };
  const august = { ...september, id: "aug", month: 8 };
  const otherQuarter = { ...september, id: "oct", month: 10 };
  const otherTaxpayer = { ...july, id: "other", profileId: "other" };
  function record(filing: Filing, income: string, tax: string): Entry {
    return {
      id: filing.id, filingId: filing.id, schedule: "D1",
      values: {
        tin: "999002222", branch_code: "0005", registered_name: "TEST SERVICES",
        atc_code: "WI010", tax_rate: "2.00", income_payment: income, actual_amt_wthld: tax,
      },
    };
  }
  const workspace: Workspace = {
    version: 1, profiles: [profile], recipients: [],
    filings: [september, july, august, otherQuarter, otherTaxpayer],
    entries: [
      record(september, "150.00", "3.00"), record(july, "200.25", "4.01"),
      record(otherQuarter, "900.00", "18.00"), record(otherTaxpayer, "999.00", "19.98"),
    ],
  };

  const zip = await buildFilingZip(september, workspace);
  const archive = unzipSync(zip.bytes);
  const paths = Object.keys(archive);
  const datPaths = paths.filter(path => path.endsWith(".dat")).sort();
  expect(datPaths).toEqual([
    "alphalist-output/DAT Files/99900111100000720261601EQ.dat",
    "alphalist-output/DAT Files/99900111100000920261601EQ.dat",
  ]);
  expect(new TextDecoder().decode(archive[datPaths[0]])).toContain("07/2026,200.25,4.01");
  const reports = paths.filter(path => path.endsWith(".xlsx"));
  expect(reports).toEqual([expect.stringMatching(/^alphalist-output\/[^/]+\.xlsx$/)]);
  const contents = unzipSync(archive[reports[0]]);
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  expect({
    dat: datPaths.map(path => digest(archive[path])),
    worksheet: digest(contents["xl/worksheets/sheet1.xml"]),
  }).toMatchInlineSnapshot(`
    {
      "dat": [
        "ef8447db67d49eb8d7ac313ff9314218d5d16827d56bbc6599a7ffa30d5e6b03",
        "a800ce29224465b478d7f08655e18ccb7c74ed9d8dacc8e60fb245ca78f3cf49",
      ],
      "worksheet": "5387165c9305bc82f48f88d026d8ff436cc175d7054717db652758fdff0a5ff5",
    }
  `);
  const workbook = await readWorkbook(archive[reports[0]]);
  let totals: unknown;
  workbook.worksheets[0].eachRow(row => {
    if (row.getCell(1).text.startsWith("Grand Total")) {
      totals = row.values.map(value =>
        value && typeof value === "object" && "formula" in value ? value.result : value
      );
    }
  });
  expect(totals).toEqual(expect.arrayContaining([350.25, 7.01]));
});

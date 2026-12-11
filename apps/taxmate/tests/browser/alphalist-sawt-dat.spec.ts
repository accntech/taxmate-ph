import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";

test("SAWT keeps return setup in the Import dialog and generates DAT from Excel records", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const key = "taxmate.alphalist.v1";
    if (localStorage.getItem(key)) return;
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        profiles: [
          {
            id: "p1",
            name: "TEST COMPANY",
            tin: "999001111",
            branch: "0004",
            rdo: "039",
            classification: "N",
            address: "",
            phone: "",
            signatory: "",
            firstName: "",
            lastName: "",
            middleName: "",
          },
        ],
        filings: [
          {
            id: "existing-sawt",
            profileId: "p1",
            form: "SAWT",
            year: 2026,
            month: 3,
            amended: false,
          },
        ],
        entries: [],
        recipients: [],
      }),
    );
  });
  await page.goto("/alphalist/filings/existing-sawt");
  await expect(page.getByRole("heading", { name: "Filing totals", exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Attached return", exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Return form" })).toHaveCount(0);
  const importer = page.getByRole("button", { name: "Import", exact: true });
  const generate = page.getByRole("button", { name: "Generate", exact: true });
  await importer.click();
  const importDialog = page.getByRole("dialog", { name: "Import records", exact: true });
  await expect(importDialog.getByRole("button", { name: /^(Import (CSV|DAT|DBF)|Download CSV template)$/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await generate.click();
  await expect(page.getByRole("alert")).toHaveText("Open Import and set the SAWT return form before generating files.");
  await importer.click();
  await page.getByRole("button", { name: "Set return form", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Set SAWT return form", exact: true });
  await setup.getByRole("combobox", { name: "Return form", exact: true }).click();
  await page.getByRole("option", { name: "2551Q", exact: true }).click();
  await setup.getByRole("button", { name: "Save", exact: true }).click();
  await expect(setup).toBeHidden();
  await page.reload();
  await expect(page.getByText("2551Q · Mar 2026 · Original", { exact: true })).toBeVisible();
  await importer.click();
  await expect(importDialog.getByRole("button", { name: /^(Change|Set) return form$/ })).toHaveCount(0);
  const fixture = [
    'HSAWT,H2551Q,999001111,0004,"TEST COMPANY","","","",03/2026,039',
    'DSAWT,D2551Q,1,999002222,0005,"TEST SERVICES",,,,03/2026,,WI010,2.00,10000.00,200.00',
    "CSAWT,C2551Q,999001111,0004,03/2026,10000.00,200.00",
    "",
  ].join("\r\n");
  async function uploadWorkbook(name: string) {
    const fileChooser = page.waitForEvent("filechooser");
    await importDialog.getByRole("button", { name: "Choose .xlsx or .xls file" }).click();
    await (await fileChooser).setFiles({
      name,
      mimeType: "application/vnd.ms-excel",
      buffer: await readFile(new URL(`./fixtures/${name}`, import.meta.url)),
    });
  }
  await uploadWorkbook("sawt-formula.xls");
  await expect(importDialog.getByText(/Cell H2 has a formula or error/)).toBeVisible();
  await expect(importDialog.getByRole("button", { name: "Import 0 records", exact: true })).toBeDisabled();
  await importDialog.getByRole("button", { name: "Pick another" }).click();
  await uploadWorkbook("sawt.xls");
  await importDialog.getByRole("button", { name: "Import 1 record", exact: true }).click();
  await importDialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await generate.click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("alphalist-2551Q-9990011110004-2026-03.zip");
  const archive = unzipSync(await readFile(await download.path()));
  const dat = archive["alphalist-output/DAT Files/99900111100040320262551Q.dat"];
  expect(Buffer.from(dat).toString("utf8")).toBe(fixture);
});

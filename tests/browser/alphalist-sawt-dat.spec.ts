import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("an existing SAWT filing accepts a return code and imports and re-exports its DAT", async ({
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
  const actions = page.getByRole("button", { name: "More filing actions" });
  await actions.click();
  const importButton = page.getByRole("menuitem", {
    name: "Import DAT",
    exact: true,
  });
  await expect(importButton).toBeDisabled();
  await page.keyboard.press("Escape");
  await page
    .getByRole("combobox", { name: "Return form" })
    .selectOption("2551Q");
  await actions.click();
  await expect(importButton).toBeEnabled();
  const fixture = [
    'HSAWT,H2551Q,999001111,0004,"TEST COMPANY","","","",03/2026,039',
    'DSAWT,D2551Q,1,999002222,0005,"TEST SERVICES",,,,03/2026,,WI010,2.00,10000.00,200.00',
    "CSAWT,C2551Q,999001111,0004,03/2026,10000.00,200.00",
    "",
  ].join("\r\n");
  const fileChooser = page.waitForEvent("filechooser");
  await importButton.click();
  await (
    await fileChooser
  ).setFiles({
    name: "fixture.dat",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(fixture),
  });
  await page
    .getByRole("button", { name: "Import records", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "TEST SERVICES", exact: true }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export DAT", exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("99900111100040320262551Q.dat");
  expect(await readFile(await download.path(), "utf8")).toBe(fixture);
});

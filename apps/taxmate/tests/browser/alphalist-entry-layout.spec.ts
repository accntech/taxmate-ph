import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { readWorkbook, writeWorkbook } from "minkexcel";
import type { Form, Workspace } from "../../src/lib/alphalist/lib/domain";

const forms: Form[] = JSON.parse(readFileSync(new URL("../../src/lib/alphalist/lib/catalog.json", import.meta.url), "utf8"));

function recipientActions(page: Page, name: string) {
  return page.getByRole("button", { name: `More actions for ${name}`, exact: true });
}

async function editRecipient(page: Page, name: string) {
  await recipientActions(page, name).click();
  await page.getByRole("menuitem", { name: `Edit ${name}`, exact: true }).click();
}

function workspaceFor(formId: string): Workspace {
  const form = forms.find((form) => form.id === formId)!;
  return {
    version: 1,
    profiles: [{ id: "agent", name: "LAYOUT TEST", tin: "123456789", branch: "0000", rdo: "039", classification: "N", address: "", signatory: "", phone: "", firstName: "", lastName: "", middleName: "" }],
    filings: [{ id: "filing", profileId: "agent", form: formId, year: 2026, month: 12, amended: false, ...(formId === "SAWT" ? { sawtReturn: "1701Q" as const } : {}) }],
    entries: form.schedules.map((schedule) => ({
      id: schedule.id, filingId: "filing", schedule: schedule.id,
      values: {
        ...Object.fromEntries(schedule.fields.map((field, index) => [field.key,
          field.type === "amount" ? `${index + 1}.25` : field.type === "date" ? "2026-01-01" : `TEST ${index}`,
        ])),
        tin: "987654321", branch_code: "0000", registered_name: `TEST ${schedule.id}`,
        last_name: "SAMPLE", first_name: "ANA", atc_code: "WI010",
      },
    })),
    recipients: [],
  };
}

test("SAWT shows complete ATC descriptions in sentence case", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspaceFor("SAWT"));
  await page.goto("/alphalist/filings/filing/records/new");
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  await editor.getByRole("combobox", { name: "ATC", exact: true }).click();
  const atcSearch = page.getByPlaceholder("Search code or income");
  await atcSearch.fill("WC680");
  await expect(page.getByRole("option", { name: /WC680/ })).toContainText(
    "Income payments made by political parties and candidates of local and national elections on all their purchases of goods and services related to campaign expenditures, and income payments made by individuals or juridical persons for their purchases of goods and services intended to be given as campaign contributions to political parties and candidates",
  );
  await atcSearch.fill("WC690");
  await expect(page.getByRole("option", { name: /WC690/ })).toContainText(
    "Income payments received by Real Estate Investment Trust (REIT)",
  );
});

test("SAWT fills ATC details and saves automatically calculated withholding", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("SAWT");
  workspace.recipients = [{ id: "library-agent", values: {
    tin: "987654321", branch_code: "0004", registered_name: "PROFESSIONAL SERVICES",
  } }];
  workspace.entries = [];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
    }
  }, workspace);
  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/new");
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  const atc = editor.getByRole("combobox", { name: "ATC", exact: true });
  await atc.click({ timeout: 7_500 });
  const atcSearch = page.getByPlaceholder("Search code or income");
  await expect(atcSearch).toBeFocused();
  await atcSearch.fill("Lawyers");
  await page.getByRole("option", { name: /WI010/ }).click();
  await expect(atc).toContainText("WI010");
  const credits = editor.getByRole("region", { name: "Income & tax credits" });
  const nature = credits.getByLabel("Nature of income payment", { exact: true });
  const professionalServices = "Professionals (lawyers CPAs engineers etc.)";
  await expect(nature).toHaveValue(professionalServices);
  await expect(atc).not.toHaveAttribute("aria-describedby");
  await expect(credits.getByText(/did not exceed P3M/i)).toHaveCount(0);
  const income = credits.getByLabel("Income payment", { exact: true });
  const rate = credits.getByLabel("Tax rate (%)", { exact: true });
  const withheld = credits.getByLabel("Actual tax withheld", { exact: true });
  await expect(rate).toHaveValue("5.00");
  await expect(withheld).toHaveValue("");
  await expect(credits.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);

  const agent = editor.getByRole("region", { name: "Withholding agent details" });
  const searchAgent = agent.getByRole("button", { name: "Search withholding agents" });
  await searchAgent.click();
  const library = page.getByRole("dialog", { name: "Search withholding agents" });
  await library.getByText("PROFESSIONAL SERVICES", { exact: true }).click();
  await expect(library).toBeHidden();
  await expect(searchAgent).toBeFocused();
  const tin = agent.getByRole("textbox", { name: "TIN / branch" });
  await expect(tin).toHaveValue("987-654-321-0004");
  await tin.press("ControlOrMeta+a");
  await tin.press("Backspace");
  await tin.pressSequentially("0012345670005");
  await tin.press("Tab");
  await expect(tin).toHaveValue("001-234-567-0005");

  await income.fill("10000");
  await expect(withheld).toHaveValue("500.00");
  await rate.fill("2");
  await expect(withheld).toHaveValue("200.00");
  await withheld.fill("195");
  await withheld.press("Tab");
  await expect(withheld).toHaveValue("195.00");
  await income.fill("5000");
  await expect(withheld).toHaveValue("100.00");
  await rate.fill("");
  await expect(withheld).toHaveValue("");
  await rate.fill("4");
  await expect(withheld).toHaveValue("200.00");
  await expect(editor.locator("footer button")).toHaveText(["Add record", "Cancel"]);
  await page.screenshot({ path: info.outputPath("sawt-add-record.png"), animations: "disabled" });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await page.reload();
  const downloadPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const zip = unzipSync(readFileSync(await (await downloadPending).path()));
  const dat = zip["alphalist-output/DAT Files/12345678900001220261701Q.dat"];
  expect(Buffer.from(dat).toString("utf8")).toContain(`"${professionalServices.toUpperCase()}",WI010`);
  await editRecipient(page, "PROFESSIONAL SERVICES");

  const edit = page.getByRole("form", { name: "Edit record", exact: true });
  const savedAtc = edit.getByRole("combobox", { name: "ATC", exact: true });
  const savedNature = edit.getByLabel("Nature of income payment", { exact: true });
  await expect(savedNature).toHaveValue(professionalServices);
  const savedRate = edit.getByLabel("Tax rate (%)", { exact: true });
  const savedWithheld = edit.getByLabel("Actual tax withheld", { exact: true });
  await expect(savedAtc).toContainText("WI010");
  await expect(savedRate).toHaveValue("4");
  await expect(savedWithheld).toHaveValue("200.00");
  await page.setViewportSize({ width: 320, height: 750 });
  await page.emulateMedia({ colorScheme: "dark" });
  await edit.getByLabel("Actual tax withheld", { exact: true }).evaluate((input) => input.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("sawt-edit-record-narrow.png"), animations: "disabled" });
  await savedAtc.scrollIntoViewIfNeeded();
  await savedAtc.press("Enter");
  await atcSearch.fill("WI010");
  await expect(page.getByRole("option", { name: /WI010/ })).toBeVisible();
  await atcSearch.press("Enter");
  await expect(savedRate).toHaveValue("5.00");
  await expect(savedWithheld).toHaveValue("250.00");
  await savedAtc.press("Enter");
  await atcSearch.fill("WI011");
  await expect(page.getByRole("option", { name: /WI011/ })).toBeVisible();
  await atcSearch.press("Enter");
  await expect(savedNature).toHaveValue("Professional (lawyers CPAs engineers etc)");
  await expect(savedRate).toHaveValue("10.00");
  await expect(savedWithheld).toHaveValue("500.00");
  await savedAtc.press("Enter");
  await atcSearch.fill("zz999");
  await page.getByRole("option", { name: 'Use ATC "zz999"', exact: true }).click();
  await expect(savedAtc).toContainText("ZZ999");
  await expect(savedNature).toHaveValue("");
  await savedNature.fill("Other services");
  await expect(savedRate).toHaveValue("");
  await expect(savedWithheld).toHaveValue("");
  await savedRate.fill("3");
  await expect(savedWithheld).toHaveValue("150.00");
  expect(await edit.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await editRecipient(page, "PROFESSIONAL SERVICES");
  await expect(savedAtc).toContainText("ZZ999");
  await expect(savedNature).toHaveValue("Other services");
});

test("1604E uses the SAWT editor pattern for taxable and exempt payees", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("1604E");
  workspace.entries = [];
  workspace.recipients = [{ id: "payee", values: {
    tin: "987654321", branch_code: "0005", registered_name: "TEST PAYEE",
  } }];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
    }
  }, workspace);

  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/new?schedule=D3");
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  const payment = editor.getByRole("region", { name: "Payment & withholding", exact: true });
  const atc = payment.getByRole("combobox", { name: "ATC", exact: true });
  await expect(atc).toBeVisible({ timeout: 15_000 });
  await payment.getByLabel("Income payment", { exact: true }).fill("12500");
  await atc.press("Enter");
  const atcSearch = page.getByPlaceholder("Search code or income");
  await atcSearch.fill("WI010");
  await expect(page.getByRole("option", { name: /WI010/ })).toBeVisible();
  await atcSearch.press("Enter");
  await expect(atc).toContainText("WI010");
  await expect(payment.getByLabel("Tax rate (%)", { exact: true })).toHaveValue("5.00");
  await expect(payment.getByLabel("Actual tax withheld", { exact: true })).toHaveValue("625.00");
  await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
  await expect(editor.getByLabel("Nature of income payment", { exact: true })).toHaveCount(0);

  const search = editor.getByRole("button", { name: "Search payees", exact: true });
  await search.click();
  await page.getByRole("dialog", { name: "Search payees", exact: true }).getByText("TEST PAYEE", { exact: true }).click();
  await expect(search).toBeFocused();
  await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0005");
  await expect(editor.locator("footer button")).toHaveText(["Add record", "Cancel"]);
  await page.screenshot({ path: info.outputPath("1604e-d3-add.png"), animations: "disabled" });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);

  await page.reload();
  await editRecipient(page, "TEST PAYEE");
  const edit = page.getByRole("form", { name: "Edit record", exact: true });
  const schedule = edit.getByRole("combobox", { name: "Schedule", exact: true });
  const withheld = edit.getByLabel("Actual tax withheld", { exact: true });
  await expect(withheld).toHaveValue("625.00");
  await withheld.fill("600");
  await schedule.click();
  await page.getByRole("option", { name: /^D4/ }).click();
  const exempt = edit.getByRole("region", { name: "Exempt income", exact: true });
  await expect(exempt.getByRole("combobox", { name: "ATC", exact: true })).toContainText("WI010");
  await expect(edit.getByLabel("Tax rate (%)", { exact: true })).toHaveCount(0);
  await expect(withheld).toHaveCount(0);
  await schedule.click();
  await page.getByRole("option", { name: /^D3/ }).click();
  await expect(withheld).toHaveValue("600.00");
  await schedule.click();
  await page.getByRole("option", { name: /^D4/ }).click();
  await exempt.getByLabel("Income payment", { exact: true }).fill("15000");
  await schedule.click();
  await page.getByRole("option", { name: /^D3/ }).click();
  await expect(withheld).toHaveValue("750.00");
  await schedule.click();
  await page.getByRole("option", { name: /^D4/ }).click();
  await page.setViewportSize({ width: 320, height: 750 });
  await page.emulateMedia({ colorScheme: "dark" });
  const exemptIncome = exempt.getByLabel("Income payment", { exact: true });
  await expect(exemptIncome).toHaveValue("15,000.00");
  await exemptIncome.evaluate((input) => input.scrollIntoView({ block: "center" }));
  expect(await edit.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1604e-d4-mobile.png"), animations: "disabled" });
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0]);
  expect(saved).toMatchObject({ schedule: "D4", values: { atc_code: "WI010", income_payment: "15000" } });
  expect(saved.values).not.toHaveProperty("tax_rate");
  expect(saved.values).not.toHaveProperty("actual_amt_wthld");

  await editRecipient(page, "TEST PAYEE");
  await exempt.getByRole("combobox", { name: "ATC", exact: true }).press("Enter");
  await page.getByPlaceholder("Search code or income").fill("II110");
  await page.getByRole("option", { name: /II110/ }).click();
  await expect(exempt.getByRole("combobox", { name: "ATC", exact: true })).toContainText("II110");
  await expect(withheld).toHaveCount(0);
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);
});

for (const formId of ["1604F", "1601FQ"]) {
  test(`${formId} uses the SAWT editor for final tax, fringe benefits, and exempt payees`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 1080 });
    const workspace = workspaceFor(formId);
    const [taxable, fringeBenefits, exempt] = forms.find(({ id }) => id === formId)!.schedules;
    const output = formId.toLowerCase();
    workspace.entries = [];
    workspace.recipients = [{ id: "payee", values: {
      tin: "987654321", branch_code: "0005", last_name: "REYES", first_name: "JOSE", middle_name: "CRUZ",
    } }];
    await page.addInitScript((data) => {
      if (!localStorage.getItem("taxmate.alphalist.v1")) {
        localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
      }
    }, workspace);

    const filing = "/alphalist/filings/filing";
    await page.goto(filing + `/records/new?schedule=${taxable.id}`);
    const editor = page.getByRole("form", { name: "Add record", exact: true });
    const schedule = editor.getByRole("combobox", { name: "Schedule", exact: true });
    const atc = editor.getByRole("combobox", { name: "ATC", exact: true });
    const search = page.getByPlaceholder("Search code or income");
    const withheld = editor.getByLabel("Actual tax withheld", { exact: true });
    const income = editor.getByLabel("Income payment", { exact: true });
    const rate = editor.getByLabel("Tax rate (%)", { exact: true });
    const chooseSchedule = async (id: string) => {
      await schedule.click();
      await page.getByRole("option", { name: new RegExp(`^${id} ·`) }).click();
    };
    const chooseAtc = async (code: string) => {
      await atc.scrollIntoViewIfNeeded();
      await atc.press("Enter");
      await expect(search).toBeFocused();
      await search.fill(code);
      await expect(page.getByRole("option", { name: new RegExp(code) })).toBeVisible();
      await search.press("Enter");
      await expect(atc).toContainText(code);
    };
    await expect(atc).toBeVisible({ timeout: 15_000 });
    await chooseAtc("WI202");
    await expect(rate).toHaveValue("10.00");
    await income.fill("10000");
    await expect(withheld).toHaveValue("1,000.00");
    await editor.getByRole("button", { name: "Search payees", exact: true }).click();
    await page.getByRole("dialog", { name: "Search payees", exact: true }).getByText(/REYES JOSE CRUZ/).click();
    await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0005");
    const status = editor.getByRole("combobox", { name: "Residency or nationality", exact: true });
    const selectCitizen = async () => {
      await status.click();
      await page.getByRole("option", { name: "Filipino citizen (A)", exact: true }).click();
    };
    if (formId === "1604F") await selectCitizen();
    else await expect(status).toHaveCount(0);
    await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`${output}-${taxable.id.toLowerCase()}-final-tax.png`), animations: "disabled" });

    await chooseSchedule(fringeBenefits.id);
    await expect(rate).toHaveCount(0);
    await expect(withheld).toHaveValue("");
    await chooseAtc("WF360");
    const fringe = editor.getByLabel("Fringe benefit amount", { exact: true });
    await fringe.fill("6500");
    await fringe.blur();
    await expect(editor.getByLabel("Grossed-up monetary value", { exact: true })).toHaveValue("10,000.00");
    await expect(withheld).toHaveValue("3,500.00");
    await page.screenshot({ path: info.outputPath(`${output}-${fringeBenefits.id.toLowerCase()}-fringe-benefits.png`), animations: "disabled" });

    await chooseSchedule(exempt.id);
    await expect(editor.getByRole("region", { name: "Exempt income" })).toBeVisible();
    await expect(rate).toHaveCount(0);
    await expect(withheld).toHaveCount(0);
    await chooseAtc("II110");
    await selectCitizen();
    await income.fill("1500");
    await income.blur();
    await page.screenshot({ path: info.outputPath(`${output}-${exempt.id.toLowerCase()}-exempt-payees.png`), animations: "disabled" });
    await chooseSchedule(taxable.id);
    await expect(rate).toHaveValue("10.00");
    await expect(withheld).toHaveValue("1,000.00");
    if (formId === "1601FQ") {
      await chooseSchedule(exempt.id);
      await expect(atc).toContainText("II110");
      await expect(income).toHaveValue("1,500.00");
      await expect(status).toContainText("Filipino citizen (A)");
    }
    await chooseSchedule(fringeBenefits.id);
    await expect(withheld).toHaveValue("3,500.00");

    await editor.getByRole("button", { name: "Add record", exact: true }).click();
    await expect(page).toHaveURL(filing);
    await editRecipient(page, "REYES, JOSE, CRUZ");
    const saved = page.getByRole("form", { name: "Edit record", exact: true });
    await expect(saved.getByLabel("Actual tax withheld", { exact: true })).toHaveValue("3,500.00");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0])).toMatchObject({
      schedule: fringeBenefits.id,
      values: { atc_code: "WF360", fringe_benefit: "6500", monetary_value: "10000.00", actual_amt_wthld: "3500.00" },
    });
    if (formId === "1601FQ") {
      const values = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0].values);
      expect(values).not.toHaveProperty("status_code");
      expect(values).not.toHaveProperty("tax_rate");
      expect(values).not.toHaveProperty("income_payment");
    }
    await page.setViewportSize({ width: 320, height: 750 });
    await page.emulateMedia({ colorScheme: "dark" });
    await saved.getByLabel("Actual tax withheld", { exact: true }).evaluate((field) => field.scrollIntoView({ block: "center" }));
    expect(await saved.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${output}-${fringeBenefits.id.toLowerCase()}-mobile.png`), animations: "disabled" });
  });
}

test("1601FQ shows readable payee statuses and exports the selected BIR code", async ({ page }, info) => {
  const workspace = workspaceFor("1601FQ");
  workspace.entries = workspace.entries.filter(({ schedule }) => schedule === "D3");
  workspace.entries[0].values.status_code = "A";
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
    }
  }, workspace);

  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/D3/edit");
  const editor = page.getByRole("form", { name: "Edit record", exact: true });
  const status = editor.getByRole("combobox", { name: "Residency or nationality", exact: true });
  await expect(status).toContainText("Filipino citizen (A)", { timeout: 10_000 });
  await status.click();
  await page.getByRole("option", { name: "Domestic corporation (E)", exact: true }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);

  await page.reload();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const zip = unzipSync(readFileSync(await (await downloaded).path()));
  const dat = zip["alphalist-output/DAT Files/12345678900001220261601FQ.dat"];
  const detail = Buffer.from(dat).toString("utf8").split(/\r?\n/).find((line) => line.startsWith("D3,"));
  expect(detail).toContain(",E,WI010,");

  await editRecipient(page, "TEST D3");
  await expect(status).toContainText("Domestic corporation (E)");
  await status.click();
  await page.getByRole("option", { name: "Not specified", exact: true }).click();
  await expect(status).toContainText("Not specified");
  await page.setViewportSize({ width: 320, height: 750 });
  await page.emulateMedia({ colorScheme: "dark" });
  await status.click();
  const longStatus = "Non-resident alien not engaged in business (D)";
  await page.getByRole("option", { name: longStatus, exact: true }).click();
  await expect(status).toContainText(longStatus);
  await expect(status).toBeInViewport();
  expect(await status.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1601fq-payee-status-narrow.png"), animations: "disabled" });
});

test("1601EQ uses the SAWT editor for taxable and exempt QAP items", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("1601EQ");
  workspace.entries = [];
  workspace.recipients = [{ id: "payee", values: {
    tin: "987654321", branch_code: "0005", registered_name: "TEST CONSULTING",
  } }];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
    }
  }, workspace);

  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/new?schedule=D1");
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  const atc = editor.getByRole("combobox", { name: "ATC", exact: true });
  const rate = editor.getByLabel("Tax rate (%)", { exact: true });
  const withheld = editor.getByLabel("Actual tax withheld", { exact: true });
  const atcSearch = page.getByPlaceholder("Search code or income");
  await expect(atc).toBeVisible({ timeout: 15_000 });
  await atc.press("Enter");
  await expect(atcSearch).toBeFocused();
  await atcSearch.fill("Lawyers");
  await page.getByRole("option", { name: /WI010/ }).click();
  await expect(rate).toHaveValue("5.00");
  await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
  await expect(editor.getByLabel("Nature of income payment", { exact: true })).toHaveCount(0);
  await editor.getByLabel("Income payment", { exact: true }).fill("15000");
  await expect(withheld).toHaveValue("750.00");

  const searchPayee = editor.getByRole("button", { name: "Search payees", exact: true });
  await searchPayee.click();
  await page.getByRole("dialog", { name: "Search payees", exact: true }).getByText("TEST CONSULTING", { exact: true }).click();
  await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0005");
  await expect(searchPayee).toBeFocused();
  await page.screenshot({ path: info.outputPath("1601eq-d1-taxable.png"), animations: "disabled" });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);

  await page.reload();
  await editRecipient(page, "TEST CONSULTING");
  const edit = page.getByRole("form", { name: "Edit record", exact: true });
  const schedule = edit.getByRole("combobox", { name: "Schedule", exact: true });
  const savedWithheld = edit.getByLabel("Actual tax withheld", { exact: true });
  await expect(savedWithheld).toHaveValue("750.00");
  await savedWithheld.fill("725");
  await schedule.click();
  await page.getByRole("option", { name: /^D2 ·/ }).click();
  await expect(edit.getByRole("region", { name: "Exempt income", exact: true })).toBeVisible();
  await expect(edit.getByLabel("Tax rate (%)", { exact: true })).toHaveCount(0);
  await expect(savedWithheld).toHaveCount(0);
  await schedule.click();
  await page.getByRole("option", { name: /^D1 ·/ }).click();
  await expect(savedWithheld).toHaveValue("725.00");
  await schedule.click();
  await page.getByRole("option", { name: /^D2 ·/ }).click();
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);
  const exempt = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0]);
  expect(exempt).toMatchObject({ schedule: "D2", values: { income_payment: "15000" } });
  expect(exempt.values).not.toHaveProperty("tax_rate");
  expect(exempt.values).not.toHaveProperty("actual_amt_wthld");

  await editRecipient(page, "TEST CONSULTING");
  const exemptAtc = edit.getByRole("combobox", { name: "ATC", exact: true });
  await exemptAtc.press("Enter");
  await atcSearch.fill("II110");
  await expect(page.getByRole("option", { name: /II110/ })).toBeVisible();
  await atcSearch.press("Enter");
  await expect(exemptAtc).toContainText("II110");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await page.reload();
  await editRecipient(page, "TEST CONSULTING");
  await expect(exemptAtc).toContainText("II110");
  await page.screenshot({ path: info.outputPath("1601eq-d2-exempt.png"), animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 750 });
  await page.emulateMedia({ colorScheme: "dark" });
  await edit.getByLabel("Income payment", { exact: true }).evaluate((field) => field.scrollIntoView({ block: "center" }));
  expect(await edit.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1601eq-d2-mobile.png"), animations: "disabled" });
});

test("mobile header Back returns to the filtered filing with no inline duplicate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  const filing = "/alphalist/filings/filing";
  await page.goto(filing + "/records/new?group=QAP");
  const header = page.getByRole("banner", { name: "Mobile navigation" });
  const inlineBack = page.getByRole("button", { name: "Back to filing", exact: true });
  await expect(header.getByRole("link", { name: "Filing", exact: true })).toHaveAttribute("href", filing + "?group=QAP");
  await expect(inlineBack).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(inlineBack).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await header.getByRole("link", { name: "Filing", exact: true }).click();
  await expect(page).toHaveURL(filing + "?group=QAP");
  await page.goto("/alphalist/taxpayers/agent/filings");
  await expect(page.getByRole("heading", { name: "Filings", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "Alphalist", exact: true })).toHaveAttribute("href", "/alphalist");
});

for (const exit of ["header Back", "footer Cancel", "browser Back"] as const) {
  test(`dirty Alphalist records ask before leaving through ${exit}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(workspace => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
    const filing = "/alphalist/filings/filing";
    await page.goto(filing + "?group=QAP");
    await editRecipient(page, "TEST D1");
    const editor = page.getByRole("form", { name: "Edit record", exact: true });
    const name = editor.getByLabel("Registered name", { exact: true });
    await name.fill("UNSAVED RECIPIENT");
    const leave = () => {
      if (exit === "browser Back") return page.evaluate(() => history.back());
      if (exit === "footer Cancel") return editor.getByRole("button", { name: "Cancel", exact: true }).click();
      return page.getByRole("banner", { name: "Mobile navigation" }).getByRole("link", { name: "Filing", exact: true }).click();
    };
    await leave();
    const discard = page.getByRole("dialog", { name: "Discard unsaved changes?" });
    await expect(discard).toBeVisible({ timeout: 3_000 });
    await discard.getByRole("button", { name: "Keep editing" }).click();
    await expect(name).toHaveValue("UNSAVED RECIPIENT");
    await leave();
    await discard.getByRole("button", { name: "Discard changes" }).click();
    await expect(page).toHaveURL(filing + "?group=QAP");
    await expect(recipientActions(page, "TEST D1")).toBeFocused();
  });
}

test("mobile Back from a record with a missing filing opens the scoped filings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(workspace => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  const filings = "/alphalist/taxpayers/agent/filings";
  await page.goto(filings + "/missing/records/D1/edit?group=QAP");
  await expect(page.getByRole("heading", { name: "Filing not found", exact: true })).toBeVisible();
  const back = page.getByRole("banner", { name: "Mobile navigation" }).locator("a.parent");
  await expect(back).toHaveAttribute("href", filings + "?group=QAP", { timeout: 3_000 });
  await back.click();
  await expect(page).toHaveURL(filings + "?group=QAP");
  await expect(page.getByRole("heading", { name: "Filings", exact: true })).toBeVisible();
});

test("mobile Back uses the filing after browser Back reopened a deep-linked record", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.addInitScript(workspace => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  const filing = "/alphalist/filings/filing";
  const record = filing + "/records/new";
  await page.goto("/alphalist");
  await page.goto(record);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Filing", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await page.goBack();
  await expect(page).toHaveURL(record);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("banner", { name: "Mobile navigation" }).getByRole("link", { name: "Filing", exact: true }).click();
  await expect(page).toHaveURL(filing, { timeout: 3_000 });
  await page.goBack();
  await expect(page).toHaveURL("/alphalist");
});

test("1601EQ filters recipient schedules from the table toolbar", async ({ page }) => {
  await page.addInitScript((workspace) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace));
    }
  }, workspaceFor("1601EQ"));
  const filing = "/alphalist/filings/filing";
  await page.goto(filing);
  const table = page.getByRole("region", { name: "Recipient records table" });
  const addRecord = page.getByRole("link", { name: "Add record", exact: true });
  const addFilter = page.getByRole("button", { name: "Add filter", exact: true });
  await expect(addFilter).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Filter by schedule" })).toHaveCount(0);
  await addFilter.click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("button", { name: "Schedule", exact: true }).click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: /^D2/ }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(table.getByRole("link", { name: "TEST D1", exact: true })).toHaveCount(0);
  await expect(table.getByRole("link", { name: "TEST D2", exact: true })).toBeVisible();
  await expect(addRecord).toHaveAttribute("href", filing + "/records/new?schedule=D2");

  await addRecord.click();
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  await expect(editor.getByRole("combobox", { name: "Schedule", exact: true })).toContainText("D2 · Payees exempt from withholding");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(table.getByRole("link", { name: "TEST D1", exact: true })).toHaveCount(0);
  await expect(addRecord).toHaveAttribute("href", filing + "/records/new?schedule=D2");
  await page.getByRole("searchbox", { name: "Search recipient records" }).fill("TEST D1");
  await expect(table.getByText("No matching records", { exact: true })).toBeVisible();
  await table.getByRole("button", { name: "Clear search and filters", exact: true }).click();
  await expect(addRecord).toHaveAttribute("href", filing + "/records/new");

  await addFilter.click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("button", { name: "Schedule", exact: true }).click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: /^D1/ }).click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: /^D2/ }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(table.getByRole("link", { name: "TEST D1", exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: "TEST D2", exact: true })).toBeVisible();
  await expect(addRecord).toHaveAttribute("href", filing + "/records/new");
  await page.getByRole("button", { name: "Clear Schedule filter", exact: true }).click();
  await expect(table.getByRole("link", { name: "TEST D1", exact: true })).toBeVisible();
  await expect(addRecord).toHaveAttribute("href", filing + "/records/new");
});

test("1600PT uses the SAWT editor with filing-period rates", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("1600PT");
  workspace.filings[0].month = 7;
  workspace.filings[0].year = 2023;
  workspace.filings.push({ ...workspace.filings[0], id: "june", month: 6 });
  workspace.entries = [];
  workspace.recipients = [{ id: "supplier", values: {
    tin: "987654321", branch_code: "0004", registered_name: "NORTHVIEW SUPPLY",
  } }];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1"))
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
  const atc = editor.getByRole("combobox", { name: "ATC", exact: true });
  const search = page.getByPlaceholder("Search code or income");
  const income = editor.getByLabel("Income payment", { exact: true });
  const rate = editor.getByLabel("Tax rate (%)", { exact: true });
  const withheld = editor.getByLabel("Actual tax withheld", { exact: true });
  const nature = editor.getByLabel("Nature of income payment", { exact: true });

  const filing = "/alphalist/filings/filing";
  for (const [path, expectedRate, expectedTax] of [
    ["/alphalist/filings/june", "1.00", "200.00"],
    [filing, "3.00", "600.00"],
  ]) {
    await page.goto(path);
    await page.getByRole("link", { name: "Add record", exact: true }).click();
    await expect(atc).toBeVisible();
    await expect(atc).not.toHaveAttribute("aria-describedby");
    await expect(editor.getByRole("button", { name: "Calculate withholding" })).toHaveCount(0);
    await expect(editor.getByRole("combobox", { name: "Residency or nationality" })).toHaveCount(0);
    await income.fill("20000");
    await atc.press("Enter");
    await search.fill("WV010");
    await expect(page.getByRole("option", { name: /^WV010/ })).toHaveCount(0);
    await search.fill("WB082");
    await expect(page.getByRole("option", { name: /^WB082/ })).toHaveCount(1);
    await search.press("Enter");
    await expect(nature).toHaveValue(/persons exempt from VAT/i);
    await expect(rate).toHaveValue(expectedRate);
    await expect(withheld).toHaveValue(expectedTax);
  }

  await editor.getByRole("button", { name: "Search payees", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Search payees" });
  await library.getByText("NORTHVIEW SUPPLY", { exact: true }).click();
  await expect(library).toBeHidden();
  await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0004");
  await page.getByRole("heading", { name: "Add record", exact: true }).click();
  await page.screenshot({ path: info.outputPath("1600pt-add-record.png"), animations: "disabled" });

  await withheld.fill("595.50");
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await page.reload();
  const downloadPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const zip = unzipSync(readFileSync(await (await downloadPending).path()));
  const dat = zip["alphalist-output/DAT Files/12345678900000720231600PT.dat"];
  expect(Buffer.from(dat).toString("utf8")).toMatch(/WB082,"PERSONS EXEMPT FROM VAT[^"]*",3\.00,20000\.00,595\.50/);
  await page.reload();
  await editRecipient(page, "NORTHVIEW SUPPLY");
  await expect(atc).toContainText("WB082");
  await expect(withheld).toHaveValue("595.50");
  await page.setViewportSize({ width: 320, height: 1200 });
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1600pt-edit-record-narrow.png"), animations: "disabled" });
});

test("1600VT uses the SAWT editor for monthly VAT withholding", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("1600VT");
  workspace.entries = [];
  workspace.recipients = [{ id: "supplier", values: {
    tin: "987654321", branch_code: "0004", registered_name: "NORTHVIEW SUPPLY",
  } }];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1"))
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  const filing = "/alphalist/filings/filing";
  await page.goto(filing);
  await page.getByRole("link", { name: "Add record", exact: true }).click();

  const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
  const atc = editor.getByRole("combobox", { name: "ATC", exact: true });
  await expect(atc).toBeVisible();
  await expect(atc).not.toHaveAttribute("aria-describedby");
  await expect(editor.getByRole("combobox", { name: "Residency or nationality" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Calculate withholding" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Search payees", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Search payees" });
  await library.getByText("NORTHVIEW SUPPLY", { exact: true }).click();
  await expect(library).toBeHidden();
  await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0004");

  const income = editor.getByLabel("Income payment", { exact: true });
  const rate = editor.getByLabel("Tax rate (%)", { exact: true });
  const withheld = editor.getByLabel("Actual tax withheld", { exact: true });
  const nature = editor.getByLabel("Nature of income payment", { exact: true });
  await income.fill("20000");
  await atc.press("Enter");
  const search = page.getByPlaceholder("Search code or income");
  await search.fill("WI010");
  await expect(page.getByRole("option", { name: /^WI010/ })).toHaveCount(0);
  await search.fill("WV080");
  await expect(page.getByRole("option", { name: /^WV080/ })).toBeVisible();
  await search.press("Enter");
  await expect(nature).toHaveValue(/digital service/i);
  await expect(rate).toHaveValue("12.00");
  await expect(withheld).toHaveValue("2,400.00");

  await atc.press("Enter");
  await search.fill("WV010");
  await expect(page.getByRole("option", { name: /^WV010/ })).toBeVisible();
  await search.press("Enter");
  await expect(nature).toHaveValue(/purchase of goods/i);
  await expect(rate).toHaveValue("5.00");
  await expect(withheld).toHaveValue("1,000.00");
  await page.getByRole("heading", { name: "Add record", exact: true }).click();
  await page.screenshot({ path: info.outputPath("1600vt-add-record.png"), animations: "disabled" });

  await withheld.fill("995.50");
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);
  await page.reload();
  const downloadPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const zip = unzipSync(readFileSync(await (await downloadPending).path()));
  const dat = zip["alphalist-output/DAT Files/12345678900001220261600VT.dat"];
  expect(Buffer.from(dat).toString("utf8")).toContain('WV010,"PURCHASE OF GOODS",5.00,20000.00,995.50');
  await page.reload();
  await editRecipient(page, "NORTHVIEW SUPPLY");
  await expect(atc).toContainText("WV010");
  await expect(withheld).toHaveValue("995.50");
  await page.setViewportSize({ width: 320, height: 1200 });
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1600vt-edit-record-narrow.png"), animations: "disabled" });
});

test("1621 uses the SAWT editor for estate withdrawals", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 940 });
  const workspace = workspaceFor("1621");
  workspace.filings[0].month = 3;
  workspace.entries = [];
  workspace.recipients = [{ id: "estate", values: {
    tin: "987654321", branch_code: "0004", registered_name: "ESTATE OF ALEX SANTOS",
  } }];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1"))
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  const filing = "/alphalist/filings/filing";
  await page.goto(filing);
  await page.getByRole("link", { name: "Add record", exact: true }).click();

  const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
  await expect(editor).toBeVisible();
  const rate = editor.getByLabel("Tax rate (%)", { exact: true });
  const amount = editor.getByLabel("Actual tax withheld", { exact: true });
  await expect(rate).toHaveValue("6.00");
  await expect(editor.getByRole("combobox", { name: "ATC", exact: true })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Search estates", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Search estates" });
  await library.getByText("ESTATE OF ALEX SANTOS", { exact: true }).click();
  await expect(library).toBeHidden();
  await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0004");
  await expect(editor.getByRole("textbox", { name: "Name of estate", exact: true })).toHaveValue("ESTATE OF ALEX SANTOS");

  for (const [label, month, day, year] of [
    ["Date of death", "12", "20", "2025"],
    ["Date withheld", "01", "15", "2026"],
  ]) {
    const date = editor.getByRole("group", { name: label, exact: true });
    await date.getByRole("spinbutton", { name: "Month", exact: true }).fill(month);
    await date.getByRole("spinbutton", { name: "Day", exact: true }).fill(day);
    await date.getByRole("spinbutton", { name: "Year", exact: true }).fill(year);
  }
  await editor.getByLabel("Amount withdrawn", { exact: true }).fill("25000");
  await expect(amount).toHaveValue("1,500.00");
  await page.getByRole("heading", { name: "Add record", exact: true }).click();
  await page.screenshot({ path: info.outputPath("1621-add-record.png"), animations: "disabled" });
  const withheldDate = editor.getByRole("group", { name: "Date withheld", exact: true });
  await withheldDate.getByRole("spinbutton", { name: "Year", exact: true }).fill("2025");
  const addRecord = editor.getByRole("button", { name: "Add record", exact: true });
  await addRecord.click();
  await expect(editor.getByText("Date withheld cannot precede the date of death.")).toBeVisible();
  await withheldDate.getByRole("spinbutton", { name: "Year", exact: true }).fill("2026");
  await amount.fill("1499.50");
  await addRecord.click();
  await expect(page).toHaveURL(filing);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0]);
  expect(saved.values).toMatchObject({
    tin: "987654321", branch_code: "0004", registered_name: "ESTATE OF ALEX SANTOS",
    date_death: "2025-12-20", date_wtheld: "2026-01-15", income_payment: "25000",
    tax_rate: "6.00", actual_amt_wthld: "1499.50",
  });
  await page.reload();
  await editRecipient(page, "ESTATE OF ALEX SANTOS");
  await expect(amount).toHaveValue("1,499.50");
  await page.setViewportSize({ width: 320, height: 940 });
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1621-edit-record-narrow.png"), animations: "disabled" });
});

for (const form of forms) {
  test(`${form.id}: every schedule keeps its fields and values through grouped editing`, async ({ page }, info) => {
    const usesPaymentEditor = ["SAWT", "1601EQ", "1601FQ", "1604E", "1604F", "1621", "1600VT", "1600PT"].includes(form.id);
    const workspace = workspaceFor(form.id);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspace);
    await page.goto("/alphalist/filings/filing");
    const addRecord = page.getByRole("link", { name: "Add record", exact: true });
    await expect(addRecord).toHaveAttribute("data-button-variant", "accent", { timeout: 15_000 });
    await expect(page.getByRole("columnheader", { name: "Recipient", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export DAT", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "More filing actions", exact: true })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Filter by schedule" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add filter", exact: true }).click();
    await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("button", { name: "Schedule", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox")).toHaveText(form.schedules.map(({ id, title }) => `${id} · ${title}`));
    const selectedSchedule = form.schedules.at(-1)!;
    await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: `${selectedSchedule.id} · ${selectedSchedule.title}`, exact: true }).click();
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(addRecord).toHaveAttribute("href", `/alphalist/filings/filing/records/new?schedule=${selectedSchedule.id}`);
    await page.getByRole("button", { name: "Clear Schedule filter", exact: true }).click();
    const editor = page.getByRole("form", { name: /^(Add|Edit) record$/ });
    for (const schedule of form.schedules) {
      const original = workspace.entries.find((entry) => entry.schedule === schedule.id)!;
      await editRecipient(page, `TEST ${schedule.id}`);
      if (usesPaymentEditor) {
        await expect(editor.getByRole("textbox", { name: "TIN / branch" })).toHaveValue("987-654-321-0000");
        if (form.id !== "1621") {
          await expect(editor.getByRole("combobox", { name: "ATC", exact: true })).toContainText(original.values.atc_code);
        }
        if (original.values.status_code) {
          await expect(editor.getByRole("combobox", { name: "Residency or nationality", exact: true }))
            .toContainText(`Unrecognized saved code (${original.values.status_code})`);
        }
      }
      if (form.id !== "1604C") {
        const inputFields = usesPaymentEditor
          ? schedule.fields.filter(({ key, type }) => type !== "date" && !["tin", "branch_code", "atc_code", "status_code"].includes(key))
          : schedule.fields;
        await expect(editor.locator("input[name]")).toHaveCount(inputFields.length + (usesPaymentEditor ? 1 : 0));
        for (const field of inputFields) {
          await expect(editor.locator(`input[name="${field.key}"]`)).toHaveValue(original.values[field.key]);
        }
      }
      // Each named section starts its own grid; identity never shares a row with amounts.
      await expect(editor.locator("section").first().locator('input[name="tin"]')).toHaveCount(1);
      await expect(editor.locator("section").first().locator('input[inputmode="decimal"]')).toHaveCount(0);
      if (form.id === "1604C") {
        await expect(editor.getByRole("combobox", { name: "Employment status", exact: true }))
          .toContainText(`Unrecognized saved code (${original.values.employment_status})`);
        const present = editor.getByRole("region", { name: "Present employer", exact: true });
        const previous = editor.getByRole("group", { name: "Previous employer", exact: true });
        const nonTaxable = present.getByRole("group", { name: "Non-taxable compensation", exact: true });
        const taxableBenefit = present.locator('input[name="pres_taxable_13th_month"]');
        await expect(previous).toHaveJSProperty("open", true);
        await expect(nonTaxable.locator('input[name="pres_nontax_13th_month"]')).toBeVisible();
        await expect(taxableBenefit).toBeVisible();
        await taxableBenefit.fill("12345.67");
        await nonTaxable.locator("summary").press("Enter");
        await expect(nonTaxable.locator('input[name="pres_nontax_13th_month"]')).toBeHidden();
        await expect(taxableBenefit).toHaveValue("12,345.67");
        await taxableBenefit.fill(original.values.pres_taxable_13th_month);
        const review = editor.getByRole("region", { name: "Tax review", exact: true });
        await expect(review.locator('output[data-calculated="tax_due"]')).toBeVisible();
      }
      if (form.id === "1604F" && schedule.id === "D6") {
        await expect(editor.getByRole("button", { name: "Calculate withholding", exact: true })).toHaveCount(0);
        await expect(editor.locator("details input[name=tax_rate]")).toHaveCount(1);
      }
      if (form.id === "1621") {
        for (const field of schedule.fields.filter(({ type }) => type === "date")) {
          const date = editor.getByRole("group", { name: field.label, exact: true });
          const [year, month, day] = original.values[field.key].split("-");
          await expect(date.getByRole("spinbutton", { name: "Month" })).toHaveValue(month);
          await expect(date.getByRole("spinbutton", { name: "Day" })).toHaveValue(day);
          await expect(date.getByRole("spinbutton", { name: "Year" })).toHaveValue(year);
        }
      }
      await page.screenshot({ path: info.outputPath(`entry-layout-${form.id}-${schedule.id}.png`) });
      expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      const calculatedKeys = await editor.locator("output[data-calculated]")
        .evaluateAll((outputs) => outputs.map((output) => output.getAttribute("data-calculated")));
      // Saved values in originally hidden controls remain intact even when collapsed.
      for (const details of (await editor.locator("details[open]").all()).reverse()) await details.locator(":scope > summary").click();
      await editor.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page).toHaveURL("/alphalist/filings/filing");
      await expect(recipientActions(page, `TEST ${schedule.id}`)).toBeFocused();
      await expect(editor).not.toBeVisible();
      const saved = await page.evaluate((id) => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries.find((entry: { id: string }) => entry.id === id), original.id);
      if (form.id === "1604C") {
        expect(saved.values).toMatchObject(Object.fromEntries(Object.entries(original.values)
          .filter(([key]) => !calculatedKeys.includes(key))));
      } else {
        expect(saved.values).toEqual(original.values);
      }
    }
    await page.getByRole("link", { name: "Add record", exact: true }).first().click();
    for (const schedule of form.schedules) {
      const scheduleSelect = editor.getByRole("combobox", { name: "Schedule", exact: true });
      if (form.id === "1604C" || usesPaymentEditor) {
        await scheduleSelect.click();
        await page.getByRole("option", { name: `${schedule.id} · ${schedule.title}`, exact: true }).click();
        await expect(scheduleSelect).toContainText(schedule.title);
        if (form.id === "1604C") {
          await expect(editor.locator('input[name="pres_nontax_basic_smw_day"]')).toHaveCount(schedule.id === "D2" ? 1 : 0);
        }
      } else {
        await scheduleSelect.selectOption(schedule.id);
        await expect(editor.locator("input[name]")).toHaveCount(schedule.fields.length);
      }
    }
    expect(errors).toEqual([]);
  });
}

test("1604C filing totals show amounts and recipient validation runs in the editor", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  workspace.entries = [];
  await page.addInitScript((data) => {
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/alphalist/filings/filing");
  const filingTotals = page.getByRole("complementary", { name: "Filing totals" });
  const recordsPanel = page.getByRole("region", { name: "Recipient records", exact: true });
  const importer = recordsPanel.getByRole("button", { name: "Import", exact: true });
  const generate = recordsPanel.getByRole("button", { name: "Generate", exact: true });
  await expect(filingTotals).toBeVisible({ timeout: 15_000 });
  await expect(importer).toBeVisible();
  await expect(generate).toBeVisible();
  await expect(filingTotals.getByRole("button", { name: /^(Import|Generate)$/ })).toHaveCount(0);
  await expect(filingTotals.getByRole("button", { name: /^(Record checks|\d+ to review)$/ })).toHaveCount(0);
  await expect(filingTotals).toContainText("Recorded income");
  await expect(filingTotals).toContainText("Tax withheld");
  await page.screenshot({ path: info.outputPath("1604c-filing.png") });
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(filingTotals).toBeInViewport();
  await expect(importer).toBeInViewport();
  await expect(generate).toBeInViewport();
  const search = recordsPanel.getByRole("searchbox", { name: "Search recipient records" });
  expect((await search.boundingBox())!.width).toBeGreaterThan(150);
  await page.screenshot({ path: info.outputPath("1604c-filing-mobile.png") });
  await page.getByRole("link", { name: "Add record", exact: true }).click();
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  const tin = editor.getByRole("textbox", { name: "TIN / branch", exact: true });
  await expect(tin).toHaveAttribute("aria-invalid", "true");
  await expect(tin).toBeFocused();
});

test("1604C imports the blank Excel template and generates its DAT and schedule report", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  workspace.entries = [];
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
    }
  }, workspace);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/alphalist/filings/filing");
  const importer = page.getByRole("button", { name: "Import", exact: true });
  const generate = page.getByRole("button", { name: "Generate", exact: true });
  await expect(importer).toBeVisible({ timeout: 15_000 });
  await expect(generate).toBeVisible();
  await generate.click();
  await expect(page.getByRole("alert")).toHaveText("Add at least one recipient record for this reporting period.");
  await expect(generate).toBeFocused();
  await importer.click();
  const dialog = page.getByRole("dialog", { name: "Import records", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^(Import (CSV|DAT|DBF)|Download CSV template)$/ })).toHaveCount(0);
  const template = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download blank template" }).click();
  const workbook = await readWorkbook(readFileSync(await (await template).path()));
  expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(["Instructions", "Alphalist records"]);
  const sheet = workbook.getWorksheet("Alphalist records")!;
  const headings = sheet.getRow(1).values.slice(1).map(String);
  const row: Record<string, string> = {
    Schedule: "D1", TIN: "012345678", "Branch code": "0000",
    "First name": "ANA", "Last name": "RIVERA", "Present employer · Other taxable salaries & compensation": "240000.00",
    "Present employer · Gross compensation income": "240000.00", "Present employer · Total taxable compensation": "240000.00",
    "Combined taxable compensation income": "240000.00", "Net taxable compensation income": "240000.00",
  };
  expect(headings).toEqual(expect.arrayContaining(Object.keys(row)));
  async function chooseWorkbook(tin: string) {
    sheet.getRow(2).values = headings.map(heading => heading === "TIN" ? tin : row[heading] ?? "");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "compensation.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(await writeWorkbook(workbook)),
    });
  }
  await chooseWorkbook("123");
  await expect(dialog.getByText("TIN must contain 9 digits.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Import 0 records" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Pick another" }).click();
  await chooseWorkbook(row.TIN);
  const importOne = dialog.getByRole("button", { name: "Import 1 record", exact: true });
  await expect(importOne).toBeEnabled();
  await page.screenshot({ path: info.outputPath("1604c-excel-import.png") });
  await importOne.click();
  await expect(dialog.getByText("Import complete")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: "RIVERA, ANA", exact: true })).toBeVisible();

  const pendingZip = page.waitForEvent("download");
  await generate.click();
  const zip = await pendingZip;
  expect(zip.suggestedFilename()).toBe("alphalist-1604C-1234567890000-2026.zip");
  const archive = unzipSync(readFileSync(await zip.path()));
  expect(archive["alphalist-output/DAT Files/1234567890000123120261604C.dat"]).toBeTruthy();
  const report = archive["alphalist-output/1604C-2026-schedule-1.xlsx"];
  const reportBook = await readWorkbook(report);
  const reportRows: unknown[][] = [];
  reportBook.worksheets[0].eachRow(row => reportRows.push(row.values));
  expect(reportRows.flat()).toContain("012-345-678-0000");
  await expect(page.getByRole("dialog", { name: "Generate Alphalist files" })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Alphalist ZIP saved" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("1604c-generated-narrow.png") });
});

test("1604C uses shared controls and saves live annualized compensation", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  workspace.entries = [];
  workspace.recipients = [{ id: "employee", values: {
    tin: "987654321", branch_code: "0000", last_name: "SANTOS", first_name: "ANA", middle_name: "REYES",
  } }];
  await page.addInitScript((workspace) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace));
    }
  }, workspace);
  const filing = "/alphalist/filings/filing";
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(filing + "/records/new");
  const editor = page.getByRole("form", { name: "Add record", exact: true });
  const schedule = editor.getByRole("combobox", { name: "Schedule", exact: true });
  const tin = editor.getByRole("textbox", { name: "TIN / branch", exact: true });
  await expect(schedule).toHaveJSProperty("tagName", "BUTTON", { timeout: 15_000 });
  await expect(editor.getByRole("link", { name: "Form 2316 item reference", exact: true })).toHaveCount(0);
  const scheduleWidth = () => schedule.evaluate((trigger) =>
    trigger.getBoundingClientRect().width / trigger.closest(".schedule-row")!.getBoundingClientRect().width);
  expect(await scheduleWidth()).toBeLessThanOrEqual(0.5);
  expect((await tin.locator("..").boundingBox())!.width).toBeCloseTo((await schedule.boundingBox())!.width, 0);
  const present = editor.getByRole("region", { name: "Present employer", exact: true });
  const previous = editor.getByRole("group", { name: "Previous employer", exact: true });
  const review = editor.getByRole("region", { name: "Tax review", exact: true });
  await expect(present.locator('input[name="tax_basic_sal"]')).toBeVisible();
  await expect(previous).toHaveJSProperty("open", false);
  const previousSummary = previous.locator(":scope > summary");
  await expect(previousSummary.locator("[data-disclosure-chevron]")).toBeVisible();
  await expect(previousSummary).toHaveCSS("list-style-type", "none");
  await expect(review.locator('output[data-calculated="tax_due"]')).toHaveText("Awaiting compensation");
  const footer = editor.locator("footer");
  const primaryActionInset = () => footer.evaluate((element) => {
    const primaryAction = element.querySelector('button[type="submit"]')!;
    return primaryAction.getBoundingClientRect().left - element.getBoundingClientRect().left;
  });
  await expect(footer.getByRole("button")).toHaveText(["Add record", "Cancel"]);
  expect(await primaryActionInset()).toBeLessThanOrEqual(20);
  await page.screenshot({ path: info.outputPath("1604c-d1-overview.png") });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(tin).toBeFocused();
  await expect(tin).toHaveAttribute("aria-invalid", "true");
  await tin.fill("987654321");
  await tin.press("Tab");
  await expect(editor.getByRole("textbox", { name: "Last name", exact: true })).toHaveValue("SANTOS");
  await editor.getByRole("textbox", { name: "Last name", exact: true }).fill("");
  await editor.getByRole("button", { name: "Search employees", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Search employees", exact: true });
  await search.fill("987-654");
  await search.press("Enter");
  await expect(editor.getByRole("textbox", { name: "Last name", exact: true })).toHaveValue("SANTOS");
  await expect(editor.getByRole("button", { name: "Search employees", exact: true })).toBeFocused();

  const substitutedFiling = editor.getByRole("combobox", { name: "Substituted filing", exact: true });
  const filingGuidance = "Check single-employer eligibility and verify the withholding before selecting Yes.";
  const filingHelp = editor.getByText(filingGuidance, { exact: true });
  const expectFilingHelpUnderSelect = async () => {
    await expect(substitutedFiling).toHaveAccessibleDescription(filingGuidance);
    const trigger = (await substitutedFiling.boundingBox())!;
    const help = (await filingHelp.boundingBox())!;
    expect(help.x).toBeCloseTo(trigger.x);
    expect(help.y).toBeGreaterThanOrEqual(trigger.y + trigger.height);
    expect(help.width).toBeLessThanOrEqual(trigger.width);
  };
  await expectFilingHelpUnderSelect();

  for (const [label, option] of [["Employment status", "Regular (R)"], ["Substituted filing", "Yes"]]) {
    const select = editor.getByRole("combobox", { name: label, exact: true });
    await select.click();
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(select).toContainText(option);
  }
  const from = editor.getByRole("group", { name: "Employment from", exact: true });
  await from.getByRole("spinbutton", { name: "Year", exact: true }).fill("2026");
  await from.getByRole("spinbutton", { name: "Month", exact: true }).fill("06");
  await from.getByRole("spinbutton", { name: "Day", exact: true }).fill("15");
  await from.getByRole("spinbutton", { name: "Day", exact: true }).press("Tab");
  await expect(from.getByRole("spinbutton", { name: "Year", exact: true })).toHaveValue("2026");
  await page.screenshot({ path: info.outputPath("1604c-d1-employment.png") });
  await previous.locator(":scope > summary").click();
  await expect(previousSummary.locator("[data-disclosure-chevron]")).toHaveCSS("rotate", "90deg");
  const previousSalary = previous.locator('input[name="prev_taxable_basic_salary"]');
  await previousSalary.fill("invalid");
  await expect(previousSalary).not.toHaveAttribute("aria-invalid", "true");
  await expect(review.locator('output[data-calculated="tax_due"]')).toHaveText("—");
  await previous.locator(":scope > summary").click();
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(previous).toHaveJSProperty("open", true);
  await expect(previousSalary).toBeFocused();
  await expect(previousSalary).toHaveAttribute("aria-invalid", "true");
  await previousSalary.fill("");
  await previous.locator(":scope > summary").click();
  await expect(review.locator('output[data-calculated="tax_due"]')).toHaveText("Awaiting compensation");
  await present.getByRole("group", { name: "Non-taxable compensation", exact: true }).locator("summary").click();
  await editor.locator('input[name="pres_nontax_13th_month"]').fill("17400");
  await editor.locator('input[name="pres_nontax_sss_gsis_oth_cont"]').fill("9800");
  const basic = editor.locator('input[name="tax_basic_sal"]');
  await expect(basic.locator('xpath=ancestor::*[@data-slot="currency-input"]')).toHaveCount(1);
  await basic.fill("400000");
  await review.scrollIntoViewIfNeeded();
  await expect(editor.locator('output[data-calculated="tax_due"]')).toHaveText("₱22,500.00");
  await expect(editor.locator('output[data-calculated="pres_total_nontax_comp_income"]')).toHaveText("₱27,200.00");
  await expect(editor.locator('input[name="tax_due"]')).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Calculate compensation totals" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Graduated tax rates", exact: true }).click();
  const reference = page.getByRole("dialog", { name: "Graduated tax rates", exact: true });
  await expect(reference.getByRole("button", { name: "2023 onward", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(reference.getByRole("table")).toHaveCount(1);
  await expect(reference.getByRole("table")).toContainText("₱22,500");
  await reference.getByRole("button", { name: "2018–2022", exact: true }).click();
  await expect(reference.getByRole("table")).toHaveCount(1);
  await expect(reference.getByRole("table")).toContainText("₱30,000");
  await reference.getByRole("button", { name: "2010–2017", exact: true }).click();
  await expect(reference.getByRole("table")).toContainText("₱125,000");
  await page.keyboard.press("Escape");
  await editor.getByRole("button", { name: "Graduated tax rates", exact: true }).click();
  await expect(reference.getByRole("button", { name: "2023 onward", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(reference).toHaveCSS("opacity", "1");
  await page.screenshot({ path: info.outputPath("1604c-graduated-rates.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.screenshot({ path: info.outputPath("1604c-add-record.png") });
  await editor.getByRole("button", { name: "Add record", exact: true }).click();
  await expect(page).toHaveURL(filing);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!).entries[0].values);
  expect(saved).toMatchObject({
    employment_status: "R", subs_filing: "Y", employment_from: "2026-06-15",
    tax_due: "22500.00", pres_total_nontax_comp_income: "27200.00",
    pres_nontax_gross_comp_income: "427200.00",
  });
  await page.reload();
  await page.getByRole("link", { name: /SANTOS, ANA/ }).click();
  const edit = page.getByRole("form", { name: "Edit record", exact: true });
  await expect(edit.locator("footer").getByRole("button")).toHaveText(["Save", "Cancel"]);
  await expect(edit.locator('output[data-calculated="tax_due"]')).toHaveText("₱22,500.00");
  await expect(edit.getByRole("combobox", { name: "Employment status", exact: true })).toContainText("Regular (R)");

  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(filing + "/records/new?schedule=D2");
  await expect(footer.getByRole("button")).toHaveText(["Add record", "Cancel"]);
  expect(await primaryActionInset()).toBeLessThanOrEqual(12);
  await expect(schedule).toContainText("Minimum wage earners");
  expect(await scheduleWidth()).toBeGreaterThan(0.9);
  expect((await tin.locator("..").boundingBox())!.width).toBeCloseTo((await schedule.boundingBox())!.width, 0);
  await expectFilingHelpUnderSelect();
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await editor.locator('input[name="pres_nontax_basic_smw_day"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("1604c-d2-mobile.png") });
  await page.setViewportSize({ width: 320, height: 750 });
  await page.emulateMedia({ colorScheme: "dark" });
  await editor.getByRole("button", { name: "Graduated tax rates", exact: true }).click();
  await expect(reference.getByRole("table")).toBeVisible();
  await expect(reference).toHaveCSS("opacity", "1");
  expect(await reference.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("1604c-graduated-rates-mobile.png"), animations: "disabled" });
});

test("Alphalist filing menu archives, restores and deletes only the selected filing", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  workspace.entries = [{ id: "D1", filingId: "filing", schedule: "D1", values: {
    tin: "987654321", branch_code: "0000", first_name: "ANA", last_name: "SAMPLE",
  } }];
  workspace.filings.push({ ...workspace.filings[0], id: "other-filing", year: 2025 });
  await page.addInitScript(data => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  await page.goto("/alphalist/taxpayers/agent/filings");
  const selected = page.getByRole("button", { name: /^More actions for 1604C.*2026/ });
  const other = page.getByRole("button", { name: /^More actions for 1604C.*2025/ });
  await expect(selected).toBeVisible({ timeout: 15_000 });
  await selected.click();
  await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
  const archive = page.getByRole("dialog", { name: "Archive filing?" });
  await expect(archive).toContainText("1604C · 2026");
  await archive.getByRole("button", { name: "Archive filing", exact: true }).click();
  await expect(selected).toBeFocused();
  await expect(page.getByRole("row").filter({ has: selected })).toContainText("Archived");
  await expect(page.getByRole("row").filter({ has: other })).toContainText("Original");
  await page.reload();
  await selected.click();
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["View", "Restore", "Delete"]);
  await page.screenshot({ path: info.outputPath("alphalist-archived-filing-menu.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: /^1604C.* for 2026 · Archived/ }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await expect(page.getByText("This archived filing is read-only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Import", exact: true })).toHaveCount(0);
  const pendingZip = page.waitForEvent("download");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  expect((await pendingZip).suggestedFilename()).toBe("alphalist-1604C-1234567890000-2026.zip");
  await expect(page.getByRole("link", { name: "Add record", exact: true })).toHaveCount(0);
  await page.goto("/alphalist/taxpayers/agent/filings/filing/records/D1/edit");
  await expect(page.getByRole("heading", { name: "This filing is archived" })).toBeVisible();
  await page.goto("/alphalist/taxpayers/agent/filings");
  await selected.click();
  await page.getByRole("menuitem", { name: "Restore", exact: true }).click();
  await expect(page.getByRole("row").filter({ has: selected })).toContainText("Original");
  await selected.click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const deletion = page.getByRole("dialog", { name: "Delete filing?" });
  await expect(deletion).toContainText("1604C · 2026");
  await deletion.getByRole("button", { name: "Delete permanently", exact: true }).click();
  await expect(selected).toHaveCount(0);
  await expect(other).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("taxmate.alphalist.v1")!));
  expect(saved.filings.map((item: { id: string }) => item.id)).toEqual(["other-filing"]);
  expect(saved.entries).toEqual([]);
});

test("Alphalist record routes survive reload and return to their filing", async ({ page }, info) => {
  const workspace = workspaceFor("1604C");
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1"))
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
  }, workspace);
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: "LAYOUT TEST", exact: true }).click();
  await expect(page).toHaveURL(/\/alphalist\/taxpayers\/agent\/filings$/);
  await expect(page.getByRole("columnheader", { name: "Actions", exact: true })).toHaveText("");
  const filingActions = page.getByRole("button", { name: /^More actions for 1604C/ });
  await expect(filingActions.locator("svg").locator("..")).toHaveCSS("rotate", "90deg");
  await filingActions.press("ArrowDown");
  const openFiling = page.getByRole("menuitem", { name: /^Open 1604C/ });
  await expect(openFiling).toBeFocused();
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Open", "Archive", "Delete"]);
  await page.screenshot({ path: info.outputPath("alphalist-filing-actions.png"), animations: "disabled" });
  await openFiling.click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await editRecipient(page, "TEST D1");
  const editor = page.getByRole("form", { name: "Edit record" });
  await expect(page).toHaveURL(/\/filings\/filing\/records\/D1\/edit$/);
  const recordTitle = page.getByRole("heading", { name: "Edit record", exact: true });
  await expect(recordTitle).toBeVisible();
  await expect(recordTitle).not.toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  const tin = editor.getByRole("textbox", { name: "TIN / branch", exact: true });
  await expect(tin).toHaveValue("987-654-321-0000");
  await tin.fill("999999999");
  const cancel = editor.locator("footer").getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeVisible();
  await expect(cancel.locator("svg")).toHaveCount(0);
  await cancel.click();
  await page.getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await expect(recipientActions(page, "TEST D1")).toBeFocused();
  await editRecipient(page, "TEST D1");
  await expect(tin).toHaveValue("987-654-321-0000");
  await page.goBack();
  await expect(recipientActions(page, "TEST D1")).toBeVisible();
  await page.goForward();
  await expect(tin).toHaveValue("987-654-321-0000");
  await page.getByRole("button", { name: "Back to filing", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/agent/filings/filing");
  await page.goForward();
  await expect(tin).toHaveValue("987-654-321-0000");
  await page.goto("/alphalist/taxpayers/agent/filings/filing/records/missing/edit");
  await expect(page.getByRole("heading", { name: "Record not found" })).toBeVisible();
  await expect(editor).toHaveCount(0);
});

test("a failed Alphalist save keeps the record page and draft available for retry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript((workspace) => {
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace));
    const setItem = Storage.prototype.setItem;
    let rejectNextSave = true;
    Storage.prototype.setItem = function (key, value) {
      if (key === "taxmate.alphalist.v1" && rejectNextSave) {
        rejectNextSave = false;
        throw new Error("Test write rejected");
      }
      setItem.call(this, key, value);
    };
  }, workspaceFor("1601EQ"));
  await page.goto("/alphalist/filings/filing/records/D1/edit");
  const editor = page.getByRole("form", { name: "Edit record" });
  await editor.getByLabel("Registered name", { exact: true }).fill("RETRY SERVICES");
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await save.click();
  const alert = editor.getByRole("alert");
  await expect(alert).toHaveText("Test write rejected");
  const errorState = editor.locator('[data-slot="error-state"]');
  await expect(errorState).toBeFocused();
  await expect(alert).toBeInViewport();
  expect((await alert.boundingBox())!.y + (await alert.boundingBox())!.height)
    .toBeLessThanOrEqual((await editor.locator("footer").boundingBox())!.y);
  await expect(page).toHaveURL(/\/records\/D1\/edit$/);
  await expect(editor.getByLabel("Registered name", { exact: true })).toHaveValue("RETRY SERVICES");
  await save.click();
  await expect(page).toHaveURL(/\/alphalist\/filings\/filing$/);
  await expect(page.getByRole("button", { name: "More actions for RETRY SERVICES", exact: true })).toBeFocused();
});

test("filing navigation and deletion preserve the withholding agent and branch", async ({ page }) => {
  const workspace = workspaceFor("1601EQ");
  workspace.profiles[0].branch = "0004";
  workspace.profiles.push({ ...workspace.profiles[0], id: "other-agent", branch: "0005" });
  workspace.filings.push({ ...workspace.filings[0], id: "other-filing", profileId: "other-agent" });
  await page.addInitScript((data) => {
    if (!localStorage.getItem("taxmate.alphalist.v1")) {
      localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(data));
      localStorage.setItem("taxmate.taxpayer-profiles.v1", JSON.stringify(data.profiles.map(profile => ({
        id: profile.id,
        taxpayerName: profile.name,
        taxpayerClassification: profile.classification,
        tin1: profile.tin.slice(0, 3),
        tin2: profile.tin.slice(3, 6),
        tin3: profile.tin.slice(6),
        branchCode: profile.branch.padStart(5, "0"),
        rdoCode: profile.rdo,
        address: "",
        address2: "",
        zipCode: "",
        contactNumber: "",
        category: "P",
        email: "",
      }))));
    }
  }, workspace);

  const list = "/alphalist/taxpayers/agent/filings";
  const detail = list + "/filing";
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  const taxpayerTin = breadcrumb.getByText("123-456-789-0004", { exact: true });
  const taxpayerLink = breadcrumb.getByRole("link", { name: "123-456-789-0004", exact: true });
  await page.goto(list);
  const openFiling = page.getByRole("link", { name: /^1601EQ.* for Q4 · Dec 2026 · Original$/ });
  await expect(page.getByRole("main").getByText("123-456-789-0004", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(taxpayerLink).toHaveAttribute("href", "/alphalist/taxpayers/agent");
  await openFiling.press("Enter");
  await expect(page).toHaveURL(detail);
  await expect(taxpayerTin).toBeVisible();
  await taxpayerLink.press("Enter");
  await expect(page).toHaveURL("/alphalist/taxpayers/agent");
  await expect(page.getByRole("region", { name: "Registration" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit profile" })).toHaveAttribute("href", "/alphalist/taxpayers/agent/edit");
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Taxpayer details");
  await expect(taxpayerLink).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("main").getByText("123-456-789-0004", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to filings" })).toHaveAttribute("href", list);
  await expect(breadcrumb.getByRole("link", { name: "Filings", exact: true })).toHaveAttribute("href", list);
  await page.reload();
  await breadcrumb.getByRole("link", { name: "Filings", exact: true }).click();
  await expect(page).toHaveURL(list);
  await openFiling.click();

  await editRecipient(page, "TEST D1");
  await expect(taxpayerTin).toBeVisible();
  await expect(breadcrumb.getByRole("link", { name: "Filing", exact: true })).toHaveAttribute("href", detail);
  await breadcrumb.getByRole("link", { name: "Filing", exact: true }).click();
  await expect(recipientActions(page, "TEST D1")).toBeFocused();

  await page.goto(list + "/other-filing");
  await expect(page.getByRole("heading", { name: "Filing not found" })).toBeVisible();
  await expect(taxpayerTin).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Add record" })).toHaveCount(0);
  await page.goto("/alphalist/taxpayers/other-agent/filings/other-filing/records/D1/edit");
  await expect(page.getByRole("heading", { name: "Record not found" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Edit record" })).toHaveCount(0);

  await page.goto(list);
  await page.getByRole("button", { name: /^More actions for 1601EQ/ }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete filing?" });
  await expect(dialog.getByText(/deletes every record in this filing/)).toBeVisible();
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(list);
  await expect(page.getByText("No saved filings")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No saved filings")).toBeVisible();
  await page.goto("/alphalist/taxpayers/other-agent/filings/other-filing");
  await expect(page.getByRole("link", { name: "Add record" })).toBeVisible();
  await expect(breadcrumb.getByText("123-456-789-0005", { exact: true })).toBeVisible();
  await page.goto("/alphalist/filings/other-filing");
  await breadcrumb.getByRole("link", { name: "123-456-789-0005", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/other-agent");
  await expect(page.getByRole("main").getByRole("definition").filter({ hasText: /^00005$/ })).toBeVisible();
});

test("deleting the last filing for an unlinked withholding agent returns to the directory", async ({ page }) => {
  await page.addInitScript((workspace) => localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(workspace)), workspaceFor("1601EQ"));
  await page.goto("/alphalist/taxpayers/agent/filings");
  await page.getByRole("button", { name: /^More actions for 1601EQ/ }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
});

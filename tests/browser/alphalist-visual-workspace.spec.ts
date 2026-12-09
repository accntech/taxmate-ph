import { expect, test } from "@playwright/test";
import type { Workspace } from "../../src/lib/alphalist/lib/domain";

const profiles = ["0000", "0012"].map((branch, index) => ({
  id: `p${index + 1}`, name: "CEDAR GROVE TRADING CORPORATION",
  tin: "999001111", branch, rdo: "039", classification: "N" as const,
  address: "", signatory: "", phone: "", firstName: "", lastName: "", middleName: "",
}));
const workspace: Workspace = {
  version: 1,
  profiles,
  filings: profiles.map((profile, index) => ({
    id: `f${index + 1}`, profileId: profile.id, form: "1601EQ", year: 2026, month: 3, amended: false,
  })),
  entries: [{
    id: "r1", filingId: "f1", schedule: "D1", values: {
      registered_name: "MESA LOGISTICS AND DISTRIBUTION CORPORATION",
      tin: "999002222", branch_code: "0000", atc_code: "WI010", income_payment: "10000",
      tax_rate: "2.00", actual_amt_wthld: "200.00",
    },
  }],
  recipients: [],
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(value => {
    const key = "taxmate.alphalist.v1";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }, workspace);
});

test("global and scoped filing creation distinguish same-name branches", async ({ page }) => {
  await page.goto("/alphalist/filings/new");
  const editor = page.getByRole("form", { name: "Create a filing" });
  const picker = editor.getByRole("group", { name: "Filing details" }).getByRole("combobox", { name: "Withholding agent" });
  await expect(picker).toBeVisible({ timeout: 15000 });
  await picker.press("ArrowDown");
  await expect(page.getByRole("option").first()).toHaveText(/999[-–]001[-–]111[-–]0000/);
  await expect(page.getByRole("option").last()).toHaveText(/999[-–]001[-–]111[-–]0012/);
  await page.goto("/alphalist/taxpayers/p2/filings/new");
  await expect(page.getByRole("combobox", { name: "Withholding agent" })).toHaveCount(0);
  await expect(page.getByRole("form")).toContainText(/999[-–]001[-–]111[-–]0012/);
  await page.goto("/alphalist/taxpayers/p2/filings");
  await expect(page.getByRole("columnheader", { name: "Withholding agent" })).toHaveCount(0);
});

test("the form chooser groups filing forms and supports keyboard selection across groups", async ({ page }) => {
  await page.goto("/alphalist/taxpayers/p2/filings/new");
  const editor = page.getByRole("form", { name: "Create a filing" });
  const form = editor.getByRole("combobox", { name: "Form", exact: true });
  await expect(form).toContainText("1601EQ", { timeout: 15000 });
  await form.press("Enter");
  const groups = page.getByRole("listbox").getByRole("group");
  const expected = [
    { label: "QAP", codes: ["1601EQ", "1601FQ", "1621"] },
    { label: "MAP", codes: ["1600VT", "1600PT"] },
    { label: "SAWT", codes: ["SAWT"] },
    { label: "Annual", codes: ["1604C", "1604E", "1604F"] },
  ];
  await expect(groups).toHaveCount(expected.length);
  for (const [index, { label, codes }] of expected.entries()) {
    const group = groups.nth(index);
    await expect(group).toHaveAccessibleName(label);
    await expect(group.getByRole("option")).toHaveText(codes.map(code => new RegExp(`^\\s*${code} ·`)));
  }
  await form.press("Home");
  await form.press("ArrowDown");
  await form.press("ArrowDown");
  await form.press("ArrowDown");
  await form.press("Enter");
  await expect(form).toContainText("1600VT");
  await expect(editor.getByRole("combobox", { name: "Month", exact: true })).toBeVisible();
  await expect(form).toBeFocused();
});

test("filing lists show all categories without category tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript(value => {
    const key = "taxmate.alphalist.v1";
    const saved = JSON.parse(localStorage.getItem(key) || JSON.stringify(value));
    localStorage.setItem("taxmate.taxpayer-profiles.v1", JSON.stringify([{
      id: "p3", taxpayerName: "UNFILED COMPANY", tin1: "999", tin2: "001", tin3: "112",
      branchCode: "00000", rdoCode: "039", taxpayerClassification: "N", address: "",
      address2: "", zipCode: "", contactNumber: "", category: "P", email: "",
    }]));
    localStorage.setItem(key, JSON.stringify({
      ...saved,
      filings: [
        ...value.filings,
        { id: "map1", profileId: "p1", form: "1600VT", year: 2026, month: 3, amended: true },
        { id: "sawt1", profileId: "p1", form: "SAWT", year: 2026, month: 3, amended: false },
        { id: "annual2", profileId: "p2", form: "1604C", year: 2026, month: 12, amended: true },
      ],
    }));
  }, workspace);
  await page.goto("/alphalist/taxpayers/p1/filings?group=MAP");
  const groups = page.getByRole("navigation", { name: "Filing groups" });
  const table = page.getByRole("region", { name: "Filings table" });
  await expect(table).toBeVisible({ timeout: 15000 });
  await expect(groups).toHaveCount(0);
  await page.getByRole("button", { name: "Show table view", exact: true }).click();
  const groupHeading = table.getByRole("columnheader", { name: "Group", exact: true });
  await expect(groupHeading).toBeVisible();
  const mapFiling = page.getByRole("link", { name: /^1600VT/ });
  const mapRow = table.getByRole("row").filter({ has: mapFiling });
  await expect(mapRow.getByRole("cell", { name: "MAP", exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^SAWT/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1604C/ })).toHaveCount(0);

  const search = page.getByRole("searchbox", { name: "Search filings" });
  const addFilter = page.getByRole("button", { name: "Add filter", exact: true });
  const groupFilter = page.getByRole("menuitem", { name: "Group", exact: true });
  const clearGroup = page.getByRole("button", { name: "Clear Group filter", exact: true });
  const filterOptions = page.getByRole("menuitemcheckbox");
  const applyFilter = page.getByRole("button", { name: "Apply", exact: true });
  await expect(addFilter).toBeVisible();
  await addFilter.click();
  await groupFilter.click();
  await expect(filterOptions).toHaveText(["MAP", "QAP", "SAWT", "Annual"]);
  await page.getByRole("menuitemcheckbox", { name: "MAP", exact: true }).click();
  await applyFilter.click();
  await expect(mapFiling).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ/ })).toHaveCount(0);
  await search.fill("QAP");
  await expect(table.getByText("No matching records")).toBeVisible();
  await clearGroup.click();
  await expect(table.getByRole("link", { name: /^1601EQ/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1600VT/ })).toHaveCount(0);
  await search.clear();
  await mapFiling.click();
  await expect(page).toHaveURL("/alphalist/taxpayers/p1/filings/map1");
  await page.getByRole("banner", { name: "Mobile navigation" }).getByRole("link", { name: "Filings", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/p1/filings");
  const newFiling = page.getByRole("link", { name: "New filing", exact: true });
  await newFiling.click();
  await expect(page.getByRole("heading", { name: "Create a filing" })).toBeFocused();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(newFiling).toBeFocused();

  await page.goto("/alphalist/taxpayers/p3/filings?group=QAP");
  await expect(page.getByRole("heading", { name: "No saved filings", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/alphalist/filings?group=SAWT");
  await expect(table).toBeVisible({ timeout: 15000 });
  await expect(groupHeading).toBeVisible();
  for (const [form, group] of [["1600VT", "MAP"], ["1601EQ", "QAP"], ["SAWT", "SAWT"], ["1604C", "Annual"]]) {
    const rows = table.getByRole("row").filter({ has: page.getByRole("link", { name: new RegExp(`^${form} ·`) }) });
    await expect(rows.getByRole("cell", { name: group, exact: true })).toHaveCount(form === "1601EQ" ? 2 : 1);
  }
  await groupHeading.getByRole("button").click();
  await expect(groupHeading).toHaveAttribute("aria-sort", "ascending");
  await expect(table.getByRole("row").nth(1).getByRole("cell", { name: "Annual", exact: true })).toBeVisible();
  await addFilter.click();
  await groupFilter.click();
  await page.getByRole("menuitemcheckbox", { name: "SAWT", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Annual", exact: true }).click();
  await applyFilter.click();
  await expect(table.getByRole("link", { name: /^SAWT ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1604C ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(0);

  await addFilter.click();
  const statusFilter = page.getByRole("menuitem", { name: "Status", exact: true });
  await expect(statusFilter).toBeVisible();
  await statusFilter.click();
  await expect(filterOptions).toHaveText(["Original", "Amended", "Archived"]);
  await page.getByRole("menuitemcheckbox", { name: "Amended", exact: true }).click();
  await applyFilter.click();
  await expect(table.getByRole("link", { name: /^1604C ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^SAWT ·/ })).toHaveCount(0);
  await expect(mapFiling).toHaveCount(0);
  await clearGroup.click();
  await expect(mapFiling).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Status filter", exact: true }).click();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(2);
  await expect(groups).toHaveCount(0);
});

test("SAWT creation stays on its page and requires a return form", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/alphalist/taxpayers/p2/filings/new?group=SAWT");
  const editor = page.getByRole("form", { name: "Create a filing" });
  const details = editor.getByRole("group", { name: "Filing details" });
  const period = editor.getByRole("group", { name: "Reporting period" });
  const returnForm = details.getByRole("combobox", { name: "Return form" });
  await expect(details.getByRole("combobox", { name: "Form", exact: true })).toContainText("SAWT", { timeout: 15000 });
  await expect(returnForm).toHaveAttribute("aria-required", "true");
  await expect(period.getByRole("spinbutton", { name: "Year" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath("alphalist-create-filing-mobile.png"), fullPage: true });
  await editor.getByRole("button", { name: "Create filing" }).click();
  const error = editor.getByRole("alert");
  await expect(error).toHaveText("Select the return this SAWT is attached to.");
  await expect(error).toBeFocused();
  await returnForm.click();
  await page.getByRole("option", { name: "2550Q", exact: true }).click();
  await period.getByRole("checkbox", { name: "Amended return" }).check();
  await editor.getByRole("button", { name: "Create filing" }).click();
  await expect(page).toHaveURL(/\/alphalist\/taxpayers\/p2\/filings\/[^/]+\?group=SAWT$/);
  await expect(page.getByRole("heading", { name: /SAWT/ })).toBeVisible();
});

test("saving a historical taxpayer returns to the taxpayer list and preserves its filing", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript((fixture) => {
    const key = "taxmate.alphalist.v1";
    if (localStorage.getItem("taxmate.taxpayer-profiles.v1")) return;
    fixture.profiles[0].tin = "999001112";
    fixture.profiles[0].signatory = "PREVIOUS SIGNATORY";
    localStorage.setItem(key, JSON.stringify(fixture));
  }, workspace);
  await page.goto("/alphalist/taxpayers/p1/edit");
  const form = page.getByRole("form", { name: "Taxpayer profile" });
  await expect(form.getByRole("heading", { name: "Edit taxpayer", exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveTitle("Edit taxpayer | Alphalist");
  await expect(form.getByRole("status")).toHaveText("Taxpayer profile loaded.");
  const tin = form.getByRole("textbox", { name: "TIN and branch code", exact: true });
  await expect(tin).toHaveAttribute("readonly", "");
  await expect(tin).toHaveValue("999-001-112-00000");
  const signatory = form.getByLabel("Authorized representative / signatory", { exact: true });
  await expect(signatory).toHaveValue("PREVIOUS SIGNATORY");
  await page.screenshot({ path: info.outputPath("alphalist-edit-taxpayer.png"), fullPage: true });
  await signatory.fill("UPDATED SIGNATORY");
  await form.getByLabel("Address line 2", { exact: true }).fill("SUITE 2");
  await form.getByLabel("Email", { exact: true }).fill("historical@example.test");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await form.getByRole("button", { name: "Save profile", exact: true }).click();
  const id = "99900111200000";
  await expect(page).toHaveURL("/alphalist");
  const row = page.getByRole("row").filter({ hasText: "historical@example.test" });
  await expect(row).toBeVisible();
  await page.reload();
  await row.getByRole("link", { name: "CEDAR GROVE TRADING CORPORATION", exact: true }).click();
  await expect(page.getByRole("link", { name: /^1601EQ/ })).toHaveAttribute("href", `/alphalist/taxpayers/${id}/filings/f1`);
  await page.goto(`/alphalist/taxpayers/${id}/edit`);
  await expect(signatory).toHaveValue("UPDATED SIGNATORY");
  await expect(form.getByLabel("Address line 2", { exact: true })).toHaveValue("SUITE 2");
  await expect(form.getByLabel("Email", { exact: true })).toHaveValue("historical@example.test");
});

test("narrow agent list fits the registration identity and a horizontal pager", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/alphalist");
  const table = page.getByRole("region", { name: "Taxpayers table" });
  const toggleTable = page.getByRole("button", { name: "Show table view", exact: true });
  await toggleTable.click();
  for (const name of ["Taxpayer", "TIN / branch", "RDO", "Category", "Email", "Status"]) {
    await expect(table.getByRole("columnheader", { name, exact: true })).toBeAttached();
  }
  await page.getByRole("button", { name: "Show list view", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add filter" })).toBeVisible();
  const identifier = table.getByText(/999[-–]001[-–]111[-–]0012/);
  await expect(identifier).toBeVisible();
  expect((await identifier.boundingBox())!.x + (await identifier.boundingBox())!.width)
    .toBeLessThanOrEqual((await table.boundingBox())!.x + (await table.boundingBox())!.width + 1);
  const controls = page.getByRole("navigation", { name: "Taxpayers pagination" });
  const prev = controls.locator(".disabled-step").first();
  const next = controls.locator(".disabled-step").last();
  await expect(prev).toBeVisible();
  await expect(next).toBeVisible();
  expect(Math.abs((await prev.boundingBox())!.y - (await next.boundingBox())!.y)).toBeLessThan(3);
});

test("long ledger names leave row actions visible at desktop size", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/alphalist/filings/f1");
  const table = page.getByRole("region", { name: "Recipient records table" });
  await table.getByRole("button", { name: "More actions for MESA LOGISTICS AND DISTRIBUTION CORPORATION", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Edit MESA LOGISTICS AND DISTRIBUTION CORPORATION", exact: true })).toBeInViewport();
  expect(await table.evaluate(region => region.scrollWidth - region.clientWidth)).toBeLessThanOrEqual(1);
});

test("filing actions open by keyboard and deletion identifies the affected filing", async ({ page }) => {
  await page.goto("/alphalist/filings/f1");
  const actions = page.getByRole("button", { name: "More filing actions" });
  await actions.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Import DAT" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Delete filing" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete filing?" });
  await expect(dialog).toContainText("1601EQ");
  await expect(dialog).toContainText("This also deletes every record in this filing.");
  await expect(dialog.getByRole("button", { name: "Delete permanently" })).toHaveAttribute("data-button-variant", "destructive");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
});

test("narrow empty ledger recovery fits the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/alphalist/filings/f2");
  const message = page.getByText("Add a recipient record or import records from the Record files menu.");
  await expect(message).toBeVisible();
  expect((await message.boundingBox())!.x + (await message.boundingBox())!.width).toBeLessThanOrEqual(390);
});

test("phones can switch between withholding agents and all filings", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible({ timeout: 15_000 });
  const navigation = page.getByRole("navigation", { name: "Alphalist views" });
  await expect(navigation.getByRole("link", { name: "Taxpayers", exact: true })).toHaveAttribute("aria-current", "page", { timeout: 3000 });
  await navigation.getByRole("link", { name: "All filings", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/filings");
  await expect(navigation.getByRole("link", { name: "All filings", exact: true })).toHaveAttribute("aria-current", "page");
  const filingList = page.getByRole("region", { name: "Filings table" });
  await expect(filingList.getByText("Q1 · Mar 2026", { exact: true }).filter({ visible: true })).toHaveCount(2, { timeout: 3000 });
  const newFiling = page.getByRole("link", { name: "New filing", exact: true });
  await page.screenshot({ path: info.outputPath("alphalist-mobile-filings.png"), animations: "disabled" });
  await newFiling.click();
  const editor = page.getByRole("form", { name: "Create a filing" });
  const create = editor.getByRole("button", { name: "Create filing", exact: true });
  await expect(create).toBeInViewport();
  await page.screenshot({ path: info.outputPath("alphalist-mobile-editor.png"), animations: "disabled" });
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(newFiling).toBeFocused();
  const branchFiling = filingList.getByRole("link", { name: /^1601EQ.* for Q1 · Mar 2026.*999[-–]001[-–]111[-–]0012$/ });
  await expect(branchFiling).toHaveAttribute("href", "/alphalist/filings/f2");
  await branchFiling.click();
  await expect(page).toHaveURL("/alphalist/filings/f2");
});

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

test("old filing URLs open the directory or the selected taxpayer’s filings", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.emulateMedia({ colorScheme: "dark" });
  for (const url of ["/alphalist/filings", "/alphalist/filings/new"]) {
    await page.goto(url);
    await expect(page).toHaveURL("/alphalist");
    await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
    await expect(page.getByText("All filings", { exact: true })).toHaveCount(0);
  }
  await page.screenshot({ path: info.outputPath("alphalist-desktop-directory.png"), animations: "disabled" });
  await page.locator('a[href="/alphalist/taxpayers/p1/filings"]').first().press("Enter");
  await expect(page.getByRole("link", { name: /^1601EQ/ }).first()).toHaveCSS("font-family", /monospace/);
  await page.screenshot({ path: info.outputPath("alphalist-desktop-mono.png"), animations: "disabled" });
  await expect(page.getByRole("link", { name: "New filing", exact: true })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/alphalist/taxpayers/p2/filings/new");
  await expect(page).toHaveURL("/alphalist/taxpayers/p2/filings");
  const filing = page.getByRole("link", { name: /^1601EQ/ });
  await expect(filing).toHaveAttribute("href", "/alphalist/taxpayers/p2/filings/f2");
  await expect(filing).toHaveCSS("font-family", /monospace/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole("link", { name: "New filing", exact: true })).toHaveCount(0);
});

test("filing filter searches codes and titles and keeps selections across searches", async ({ page }) => {
  await page.addInitScript(value => {
    const filing = value.filings[0];
    value.filings.push(
      { ...filing, id: "q2", month: 6 },
      { ...filing, id: "annual", form: "1604C", month: 12 },
      { ...filing, id: "map", form: "1600VT" },
    );
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify(value));
  }, workspace);
  await page.goto("/alphalist/taxpayers/p1/filings");
  const table = page.getByRole("region", { name: "Filings table" });
  const trigger = page.getByRole("button", { name: "Add filter", exact: true });
  const menu = page.getByRole("dialog", { name: "Add filter" });
  await trigger.press("Enter");
  const rootSearch = menu.getByRole("searchbox", { name: "Search filters" });
  const frame = menu.locator(".search-box-input");
  await expect(frame.locator("[data-icon] svg")).toBeVisible();
  const height = await frame.evaluate(element => getComputedStyle(element).height);
  expect(parseFloat(height)).toBeLessThan(30);
  await rootSearch.fill("fil");
  await expect(menu.getByRole("button", { name: /^(Filing|Group|Status)$/ })).toHaveText(["Filing"]);
  await menu.getByRole("button", { name: "Filing" }).press("Enter");
  const search = menu.getByRole("searchbox", { name: "Search Filing", exact: true });
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(frame.locator("[data-icon] svg")).toBeVisible();
  await expect(frame).toHaveCSS("height", height);
  await search.fill("1601eq");
  const choice = menu.getByRole("checkbox");
  await expect(choice).toHaveCount(1);
  await choice.click();
  await search.fill("no such filing");
  await expect(menu.getByText("No matches")).toBeVisible();
  await menu.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(menu.getByRole("checkbox", { name: /^1601EQ/ })).toBeChecked();
  await search.fill("compensation");
  await expect(choice).toHaveCount(1);
  await expect(choice).toContainText("1604C");
  await choice.click();
  await menu.getByRole("button", { name: "Apply" }).click();
  await expect(table.getByRole("link", { name: /^1601EQ/ })).toHaveCount(2);
  await expect(table.getByRole("link", { name: /^1604C/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1600VT/ })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search filings" }).fill("MAP");
  await expect(table.getByText("No matching records")).toBeVisible();
  await page.getByRole("button", { name: "Clear Filing filter" }).click();
  await expect(table.getByRole("link", { name: /^1600VT/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ/ })).toHaveCount(0);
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
        { id: "annual1", profileId: "p1", form: "1604C", year: 2026, month: 12, amended: true },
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
  await expect(table.getByRole("link", { name: /^1604C/ })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search filings" });
  const addFilter = page.getByRole("button", { name: "Add filter", exact: true });
  const groupFilter = page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("button", { name: "Group", exact: true });
  const clearGroup = page.getByRole("button", { name: "Clear Group filter", exact: true });
  const filterOptions = page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox");
  const applyFilter = page.getByRole("button", { name: "Apply", exact: true });
  await expect(addFilter).toBeVisible();
  await addFilter.click();
  await groupFilter.click();
  await expect(filterOptions).toHaveText(["MAP", "QAP", "SAWT", "Annual"]);
  await page.getByRole("searchbox", { name: "Search Group" }).fill("ma");
  await expect(filterOptions).toHaveText(["MAP"]);
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: "MAP", exact: true }).click();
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
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const importDialog = page.getByRole("dialog", { name: "Import records" });
  const dropzone = importDialog.getByRole("button", { name: "Choose .xlsx or .xls file" });
  await expect(dropzone).toBeVisible();
  await expect(importDialog.getByRole("button", { name: /^(Import (CSV|DAT|DBF)|Download CSV template)$/ })).toHaveCount(0);
  await dropzone.evaluate(element => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["sample"], "records.csv", { type: "text/csv" }));
    element.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(page.getByText("Pick an .xlsx or .xls file.", { exact: true })).toBeVisible();
  await expect(dropzone).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("banner", { name: "Mobile navigation" }).getByRole("link", { name: "Filings", exact: true }).click();
  await expect(page).toHaveURL("/alphalist/taxpayers/p1/filings");
  await expect(page.getByRole("link", { name: "New filing", exact: true })).toHaveCount(0);

  await page.goto("/alphalist/taxpayers/p3/filings?group=QAP");
  await expect(page.getByRole("heading", { name: "No saved filings", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/alphalist/taxpayers/p1/filings?group=SAWT");
  await expect(table).toBeVisible({ timeout: 15000 });
  await expect(groupHeading).toBeVisible();
  for (const [form, group] of [["1600VT", "MAP"], ["1601EQ", "QAP"], ["SAWT", "SAWT"], ["1604C", "Annual"]]) {
    const rows = table.getByRole("row").filter({ has: page.getByRole("link", { name: new RegExp(`^${form} ·`) }) });
    await expect(rows.getByRole("cell", { name: group, exact: true })).toHaveCount(1);
  }
  await groupHeading.getByRole("button").click();
  await expect(groupHeading).toHaveAttribute("aria-sort", "ascending");
  await expect(table.getByRole("row").nth(1).getByRole("cell", { name: "Annual", exact: true })).toBeVisible();
  await addFilter.click();
  await groupFilter.click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: "SAWT", exact: true }).click();
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: "Annual", exact: true }).click();
  await applyFilter.click();
  await expect(table.getByRole("link", { name: /^SAWT ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1604C ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(0);

  await addFilter.click();
  const statusFilter = page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("button", { name: "Status", exact: true });
  await expect(statusFilter).toBeVisible();
  await statusFilter.click();
  await expect(filterOptions).toHaveText(["Original", "Amended", "Archived"]);
  await page.getByRole("searchbox", { name: "Search Status" }).fill("amend");
  await expect(filterOptions).toHaveText(["Amended"]);
  await page.getByRole("dialog", { name: "Add filter", exact: true }).getByRole("checkbox", { name: "Amended", exact: true }).click();
  await applyFilter.click();
  await expect(table.getByRole("link", { name: /^1604C ·/ })).toBeVisible();
  await expect(table.getByRole("link", { name: /^SAWT ·/ })).toHaveCount(0);
  await expect(mapFiling).toHaveCount(0);
  await clearGroup.click();
  await expect(mapFiling).toBeVisible();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Status filter", exact: true }).click();
  await expect(table.getByRole("link", { name: /^1601EQ ·/ })).toHaveCount(1);
  await expect(groups).toHaveCount(0);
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
  await page.addInitScript(() => {
    const extra = Array.from({ length: 12 }, (_, i) => ({
      id: `extra-${i}`, taxpayerName: `Z TAXPAYER ${i}`, tin1: "900", tin2: "000",
      tin3: String(i).padStart(3, "0"), branchCode: "00000", rdoCode: "039",
      taxpayerClassification: "N", address: "", address2: "", zipCode: "", contactNumber: "", category: "P", email: "",
    }));
    localStorage.setItem("taxmate.taxpayer-profiles.v1", JSON.stringify(extra));
  });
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
  const prev = controls.locator(".disabled-step");
  const next = controls.getByRole("button", { name: "Next page" });
  await expect(prev).toBeVisible();
  await expect(next).toBeVisible();
  expect(Math.abs((await prev.boundingBox())!.y - (await next.boundingBox())!.y)).toBeLessThan(3);
});

test("long ledger names leave row actions visible at desktop size", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/alphalist/filings/f1");
  await expect(page.getByRole("heading", { name: /1601EQ/ })).toBeVisible();
  await expect(page.getByText("All filings", { exact: true })).toHaveCount(0);
  const table = page.getByRole("region", { name: "Recipient records table" });
  await table.getByRole("button", { name: "More actions for MESA LOGISTICS AND DISTRIBUTION CORPORATION", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Edit MESA LOGISTICS AND DISTRIBUTION CORPORATION", exact: true })).toBeInViewport();
  expect(await table.evaluate(region => region.scrollWidth - region.clientWidth)).toBeLessThanOrEqual(1);
});

test("record deletion confirmation ends at its footer on desktop and mobile", async ({ page }) => {
  await page.goto("/alphalist/filings/f1");
  const actions = page.getByRole("button", { name: /^More actions for MESA/ });
  await actions.click();
  await page.getByRole("menuitem", { name: /^Delete MESA/ }).click();
  const dialog = page.getByRole("dialog", { name: "Delete record?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 850 });
    const footer = dialog.locator(".taxmate-modal-footer");
    await expect(footer).toBeInViewport();
    const gap = await footer.evaluate(node =>
      node.closest("dialog")!.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom
    );
    expect(Math.abs(gap)).toBeLessThanOrEqual(2);
  }
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
});

test("1601EQ file actions open by keyboard and list deletion identifies the affected filing", async ({ page }) => {
  await page.goto("/alphalist/filings/f1");
  await expect(page.getByRole("link", { name: "Add record", exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Export DAT", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More filing actions", exact: true })).toHaveCount(0);
  const files = page.getByRole("button", { name: "Import", exact: true });
  await files.press("Enter");
  const importDialog = page.getByRole("dialog", { name: "Import records" });
  await expect(importDialog.getByRole("button", { name: "Choose .xlsx or .xls file" })).toBeVisible();
  await expect(importDialog.getByRole("button", { name: /^(Import (CSV|DAT|DBF)|Download CSV template)$/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(files).toBeFocused();

  await page.goto("/alphalist/taxpayers/p1/filings");
  const actions = page.getByRole("row").filter({ has: page.locator('a[href="/alphalist/taxpayers/p1/filings/f1"]') })
    .getByRole("button", { name: /^More actions for 1601EQ/ });
  await actions.press("ArrowDown");
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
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
  const back = page.getByRole("banner", { name: "Mobile navigation" }).getByRole("link", { name: "Filings", exact: true });
  await expect(back).toHaveAttribute("href", "/alphalist/taxpayers/p2/filings");
  const message = page.getByText("Add a recipient record or use Import.");
  await expect(message).toBeVisible();
  expect((await message.boundingBox())!.x + (await message.boundingBox())!.width).toBeLessThanOrEqual(390);
});

test("an empty phone directory offers New taxpayer without view links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem("taxmate.alphalist.v1", JSON.stringify({
      version: 1, profiles: [], filings: [], entries: [], recipients: [],
    }));
  });
  await page.goto("/alphalist");
  await expect(page.getByText("0 saved taxpayers")).toBeVisible();
  await expect(page.getByRole("link", { name: "New taxpayer", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^(Taxpayers|All filings)$/ })).toHaveCount(0);
});

test("phones open only the selected taxpayer’s filings and return via the mobile header", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/alphalist");
  const branch = page.locator('a[href="/alphalist/taxpayers/p2/filings"]').filter({ visible: true });
  await expect(branch).toBeVisible();
  await expect(page.getByText("All filings", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New taxpayer", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("alphalist-mobile-directory.png"), animations: "disabled" });
  await branch.click();
  await expect(page).toHaveURL("/alphalist/taxpayers/p2/filings");
  const filingList = page.getByRole("region", { name: "Filings table" });
  const branchFiling = filingList.getByRole("link", { name: /^1601EQ.* for Q1 · Mar 2026/ });
  await expect(branchFiling).toHaveAttribute("href", "/alphalist/taxpayers/p2/filings/f2");
  await expect(page.getByRole("navigation", { name: "Alphalist views" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("alphalist-mobile-filings.png"), animations: "disabled" });
  await branchFiling.click();
  await expect(page).toHaveURL("/alphalist/taxpayers/p2/filings/f2");
  const header = page.getByRole("banner", { name: "Mobile navigation" });
  await header.getByRole("link", { name: "Filings", exact: true }).click();
  await header.getByRole("link", { name: "Alphalist", exact: true }).click();
  await expect(page).toHaveURL("/alphalist");
});

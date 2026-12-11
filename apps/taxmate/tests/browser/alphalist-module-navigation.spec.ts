import { expect, test } from "@playwright/test";
import { seedWorkspace } from "./fixtures";

for (const { width, theme } of [{ width: 1440, theme: "light" }, { width: 390, theme: "dark" }]) {
  test(`keeps taxpayers visible while Alphalist loads at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await seedWorkspace(page, theme, "loaded", {}, undefined, { uiAgent: true });
    await page.goto("/ebirforms/taxpayers");
    const taxpayer = page.getByRole("link", { name: "Example Services Corporation", exact: true });
    await expect(taxpayer).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => {
      const native = Reflect.get(window, "__TAURI_INTERNALS__");
      const invoke = native.invoke;
      native.invoke = async (command: string, ...args: unknown[]) => {
        if (command === "relief_load_workspace" || command === "load_tin_library") return { data: null, revision: "empty" };
        if (command !== "alphalist_load_workspace") return invoke(command, ...args);
        await new Promise<void>(resolve => Reflect.set(window, "releaseAlphalistLoad", resolve));
        return { data: null, revision: "empty" };
      };
    });

    try {
      const alphalist = page.locator('a[href="/alphalist"]:visible');
      await alphalist.press("Enter");
      await page.waitForFunction(() => typeof Reflect.get(window, "releaseAlphalistLoad") === "function");
      expect(new URL(page.url()).pathname).toBe("/ebirforms/taxpayers");
      await expect(taxpayer).toBeVisible();
    } finally {
      await page.evaluate(() => Reflect.get(window, "releaseAlphalistLoad")?.());
    }

    await expect(page).toHaveURL("/alphalist");
    await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
    await expect(taxpayer).toHaveAttribute("href", /\/alphalist\/taxpayers\/.*\/filings$/);
  });
}

test("Alphalist directory has a single header action and no Backup & tools route", async ({ page }) => {
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("navigation", { name: "Alphalist navigation" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Import DBF", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New taxpayer", exact: true }))
    .toHaveAttribute("href", "/alphalist/taxpayers/new");
  await expect(page.getByRole("link", { name: "Backup & tools" })).toHaveCount(0);
  const response = await page.goto("/alphalist/tools");
  expect(response?.status()).toBe(404);
});

test("an unreadable Alphalist workspace offers Retry without backup controls", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("taxmate.alphalist.v1", "{invalid"));
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Your saved workspace needs attention" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore a backup" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("taxmate.alphalist.v1"))).toBe("{invalid");
  await page.evaluate(() => localStorage.removeItem("taxmate.alphalist.v1"));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
});

test("Alphalist waits for Windows sign-in before reading the workspace", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Windows" });
    let username: string | null = null;
    let workspaceReads = 0;
    Object.defineProperty(window, "alphalistWorkspaceReads", { get: () => workspaceReads });
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 1,
        async invoke(command: string, args?: { request: { action: string; username: string } }) {
          if (command === "desktop_platform") return "windows";
          if (command === "alphalist_local_accounts") {
            if (args?.request.action === "sign_in") username = args.request.username;
            return { enabled: true, username, administrator: false, operators: [] };
          }
          if (command === "list_taxpayer_profiles") return [];
          if (command === "alphalist_load_workspace") {
            workspaceReads++;
            return { data: null, revision: "empty" };
          }
          if (command === "relief_load_workspace" || command === "load_tin_library") return { data: null, revision: "empty" };
          return null;
        }
      }
    });
  });
  await page.goto("/alphalist");
  await expect(page.getByRole("heading", { name: "Sign in to Alphalist" })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "alphalistWorkspaceReads"))).toBe(0);
  await page.getByLabel("Username").fill("operator");
  await page.getByLabel("Password", { exact: true }).fill("example-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alphalist", exact: true })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "alphalistWorkspaceReads"))).toBe(1);
});

for (const { width, colorScheme } of [
  { width: 1440, colorScheme: "light" },
  { width: 390, colorScheme: "dark" },
] as const) {
  test(`Alphalist uses the shared taxpayer layout at ${width}px in ${colorScheme} mode`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ colorScheme });
    const form = page.getByRole("form", { name: "Taxpayer profile", exact: true });
    const name = form.getByRole("textbox", { name: "Taxpayer name", exact: true });
    const actions = form.locator('footer[aria-label="Taxpayer actions"]');
    const measure = async () => {
      await expect(actions.getByRole("button", { name: "Save profile", exact: true })).toBeVisible();
      return {
        formWidth: (await form.boundingBox())!.width,
        nameWidth: (await name.boundingBox())!.width,
        background: await form.evaluate(element => getComputedStyle(element).backgroundColor)
      };
    };

    await page.goto("/vat-relief/taxpayers/new");
    const vatReliefLayout = await measure();
    await page.goto("/ebirforms/taxpayers/new");
    expect(await measure()).toEqual(vatReliefLayout);
    await page.goto("/alphalist");
    await page.getByRole("link", { name: "New taxpayer", exact: true }).click();
    expect(await measure()).toEqual(vatReliefLayout);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await page.screenshot({ path: info.outputPath("alphalist-new-taxpayer.png"), fullPage: true });

    const signatory = form.getByLabel("Authorized representative / signatory", { exact: true });
    await signatory.fill("CANCELLED SIGNATORY");
    await actions.getByRole("link", { name: "Cancel", exact: true }).click();
    const discard = page.getByRole("dialog", { name: "Discard unsaved changes?" });
    await discard.getByRole("button", { name: "Keep editing", exact: true }).click();
    await expect(signatory).toHaveValue("CANCELLED SIGNATORY");
    await actions.getByRole("link", { name: "Cancel", exact: true }).click();
    await discard.getByRole("button", { name: "Discard changes", exact: true }).click();
    await expect(page).toHaveURL("/alphalist");
    await page.getByRole("link", { name: "New taxpayer", exact: true }).click();
    await expect(name).toHaveValue("");
    await expect(signatory).toHaveValue("");
  });
}

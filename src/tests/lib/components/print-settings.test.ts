import { afterEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ enabled: false, invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => native.enabled,
  invoke: native.invoke,
}));

import {
  hasPrintSettings,
  loadPrintSettings,
  readPrintProfile,
  savePrintSettings,
  type PrintSettings,
} from "../../../lib/components/ui/print-settings-dialog/print-settings";
import { reloadNativeAppSettings } from "../../../lib/tauri/app-settings";

const saved: PrintSettings = {
  paperSize: "Long",
  margin: "Wide",
  orientation: "landscape",
};
const updated: PrintSettings = {
  paperSize: "Letter",
  margin: "Narrow",
  orientation: "portrait",
};

function useStorage(entries: [string, string][] = []) {
  const storage = new Map(entries);
  vi.stubGlobal("localStorage", {
    get length() { return storage.size; },
    key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  return storage;
}

afterEach(() => {
  native.enabled = false;
  native.invoke.mockReset();
  vi.unstubAllGlobals();
});

describe("print settings storage", () => {
  it("captures the complete native WebView migration payload without appearance and prefers TaxMate print data", async () => {
    const modern = "taxmate-print-settings:1701Qv2018";
    const legacy = "pcsti-print-settings:1701Qv2018";
    const rawPreferences = '{"submissionMode":"dry_run"}';
    const rawProfiles = '{"synthetic":true}';
    const storage = useStorage([
      [modern, JSON.stringify(updated)],
      [legacy, JSON.stringify(saved)],
      ["taxmate-ph-prefs", rawPreferences],
      ["taxmate.taxpayer-profiles.v1", rawProfiles],
      ["ebirforms-created-returns-v1", '{"version":1,"returns":[]}'],
      ["taxmate-ph-theme", "dark"],
      ["taxmate-ph-sidebar-collapsed", "1"],
    ]);
    native.enabled = true;
    native.invoke.mockResolvedValueOnce(null).mockResolvedValueOnce({
      [modern]: JSON.stringify(updated), [legacy]: JSON.stringify(saved),
    });

    await reloadNativeAppSettings();

    expect(native.invoke).toHaveBeenNthCalledWith(2, "load_app_settings", {
      legacy: {
        [modern]: JSON.stringify(updated),
        [legacy]: JSON.stringify(saved),
        "taxmate-ph-prefs": rawPreferences,
        "taxmate.taxpayer-profiles.v1": rawProfiles,
        "ebirforms-created-returns-v1": '{"version":1,"returns":[]}',
      },
    });
    expect(await readPrintProfile("1701Qv2018")).toEqual({ settings: updated, complete: true });
    expect(storage.get(legacy)).toBe(JSON.stringify(saved));
  });

  it("sends a native profile save to SQLite without replacing the legacy WebView value", async () => {
    const key = "taxmate-print-settings:1701Qv2018";
    const storage = useStorage([[key, JSON.stringify(saved)]]);
    native.enabled = true;
    native.invoke.mockResolvedValue({});
    await reloadNativeAppSettings();

    await savePrintSettings(updated, "1701Qv2018");

    expect(native.invoke).toHaveBeenCalledWith("save_app_setting", {
      key, value: JSON.stringify(updated),
    });
    expect(storage.get(key)).toBe(JSON.stringify(saved));
  });

  it.each([undefined, "1701Qv2018"])("writes preferences to the TaxMate key for profile %s", (profile) => {
    const suffix = profile ? `:${profile}` : "";
    const legacyKey = `pcsti-print-settings${suffix}`;
    const storage = useStorage([[legacyKey, JSON.stringify(saved)]]);

    savePrintSettings(updated, profile);

    expect(storage.get(`taxmate-print-settings${suffix}`)).toBe(JSON.stringify(updated));
    expect(storage.get(legacyKey)).toBe(JSON.stringify(saved));
    expect(loadPrintSettings(profile)).toEqual(updated);
  });

  it("moves shared and per-form preferences to the TaxMate keys on first load", () => {
    const storage = useStorage([
      ["pcsti-print-settings", JSON.stringify(saved)],
      ["pcsti-print-settings:1701Qv2018", JSON.stringify(updated)],
    ]);

    expect(loadPrintSettings()).toEqual(saved);
    expect(loadPrintSettings("1701Qv2018")).toEqual(updated);
    expect(Array.from(storage)).toEqual([
      ["taxmate-print-settings", JSON.stringify(saved)],
      ["taxmate-print-settings:1701Qv2018", JSON.stringify(updated)],
    ]);
    expect(hasPrintSettings("1701Qv2018")).toBe(true);
    expect(hasPrintSettings("1701Av2018")).toBe(false);
  });

  it("keeps the previous entry readable when the first migration write fails", () => {
    const previousEntry: [string, string] = ["pcsti-print-settings", JSON.stringify(saved)];
    const storage = useStorage([previousEntry]);
    vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("Storage quota exceeded");
    });

    expect(loadPrintSettings()).toEqual(saved);
    expect(Array.from(storage)).toEqual([previousEntry]);

    expect(loadPrintSettings()).toEqual(saved);
    expect(Array.from(storage)).toEqual([["taxmate-print-settings", JSON.stringify(saved)]]);
  });
});

it("preserves a valid field in malformed preferences and distinguishes a complete profile", async () => {
  const storage = useStorage([
    ["pcsti-print-settings:partial", '{"paperSize":"Letter","margin":0,"orientation":"landscape"}'],
    ["pcsti-print-settings:invalid", '{broken'],
  ]);
  expect(await readPrintProfile("partial")).toEqual({
    settings: { paperSize: "Letter", margin: "Normal", orientation: "landscape" },
    complete: false,
  });
  expect(storage.get("taxmate-print-settings:partial")).toBe('{"paperSize":"Letter","margin":0,"orientation":"landscape"}');
  expect(loadPrintSettings("invalid")).toEqual({ paperSize: "A4", margin: "Normal", orientation: "portrait" });
  expect(storage.has("taxmate-print-settings:invalid")).toBe(false);
});

it("preserves native profile read rejection and does not retry the command", async () => {
  native.enabled = true;
  const failure = { message: "read failed" };
  native.invoke.mockRejectedValueOnce(failure);
  await expect(reloadNativeAppSettings()).rejects.toBe(failure);
  native.invoke.mockRejectedValueOnce(failure);
  await expect(readPrintProfile("1701Qv2018")).rejects.toBe(failure);
  expect(native.invoke).toHaveBeenCalledTimes(2);
});

import { isTauri } from "@tauri-apps/api/core";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import { runPromiseWithCause } from "#lib/effect/run-promise-with-cause.ts";
import {
  LEGACY_PRINT_SETTINGS_KEY,
  loadNativeAppSettings,
  PRINT_SETTINGS_KEY,
  saveNativeAppSetting,
} from "#lib/tauri/app-settings.ts";

export type PaperSize = "A4" | "Letter" | "Long";
export type Margin = "None" | "Narrow" | "Normal" | "Wide";
export type Orientation = "portrait" | "landscape";

export type PrintSettings = {
  paperSize: PaperSize;
  margin: Margin;
  orientation: Orientation;
};

export const PAPER_SIZES: PaperSize[] = ["A4", "Letter", "Long"];
export const MARGINS: Margin[] = ["None", "Narrow", "Normal", "Wide"];
export const ORIENTATIONS: Orientation[] = ["portrait", "landscape"];

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: "A4",
  margin: "Normal",
  orientation: "portrait",
};

function getKeys(settingsKey?: string) {
  const suffix = settingsKey ? `:${settingsKey}` : "";
  return [`${PRINT_SETTINGS_KEY}${suffix}`, `${LEGACY_PRINT_SETTINGS_KEY}${suffix}`] as const;
}

function parseSettings(raw: string | null | undefined): Partial<PrintSettings> | null {
  const parsed: unknown = Result.getOrNull(Result.try(() => raw ? JSON.parse(raw) : null));
  if (parsed === null || typeof parsed !== "object") return null;
  const { paperSize, margin, orientation } = parsed as Record<string, unknown>;
  return {
    paperSize: allowedOption(PAPER_SIZES, paperSize),
    margin: allowedOption(MARGINS, margin),
    orientation: allowedOption(ORIENTATIONS, orientation),
  };
}

function allowedOption<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return options.find(option => option === value);
}

function readSettings(settingsKey?: string): Partial<PrintSettings> | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const [currentKey, legacyKey] = getKeys(settingsKey);
    const current = localStorage.getItem(currentKey);
    const raw = current ?? localStorage.getItem(legacyKey);
    const parsed = parseSettings(raw);
    if (!parsed || !raw) return null;

    if (current === null) {
      try {
        localStorage.setItem(currentKey, raw);
        localStorage.removeItem(legacyKey);
      } catch {
        // The preferences are still usable if migration or cleanup fails.
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Only complete, valid profiles can bypass first-use document setup. */
export function hasPrintSettings(settingsKey: string): boolean {
  return isCompletePrintSettings(readSettings(settingsKey));
}

function isCompletePrintSettings(saved: Partial<PrintSettings> | null) {
  return Boolean(saved?.paperSize && saved.margin && saved.orientation);
}

export function loadPrintSettings(settingsKey?: string): PrintSettings {
  return withPrintDefaults(readSettings(settingsKey));
}

function withPrintDefaults(saved: Partial<PrintSettings> | null): PrintSettings {
  return {
    paperSize: saved?.paperSize ?? DEFAULT_PRINT_SETTINGS.paperSize,
    margin: saved?.margin ?? DEFAULT_PRINT_SETTINGS.margin,
    orientation: saved?.orientation ?? DEFAULT_PRINT_SETTINGS.orientation,
  };
}

export function readPrintProfile(settingsKey?: string) {
  return runPromiseWithCause(Effect.gen(function* () {
    let saved: Partial<PrintSettings> | null;
    if (yield* Effect.try(isTauri)) {
      const stored = yield* Effect.tryPromise(() => loadNativeAppSettings());
      const [key, legacyKey] = getKeys(settingsKey);
      saved = parseSettings(stored[key] ?? stored[legacyKey]);
    } else {
      saved = readSettings(settingsKey);
    }
    return { settings: withPrintDefaults(saved), complete: isCompletePrintSettings(saved) };
  }));
}

export function savePrintSettings(
  settings: PrintSettings,
  settingsKey?: string,
): void | Promise<void> {
  const [key] = getKeys(settingsKey);
  const value = JSON.stringify(settings);
  if (isTauri()) return saveNativeAppSetting(key, value);
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    // Printing remains available when browser storage is blocked or full.
  }
}

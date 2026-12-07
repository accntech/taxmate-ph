import { copyFileSync, cpSync, existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const nativeRoot = resolve(import.meta.dirname, "../src-tauri");
const androidMain = join(nativeRoot, "gen/android/app/src/main");
const resources = join(androidMain, "res");

if (!existsSync(resources)) {
  throw new Error("Initialize the Android project with bun run tauri android init first.");
}

cpSync(join(nativeRoot, "icons/android"), resources, {
  recursive: true,
  filter: (path) => !basename(path).startsWith("."),
});

copyFileSync(
  join(nativeRoot, "android/MainActivity.kt"),
  join(androidMain, "java/ph/taxmate/desktop/MainActivity.kt"),
);

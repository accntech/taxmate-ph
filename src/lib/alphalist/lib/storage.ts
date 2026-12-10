import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  readFile,
  readTextFile,
  writeFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { emptyWorkspace, parseWorkspace, type Workspace } from "./domain";
import { readSuiteWorkspace, writeSuiteWorkspace } from '$lib/tauri/suite-workspaces';
import { alphaSnapshot, linkAlphalist } from '$lib/profiles/linked-taxpayers';
import { alphaRecipients, loadTinLibrary } from '$lib/profiles/tin-library';
export async function load(): Promise<Workspace> {
  const data = await readSuiteWorkspace<Workspace>('alphalist');
  const linked = await linkAlphalist(data ? parseWorkspace(JSON.stringify(data)) : emptyWorkspace());
  linked.recipients = alphaRecipients(await loadTinLibrary({ alpha: linked }));
  return linked;
}
export async function persist(data: Workspace, importing = false) {
  const linked = await linkAlphalist(data, importing);
  await writeSuiteWorkspace('alphalist', alphaSnapshot(linked));
  Object.assign(data, linked);
}
export async function download(
  name: string,
  content: string | Uint8Array,
): Promise<boolean> {
  if (isTauri()) {
    const path = await save({ defaultPath: name }).catch((error: unknown) => {
      if (String(error).includes("File picker cancelled")) return null;
      throw error;
    });
    if (!path) return false;
    if (typeof content === "string") await writeTextFile(path, content);
    else await writeFile(path, content);
    return true;
  }
  const binary = typeof content !== "string";
  const url = URL.createObjectURL(
    new Blob([binary ? new Uint8Array(content) : content], {
      type: binary
        ? name.endsWith(".zip")
          ? "application/zip"
          : name.endsWith(".xlsx")
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf"
        : "text/plain;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.hidden = true;
  (document.querySelector("dialog[open]") ?? document.body).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
function browserFile(accept: string): Promise<File | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (file.size > 32 * 1024 * 1024) {
        reject(new Error("File exceeds 32 MB."));
        return;
      }
      resolve(file);
    };
    input.click();
  });
}

async function selectNativeFile(
  filters?: { name: string; extensions: string[] }[],
) {
  return open({ multiple: false, directory: false, filters }).catch(
    (error: unknown) => {
      if (String(error).includes("File picker cancelled")) return null;
      throw error;
    },
  );
}

export async function upload(accept: string): Promise<string | null> {
  if (isTauri()) {
    const path = await selectNativeFile();
    return path ? readTextFile(path) : null;
  }
  const file = await browserFile(accept);
  return file ? file.text() : null;
}

export async function uploadBytes(kind: {
  name: string;
  extensions: string[];
}): Promise<Uint8Array | null> {
  if (isTauri()) {
    const path = await selectNativeFile([kind]);
    if (!path) return null;
    const bytes = await readFile(path);
    if (bytes.byteLength > 32 * 1024 * 1024)
      throw new Error("File exceeds 32 MB.");
    return bytes;
  }
  const file = await browserFile(
    kind.extensions.map((ext) => `.${ext}`).join(","),
  );
  return file ? new Uint8Array(await file.arrayBuffer()) : null;
}

import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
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

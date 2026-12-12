import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import type { AgentFileDelivery } from '#lib/agent-files.ts';
import { saveBlob } from '#lib/components/ui/import-dialog/save-as.ts';

export type SavedZip = { path?: string };

export async function saveGeneratedZip(
  name: string, bytes: Uint8Array, deliver?: AgentFileDelivery
): Promise<SavedZip | undefined> {
  if (deliver) {
    deliver(name, bytes);
    return;
  }
  if (!isTauri()) {
    saveBlob(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), name);
    return {};
  }
  const path = await save({ defaultPath: name, filters: [{ name: 'ZIP', extensions: ['zip'] }] })
    .catch((error: unknown) => {
      if (String(error).includes('File picker cancelled')) return null;
      throw error;
    });
  if (!path) return;
  await writeFile(path, bytes);
  // The shell sets this attribute only for macOS, Windows and Linux.
  return document.documentElement.dataset.tauriPlatform ? { path } : {};
}

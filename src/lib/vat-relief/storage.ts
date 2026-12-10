import { invoke, isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { cleanOwner, freshWorkspace, parseBackup } from './relief';

import { readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '$lib/tauri/suite-workspaces';
import { createProfileStoreClient } from '$lib/tauri/profile-store';
import { linkRelief, type ReliefWorkspace } from '$lib/profiles/linked-taxpayers';
export const desktop = isTauri();

export async function loadWorkspace() {
  const { workspace } = await loadWorkspaceWithProfiles();
  return workspace;
}

export async function loadWorkspaceWithProfiles() {
  const { data, revision } = await readSuiteWorkspaceSnapshot<unknown>('vat-relief');
  const workspace = data ? parseBackup(JSON.stringify(data)) : freshWorkspace();
  const profiles = await createProfileStoreClient().load();
  return { workspace: await linkRelief(workspace, profiles), profiles, revision };
}

export async function saveWorkspace(workspace: ReliefWorkspace, revision: string) {
  const linked = await linkRelief(workspace);
  const snapshot = snapshotWorkspace(linked);
  await writeSuiteWorkspace('vat-relief', snapshot, revision);
  // Compare later edits with the same normalized listing rows a reload would return.
  Object.assign(workspace, linked, { months: snapshot.months });
}

// Incomplete shared profiles remain selectable for correction, but do not make
// an unrelated listing unreadable.
function snapshotWorkspace(workspace: ReliefWorkspace) {
  const owners = workspace.owners.filter(owner => {
    if (Object.keys(workspace.months).some(key => key.startsWith(owner.id + ':'))) return true;
    try { cleanOwner(owner); return true; } catch { return false; }
  });
  return parseBackup(JSON.stringify({ ...workspace, owners }));
}

export async function saveDocument(filename: string, value: string | Uint8Array) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  if (desktop) {
    const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
    const path = await save({ defaultPath: filename, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (!path) return false;
    await writeFile(path, bytes);
    return true;
  }
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes]));
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function printReport() {
  if (desktop) return invoke('relief_print_report');
  return window.print();
}

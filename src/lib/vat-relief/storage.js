// @ts-nocheck
// Ported source module, covered by RELIEF compatibility tests.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile, stat, writeFile } from '@tauri-apps/plugin-fs';
import { cleanOwner, decodeText, freshWorkspace, parseBackup } from './relief.js';

import { readSuiteWorkspace, writeSuiteWorkspace } from '$lib/tauri/suite-workspaces';
import { linkRelief } from '$lib/profiles/linked-taxpayers';
const fileLimit = 32 * 1024 * 1024;
export const desktop = isTauri();

export async function loadWorkspace() {
  const data = await readSuiteWorkspace('vat-relief');
  return linkRelief(data ? parseBackup(JSON.stringify(data)) : freshWorkspace());
}

export async function saveWorkspace(workspace, importing = false) {
  const linked = await linkRelief(workspace, importing);
  await writeSuiteWorkspace('vat-relief', snapshotWorkspace(linked));
  Object.assign(workspace, linked);
}

// Incomplete shared profiles remain selectable for correction, but do not make
// an unrelated listing or its backup unreadable.
export function snapshotWorkspace(workspace) {
  const owners = workspace.owners.filter(owner => {
    if (Object.keys(workspace.months).some(key => key.startsWith(owner.id + ':'))) return true;
    try { cleanOwner(owner); return true; } catch { return false; }
  });
  return parseBackup(JSON.stringify({ ...workspace, owners }));
}

export async function openDocument(name, extensions) {
  if (desktop) {
    const path = await open({ filters: [{ name, extensions }] });
    if (!path) return null;
    const info = await stat(path);
    if (info.size > fileLimit) throw new Error('Choose a file of 32 MB or less.');
    return { name: path.split(/[\\/]/).at(-1), text: decodeText(await readFile(path)) };
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = extensions.map((extension) => '.' + extension).join(',');
  const file = await new Promise((resolve) => {
    input.addEventListener('change', () => resolve(input.files?.[0]), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
  if (!file) return null;
  if (file.size > fileLimit) throw new Error('Choose a file of 32 MB or less.');
  return { name: file.name, text: decodeText(new Uint8Array(await file.arrayBuffer())) };
}

export async function openLegacyTables() {
  if (!desktop) throw new Error('Legacy tables can be selected in the Windows app.');
  const paths = await open({ multiple: true, filters: [{ name: 'Visual FoxPro tables', extensions: ['dbf'] }] });
  if (!paths?.length) return [];
  const names = ['REG_TAXP.DBF', 'SALES.DBF', 'PURCHASE.DBF', 'IMPORTS.DBF', 'SERVICES.DBF'];
  const tables = [];
  for (const path of paths) {
    const name = path.split(/[\\/]/).at(-1).toUpperCase();
    if (!names.includes(name)) continue;
    if ((await stat(path)).size > fileLimit) throw new Error(name + ' is larger than 32 MB.');
    tables.push({ name, bytes: await readFile(path) });
  }
  if (!tables.length) throw new Error('No supported listing tables were selected.');
  return tables;
}

export async function saveDocument(filename, value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  if (desktop) {
    const extension = filename.split('.').at(-1).toLowerCase();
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

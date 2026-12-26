import { invoke, isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { cleanOwner, freshWorkspace, parseBackup } from './relief';

import { readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '#lib/tauri/suite-workspaces.ts';
import { createProfileStoreClient } from '#lib/tauri/profile-store.ts';
import { linkRelief, type ReliefWorkspace } from '#lib/profiles/linked-taxpayers.ts';
export const desktop = isTauri();

function readWorkspaceWithProfiles() {
  return Effect.gen(function* () {
    const { data, revision } = yield* Effect.tryPromise(() => readSuiteWorkspaceSnapshot<unknown>('vat-relief'));
    const workspace = yield* Effect.try(() => data ? parseBackup(JSON.stringify(data)) : freshWorkspace());
    const profiles = yield* Effect.tryPromise(() => createProfileStoreClient().load());
    const linked = yield* Effect.tryPromise(() => linkRelief(workspace, profiles));
    return { workspace: linked, profiles, revision };
  });
}

export function loadWorkspace() {
  return runPromiseWithCause(Effect.map(readWorkspaceWithProfiles(), ({ workspace }) => workspace));
}

export function loadWorkspaceWithProfiles() {
  return runPromiseWithCause(readWorkspaceWithProfiles());
}

export function saveWorkspace(workspace: ReliefWorkspace, revision: string) {
  return runPromiseWithCause(Effect.gen(function* () {
    const linked = yield* Effect.tryPromise(() => linkRelief(workspace));
    const snapshot = yield* Effect.try(() => snapshotWorkspace(linked));
    yield* Effect.tryPromise(() => writeSuiteWorkspace('vat-relief', snapshot, revision));
    // Use the normalized listing rows a reload would return.
    yield* Effect.try(() => { Object.assign(workspace, linked, { months: snapshot.months }); });
  }));
}

// Incomplete shared profiles remain selectable for correction, but do not make
// an unrelated listing unreadable.
function snapshotWorkspace(workspace: ReliefWorkspace) {
  const listed = new Set(Object.keys(workspace.months).map(key => key.split(':', 1)[0]));
  const owners = workspace.owners.filter(owner => {
    if (listed.has(owner.id)) return true;
    try { cleanOwner(owner); return true; } catch { return false; }
  });
  return parseBackup(JSON.stringify({ ...workspace, owners }));
}

function downloadDocument(filename: string, bytes: Uint8Array) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function saveDocument(filename: string, value: string | Uint8Array) {
  return runPromiseWithCause(Effect.gen(function* () {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    if (!desktop) return yield* Effect.try(() => downloadDocument(filename, bytes));
    const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
    const path = yield* Effect.tryPromise(() =>
      save({ defaultPath: filename, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] })
    );
    if (!path) return false;
    yield* Effect.tryPromise(() => writeFile(path, bytes));
    return true;
  }));
}

export function printReport() {
  if (desktop) return invoke('relief_print_report');
  return window.print();
}

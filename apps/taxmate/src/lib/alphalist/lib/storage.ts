import { ACTIVE_MODAL_SELECTOR } from '#lib/components/ui/dialog/active-modal.ts';
import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { UnknownError } from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import type { TaxpayerProfile } from '#lib/profiles/profile.ts';
import { alphaSnapshot, linkAlphalist } from '#lib/profiles/linked-taxpayers.ts';
import { alphaRecipients, loadTinLibrary } from '#lib/profiles/tin-library.ts';
import { formatPdfExportError, saveCertificatePdf, supportsPdfExport } from '#lib/tauri/pdf-export.ts';
import { readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '#lib/tauri/suite-workspaces.ts';
import { emptyWorkspace, parseWorkspace, type Workspace } from './domain';

function runStorage<A>(program: Effect.Effect<A, UnknownError>) {
  return runPromisePreservingError(Effect.mapError(program, error => error.cause));
}

export function load(shared: Promise<TaxpayerProfile[]>) {
  return runStorage(Effect.gen(function* () {
    // Link filings and build the TIN Library from the same profiles as the directory.
    const [{ data, revision }, profiles] = yield* Effect.tryPromise(() => Promise.all([
      readSuiteWorkspaceSnapshot<Workspace>('alphalist'), shared
    ]));
    const linked = yield* Effect.tryPromise(() =>
      linkAlphalist(data ? parseWorkspace(JSON.stringify(data)) : emptyWorkspace(), false, profiles)
    );
    const library = yield* Effect.tryPromise(() => loadTinLibrary({ alpha: linked, profiles }));
    return yield* Effect.try(() => {
      linked.recipients = alphaRecipients(library);
      return { workspace: linked, revision };
    });
  }));
}

export function persist(data: Workspace, revision: string, importing = false) {
  return runStorage(Effect.gen(function* () {
    const linked = yield* Effect.tryPromise(() => linkAlphalist(data, importing));
    const savedRevision = yield* Effect.tryPromise(() =>
      writeSuiteWorkspace('alphalist', alphaSnapshot(linked), revision)
    );
    yield* Effect.try(() => Object.assign(data, linked));
    return savedRevision;
  }));
}

function downloadBlob(name: string, content: string | Uint8Array) {
  if (typeof content === 'string') return new Blob([content], { type: 'text/plain;charset=utf-8' });
  const type = name.endsWith('.zip') ? 'application/zip'
    : name.endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'application/pdf';
  return new Blob([new Uint8Array(content)], { type });
}

function downloadInBrowser(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.hidden = true;
  (document.querySelector(ACTIVE_MODAL_SELECTOR) ?? document.body).append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function chooseDestination(name: string, pdf = false) {
  return save({ defaultPath: name, ...(pdf && { filters: [{ name: 'PDF document', extensions: ['pdf'] }] }) })
    .catch((error: unknown) => {
      if (String(error).includes('File picker cancelled')) return null;
      throw error;
    });
}

export type SavedPdfFile = { path: string; jobId: string } | { path: string; blob: Blob };

export async function downloadCertificatePdf(name: string, content: Uint8Array): Promise<SavedPdfFile | undefined> {
  if (!isTauri()) {
    const blob = downloadBlob(name, content);
    downloadInBrowser(name, blob);
    return { path: name, blob };
  }
  const path = await chooseDestination(name, true);
  if (!path) return;
  if (!supportsPdfExport()) {
    // A mobile picker may return a content URI, not a desktop filesystem path.
    await writeFile(path, content);
    return { path: name, blob: downloadBlob(name, content) };
  }
  try {
    return await saveCertificatePdf(path, content);
  } catch (cause) {
    throw new Error(formatPdfExportError(cause));
  }
}

export function download(name: string, content: string | Uint8Array): Promise<boolean> {
  return runStorage(Effect.gen(function* () {
    if (!(yield* Effect.try(isTauri))) return yield* Effect.try(() => downloadInBrowser(name, downloadBlob(name, content)));
    const path = yield* Effect.tryPromise(() => chooseDestination(name));
    if (!path) return false;
    yield* Effect.tryPromise(() => typeof content === 'string' ? writeTextFile(path, content) : writeFile(path, content));
    return true;
  }));
}

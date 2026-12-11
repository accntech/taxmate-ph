import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { UnknownError } from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { runPromisePreservingError } from '#lib/effect/run-promise.ts';
import { alphaSnapshot, linkAlphalist } from '#lib/profiles/linked-taxpayers.ts';
import { alphaRecipients, loadTinLibrary } from '#lib/profiles/tin-library.ts';
import { readSuiteWorkspaceSnapshot, writeSuiteWorkspace } from '#lib/tauri/suite-workspaces.ts';
import { emptyWorkspace, parseWorkspace, type Workspace } from './domain';

function runStorage<A>(program: Effect.Effect<A, UnknownError>) {
  return runPromisePreservingError(Effect.mapError(program, error => error.cause));
}

export function load() {
  return runStorage(Effect.gen(function* () {
    const { data, revision } = yield* Effect.tryPromise(() => readSuiteWorkspaceSnapshot<Workspace>('alphalist'));
    const linked = yield* Effect.tryPromise(() =>
      linkAlphalist(data ? parseWorkspace(JSON.stringify(data)) : emptyWorkspace())
    );
    const library = yield* Effect.tryPromise(() => loadTinLibrary({ alpha: linked }));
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

function downloadInBrowser(name: string, content: string | Uint8Array) {
  const url = URL.createObjectURL(downloadBlob(name, content));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.hidden = true;
  (document.querySelector('dialog[open]') ?? document.body).append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function download(name: string, content: string | Uint8Array): Promise<boolean> {
  return runStorage(Effect.gen(function* () {
    if (!(yield* Effect.try(isTauri))) return yield* Effect.try(() => downloadInBrowser(name, content));
    const path = yield* Effect.tryPromise(() => save({ defaultPath: name }).catch((error: unknown) => {
      if (String(error).includes('File picker cancelled')) return null;
      throw error;
    }));
    if (!path) return false;
    yield* Effect.tryPromise(() => typeof content === 'string' ? writeTextFile(path, content) : writeFile(path, content));
    return true;
  }));
}

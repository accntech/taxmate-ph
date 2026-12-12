import { invoke, isTauri } from '@tauri-apps/api/core';
import * as Effect from 'effect/Effect';

import { runPromisePreservingError } from '#lib/effect/run-promise.ts';

export type WorkspaceKind = 'alphalist' | 'vat-relief' | 'tin-library' | { filingChecklist: string };
export type WorkspaceSnapshot<T> = { data: T | null; revision: string };
const workspaces = {
	alphalist: {
		key: 'taxmate.alphalist.v1',
		load: 'alphalist_load_workspace',
		save: 'alphalist_save_workspace',
		payloadField: 'data'
	},
	'vat-relief': {
		key: 'taxmate.vat-relief.v1',
		load: 'relief_load_workspace',
		save: 'relief_save_workspace',
		payloadField: 'workspace'
	},
	'tin-library': {
		key: 'taxmate.tin-library.v1',
		load: 'load_tin_library',
		save: 'save_tin_library',
		payloadField: 'data'
	}
} as const;

export function filingChecklistKey(id: string) {
	return `taxmate.filing-checklist.v1.${id}`;
}

function workspaceConfig(kind: WorkspaceKind) {
	if (typeof kind === 'string') return { ...workspaces[kind], args: undefined };
	return {
		key: filingChecklistKey(kind.filingChecklist),
		load: 'load_filing_checklist',
		save: 'save_filing_checklist',
		payloadField: 'data',
		args: { taxpayerId: kind.filingChecklist }
	};
}

type WorkspaceFailure = {
	operation: 'detect-platform' | 'read' | 'serialize' | 'write';
	cause: unknown;
};

function workspaceFailure(operation: WorkspaceFailure['operation']) {
	return (cause: unknown): WorkspaceFailure => ({ operation, cause });
}

function runWorkspaceEffect<A>(program: Effect.Effect<A, WorkspaceFailure>): Promise<A> {
	return runPromisePreservingError(Effect.mapError(program, failure => failure.cause));
}

const detectPlatform = Effect.try({ try: isTauri, catch: workspaceFailure('detect-platform') });

function readSnapshotEffect<T>(kind: WorkspaceKind) {
	return Effect.gen(function* () {
		const workspace = workspaceConfig(kind);
		if (yield* detectPlatform) {
			return yield* Effect.tryPromise({
				try: () => workspace.args
					? invoke<WorkspaceSnapshot<T>>(workspace.load, workspace.args)
					: invoke<WorkspaceSnapshot<T>>(workspace.load),
				catch: workspaceFailure('read')
			});
		}
		return yield* Effect.try({
			try: (): WorkspaceSnapshot<T> => {
				const revision = localStorage.getItem(workspace.key) ?? 'null';
				return { data: JSON.parse(revision), revision };
			},
			catch: workspaceFailure('read')
		});
	});
}

export function readSuiteWorkspace<T>(kind: WorkspaceKind): Promise<T | null> {
	return runWorkspaceEffect(Effect.map(readSnapshotEffect<T>(kind), snapshot => snapshot.data));
}

export function readSuiteWorkspaceSnapshot<T>(kind: WorkspaceKind): Promise<WorkspaceSnapshot<T>> {
	return runWorkspaceEffect(readSnapshotEffect<T>(kind));
}

function writeBrowserWorkspace(key: string, json: string, revision: string, taxpayerId?: string) {
	function commit() {
		if ((localStorage.getItem(key) ?? 'null') !== revision) {
			throw new Error('This workspace changed elsewhere. Reload it before trying again.');
		}
		if (taxpayerId !== undefined) {
			const profiles: { id: string }[] = JSON.parse(localStorage.getItem('taxmate.taxpayer-profiles.v1') ?? '[]');
			if (!profiles.some(profile => profile.id === taxpayerId)) throw new Error('Taxpayer not found.');
		}
		localStorage.setItem(key, json);
		return json;
	}
	return Effect.tryPromise({
		try: async () => {
			const locks = navigator.locks;
			return locks ? locks.request(key, commit) : commit();
		},
		catch: workspaceFailure('write')
	});
}

export function writeSuiteWorkspace(kind: WorkspaceKind, data: unknown, revision: string): Promise<string> {
	return runWorkspaceEffect(Effect.gen(function* () {
		const json = yield* Effect.try({
			try: () => {
				const serialized = JSON.stringify(data);
				if (new TextEncoder().encode(serialized).length > 32 * 1024 * 1024) {
					throw new Error('Workspace exceeds 32 MB.');
				}
				return serialized;
			},
			catch: workspaceFailure('serialize')
		});
		const workspace = workspaceConfig(kind);
		if (yield* detectPlatform) {
			return yield* Effect.tryPromise({
				try: () => invoke<string>(workspace.save, { ...workspace.args, [workspace.payloadField]: data, revision }),
				catch: workspaceFailure('write')
			});
		}
		return yield* writeBrowserWorkspace(workspace.key, json, revision, workspace.args?.taxpayerId);
	}));
}

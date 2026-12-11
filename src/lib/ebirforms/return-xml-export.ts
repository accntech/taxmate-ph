import * as Effect from 'effect/Effect';
import { runPromiseWithCause } from '#lib/effect/run-promise-with-cause.ts';
import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { serializeLegacyXml } from '#lib/legacy/xml.ts';
import { readFiledReturnXml } from '#lib/tauri/return-history.ts';
import type { PreparedReturnXml } from './created-returns';

export type ReturnXmlSource = Pick<PreparedReturnXml, 'version' | 'filename' | 'values'>;

export async function exportReturnXml(source: ReturnXmlSource): Promise<boolean> {
	if (source.version !== 1) throw new Error('This prepared revision uses an unavailable XML format.');
	return runPromiseWithCause(exportXml(source.filename, () => serializeLegacyXml(source.values)));
}

export function exportFiledReturnXml(id: string): Promise<boolean> {
	return runPromiseWithCause(Effect.flatMap(Effect.tryPromise(() => readFiledReturnXml(id)), artifact =>
		exportXml(artifact.filename, () => artifact.xml)
	));
}

function exportXml(filename: string, getXml: () => string) {
	return Effect.tryPromise(async () => {
		if (isTauri()) {
			const path = await save({ defaultPath: filename, filters: [{ name: 'XML document', extensions: ['xml'] }] });
			if (!path) return false;
			await writeTextFile(path, getXml());
			return true;
		}

		const url = URL.createObjectURL(new Blob([getXml()], { type: 'application/xml;charset=utf-8' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		return true;
	});
}

import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { serializeLegacyXml } from '$lib/legacy/xml';
import { readFiledReturnXml } from '$lib/tauri/return-history';
import type { PreparedReturnXml } from './created-returns';

export type ReturnXmlSource = Pick<PreparedReturnXml, 'version' | 'filename' | 'values'>;

export async function exportReturnXml(source: ReturnXmlSource): Promise<boolean> {
	if (source.version !== 1) throw new Error('This prepared revision uses an unavailable XML format.');
	return exportXml(source.filename, () => serializeLegacyXml(source.values));
}

export async function exportFiledReturnXml(id: string): Promise<boolean> {
	const artifact = await readFiledReturnXml(id);
	return exportXml(artifact.filename, () => artifact.xml);
}

async function exportXml(filename: string, getXml: () => string): Promise<boolean> {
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
}

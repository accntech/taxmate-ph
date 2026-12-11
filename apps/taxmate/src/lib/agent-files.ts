import type { Attachment } from 'svelte/attachments';

export type AgentFileDelivery = (filename: string, content: string | Uint8Array) => void;
type ExportFile = (deliver: AgentFileDelivery) => Promise<void>;
type ImportFile = (file: File) => Promise<void>;
type FileArgs = Record<string, unknown>;

export const exportedFileTarget = 'Read exported file';
export const uploadChunkBytes = 9 * 1024;
const downloadChunkBytes = 48 * 1024;
const maxFileBytes = 32 * 1024 * 1024;
const expiresAfter = 5 * 60 * 1000;
const maxTransfers = 4;

const exporters = new WeakMap<Element, ExportFile>();
const importers = new WeakMap<Element, ImportFile>();

export function agentFileExport(exportFile: ExportFile | undefined): Attachment {
	return element => {
		if (!exportFile) return;
		exporters.set(element, exportFile);
		return () => { exporters.delete(element); };
	};
}

export function agentFileImport(importFile: ImportFile): Attachment {
	return element => {
		importers.set(element, importFile);
		return () => { importers.delete(element); };
	};
}

export const canExportAgentFile = (element: Element) => exporters.has(element);
export const canImportAgentFile = (element: Element) => importers.has(element);

type ExportedFile = { filename: string; bytes: Uint8Array };
type ExportJob = { status: 'pending' } | { status: 'failed'; message: string } |
	({ status: 'ready' } & ExportedFile);
type Download = { job: ExportJob; expiry: ReturnType<typeof setTimeout> };
type Upload = {
	element: Element;
	receive: ImportFile;
	filename: string;
	bytes: Uint8Array<ArrayBuffer>;
	offset: number;
	expiry: ReturnType<typeof setTimeout>;
};

const success = (result: unknown) => ({ ok: true as const, result });
const failure = (error: string) => ({ ok: false as const, error });

export function createAgentFileTransfers() {
	const downloads = new Map<string, Download>();
	const uploads = new Map<string, Upload>();
	const activeExporters = new WeakSet<Element>();
	function dropDownload(id: string) {
		const download = downloads.get(id);
		if (download) clearTimeout(download.expiry);
		downloads.delete(id);
	}

	function refreshDownload(id: string, download: Download) {
		clearTimeout(download.expiry);
		download.expiry = setTimeout(() => dropDownload(id), expiresAfter);
	}

	function dropUpload(id: string) {
		const upload = uploads.get(id);
		if (upload) clearTimeout(upload.expiry);
		uploads.delete(id);
	}

	function exportFile(element: Element, args: FileArgs) {
		const exporter = exporters.get(element);
		if (!exporter || Object.keys(args).length) return failure('Export file does not take arguments.');
		if (activeExporters.has(element)) return failure('An export is already running for this control.');
		if (downloads.size >= maxTransfers) return failure('Release a completed export before starting another.');
		const fileId = crypto.randomUUID();
		const transfer: Download = { job: { status: 'pending' }, expiry: setTimeout(() => dropDownload(fileId), expiresAfter) };
		downloads.set(fileId, transfer);
		activeExporters.add(element);
		void (async () => {
			let file: ExportedFile | undefined;
			try {
				await exporter((filename, content) => {
					if (file) throw new Error('This action can export only one file at a time.');
					const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
					if (bytes.length > maxFileBytes) throw new Error('The export exceeds the 32 MiB bridge limit.');
					file = { filename, bytes };
				});
				if (!file) throw new Error('TaxMate did not produce a file. Check the current screen.');
				transfer.job = { status: 'ready', ...file };
			} catch (error) {
				transfer.job = { status: 'failed', message: error instanceof Error ? error.message.slice(0, 400) : 'TaxMate could not export this file.' };
			} finally {
				activeExporters.delete(element);
				if (downloads.has(fileId)) refreshDownload(fileId, transfer);
			}
		})();
		return success({ fileId, status: 'pending', target: exportedFileTarget });
	}

	function readFile(action: string, args: FileArgs) {
		const { fileId, offset } = args;
		const transfer = typeof fileId === 'string' ? downloads.get(fileId) : undefined;
		if (!transfer || typeof fileId !== 'string') return failure('This export is missing or has expired.');
		const { job } = transfer;
		if (action === 'release_file' && Object.keys(args).length === 1) {
			if (job.status === 'pending') return failure('Wait for this export to finish before releasing it.');
			dropDownload(fileId);
			return success({ status: 'released' });
		}
		if (action !== 'read_file' || Object.keys(args).length !== 2 || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
			return failure('Use read_file with a fileId and nonnegative byte offset, or release_file with a fileId.');
		}
		if (job.status !== 'ready') return success({ ...job });
		if (offset > job.bytes.length) return failure('The byte offset is beyond the end of this file.');
		refreshDownload(fileId, transfer);
		const end = Math.min(offset + downloadChunkBytes, job.bytes.length);
		const base64 = btoa(String.fromCharCode(...job.bytes.subarray(offset, end)));
		return success({ status: job.status, filename: job.filename, size: job.bytes.length, base64,
			...(end < job.bytes.length && { nextOffset: end }) });
	}

	function uploadFile(element: Element, action: string, args: FileArgs) {
		const receive = importers.get(element);
		if (!receive) return failure('The Excel file chooser is unavailable.');
		if (action === 'begin_upload') {
			const { filename, size } = args;
			if (Object.keys(args).length !== 2 || typeof filename !== 'string' || filename.length > 255 ||
				/[/\\\x00-\x1f\x7f]/u.test(filename) || !/\.xlsx?$/i.test(filename)) {
				return failure('Provide the basename of an .xlsx or .xls file.');
			}
			if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > maxFileBytes) {
				return failure('Provide the file size in bytes, up to 32 MiB.');
			}
			for (const [id, upload] of uploads) {
				if (importers.get(upload.element) !== upload.receive) dropUpload(id);
				else if (upload.element === element) return failure('Finish or cancel the upload already open for this file chooser.');
			}
			if (uploads.size >= maxTransfers) return failure('Finish or cancel an Excel upload before starting another.');
			const uploadId = crypto.randomUUID();
			uploads.set(uploadId, { element, receive, filename, bytes: new Uint8Array(size), offset: 0,
				expiry: setTimeout(() => dropUpload(uploadId), expiresAfter) });
			return success({ uploadId, nextOffset: 0, maxChunkBytes: uploadChunkBytes });
		}
		const { uploadId, offset, base64 } = args;
		const upload = typeof uploadId === 'string' ? uploads.get(uploadId) : undefined;
		if (!upload || typeof uploadId !== 'string' || upload.element !== element || upload.receive !== receive) {
			return failure('This Excel upload is missing, expired, or belongs to another file chooser.');
		}
		if (action === 'cancel_upload' && Object.keys(args).length === 1) {
			dropUpload(uploadId);
			return success({ status: 'canceled' });
		}
		if (action !== 'upload_chunk' || Object.keys(args).length !== 3 || offset !== upload.offset ||
			typeof base64 !== 'string' || base64.length > Math.ceil(uploadChunkBytes / 3) * 4) {
			return failure(`Send the next Base64 chunk at byte offset ${upload.offset}.`);
		}
		let decoded: string;
		try { decoded = atob(base64); } catch { return failure('Provide valid Base64 for this Excel chunk.'); }
		if (!decoded.length || decoded.length > uploadChunkBytes || upload.offset + decoded.length > upload.bytes.length) {
			return failure('This Excel chunk exceeds the remaining file size or the chunk limit.');
		}
		upload.bytes.set(Uint8Array.from(decoded, character => character.charCodeAt(0)), upload.offset);
		upload.offset += decoded.length;
		if (upload.offset < upload.bytes.length) {
			clearTimeout(upload.expiry);
			upload.expiry = setTimeout(() => dropUpload(uploadId), expiresAfter);
			return success({ nextOffset: upload.offset });
		}
		dropUpload(uploadId);
		const file = new File([upload.bytes], upload.filename);
		void receive(file).catch(() => { /* The import dialog displays preview errors. */ });
		return success({ status: 'previewing' });
	}

	function clear() {
		for (const id of downloads.keys()) dropDownload(id);
		for (const id of uploads.keys()) dropUpload(id);
	}

	return { exportFile, readFile, uploadFile, clear, hasExports: () => downloads.size > 0 };
}

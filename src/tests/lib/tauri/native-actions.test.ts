import { describe, expect, it, vi } from 'vitest';
import { invoke, type Channel } from '@tauri-apps/api/core';
import * as agent from '#lib/tauri/agent-bridge.ts';
import * as pdf from '#lib/tauri/pdf-export.ts';
import * as submission from '#lib/tauri/submission.ts';

vi.mock('@tauri-apps/api/core', async importOriginal => ({
	...await importOriginal<typeof import('@tauri-apps/api/core')>(), invoke: vi.fn()
}));

const request: submission.SubmissionRequest = {
	xml: '<return/>', returnFilename: 'fixture.xml', formCode: '1601EQ',
	tin: '123456789', email: 'test@example.com', mode: 'dry_run', fetchDispatcher: false
};
const evidence: submission.RestoredFilingEvidence = { outcome: 'filed', reference: 'fixture', highestAmendment: 0 };
const addresses = { primaryAddress: 'fixture', backupAddress: 'fallback' };
const passwords = { returnCopyPassword: 'fixture' };
const document: pdf.PdfExportRequest = {
	formCode: '1601EQ', paperSize: 'a4', html: '<p>fixture</p>', suggestedFilename: 'fixture.pdf'
};

const cases = [
	{ name: 'taxmate_ui_agent_status', args: [], run: agent.getAgentBridgeStatus },
	{ name: 'taxmate_ui_agent_set_enabled', args: [{ enabled: true }], run: () => agent.setAgentBridgeEnabled(true) },
	{ name: 'taxmate_ui_agent_copy_server_url', args: [], run: agent.copyAgentServerUrl },
	{ name: 'taxmate_ui_agent_copy_access_token', args: [], run: agent.copyAgentAccessToken },
	{ name: 'taxmate_ui_agent_connect_codex', args: [], run: agent.connectAgentBridgeToCodex },
	{ name: 'taxmate_ui_agent_connect_client', args: [{ client: 'claude' }], run: () => agent.connectAgentBridgeToClient('claude') },
	{ name: 'export_form_pdf', args: [{ request: document }], run: () => pdf.createPdfExportClient()(document) },
	{ name: 'cancel_pdf_export', args: [{ jobId: 'j' }], run: () => pdf.cancelPdfExport('j') },
	{ name: 'open_generated_pdf', args: [{ jobId: 'j' }], run: () => pdf.openGeneratedPdf('j') },
	{ name: 'review_restored_filing', args: [{ request, evidence }], run: () => submission.reviewRestoredFiling(request, evidence) },
	{ name: 'test_dispatcher_connection', args: [addresses], run: () => submission.testDispatcherConnection(addresses) },
	{ name: 'get_submission_password_status', args: [], run: submission.getSubmissionPasswordStatus },
	{ name: 'save_submission_passwords', args: [{ passwords }], run: () => submission.saveSubmissionPasswords(passwords) },
	{ name: 'read_submission_log', args: [], run: () => submission.createSubmissionLogClient()() },
	{ name: 'clear_submission_log', args: [], run: submission.clearSubmissionLog },
	{ name: 'submit_return', args: [{ request }], run: () => submission.createSubmissionClient()(request) }
];

it.each(cases)('$name preserves payload, native result and rejection identity', async ({ name, args, run }) => {
	const receipt = { fixture: name };
	const cause = { message: name };
	const transport = vi.mocked(invoke).mockReset().mockResolvedValueOnce(receipt).mockRejectedValueOnce(cause);
	const success = run();
	expect(transport.mock.calls).toEqual([[name, ...args]]);
	expect(await success).toBe(receipt);
	await expect(run()).rejects.toBe(cause);
	expect(transport.mock.calls).toEqual([[name, ...args], [name, ...args]]);
});

describe.each([pdf.formatPdfExportError, submission.formatSubmissionError])('native error formatting', format => {
	it.each([
		[new Error('disk'), 'disk'], [{ message: 'disk' }, 'disk'],
		[{ message: 'disk', logPath: '/log' }, 'disk Log: /log'],
		[null, 'null'], [false, 'false'], [{ message: 7 }, '[object Object]']
	])('preserves the public error text', (input, expected) => {
		expect(format(input)).toBe(expected);
	});
});

it('delivers PDF export progress through the native channel', async () => {
	vi.stubGlobal('window', { __TAURI_INTERNALS__: { transformCallback: () => 42 } });
	try {
		const progress = vi.fn();
		const exportPdf = pdf.createPdfExportClient(async (_command, args) => {
			if (!args || !('onProgress' in args)) throw new Error('Expected a progress channel');
			const channel = args.onProgress as Channel<pdf.PdfExportProgress>;
			channel.onmessage({ completedSteps: 1, totalSteps: 2, stage: 'render' });
			return { status: 'exported', paperSize: 'a4', path: 'fixture.pdf', message: '' };
		});
		await exportPdf(document, progress);
		expect(progress.mock.calls).toEqual([[{ completedSteps: 1, totalSteps: 2, stage: 'render' }]]);
	} finally {
		vi.unstubAllGlobals();
	}
});

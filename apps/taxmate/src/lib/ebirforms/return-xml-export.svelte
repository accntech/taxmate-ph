<script lang="ts">
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { toast } from '#lib/components/ui/toaster/index.ts';
	import { agentFileExport, type AgentFileDelivery } from '#lib/agent-files.ts';
	import type { PreparedReturnXml } from './created-returns';
	import { exportFiledReturnXml, exportReturnXml, type ReturnXmlSource } from './return-xml-export';

	let { busy = $bindable(false) }: { busy?: boolean } = $props();
	let revisions = $state.raw<readonly PreparedReturnXml[]>([]);
	let chooserOpen = $state(false);
	const date = new Intl.DateTimeFormat('en-PH', {
		dateStyle: 'medium',
		timeStyle: 'medium',
		timeZone: 'Asia/Manila'
	});

	async function download(exportFile: () => Promise<boolean>, deliver?: AgentFileDelivery) {
		if (busy) {
			if (deliver) throw new Error('An XML export is already in progress.');
			return;
		}
		busy = true;
		try {
			if (await exportFile()) {
				chooserOpen = false;
				if (!deliver) toast.success('XML downloaded.');
			}
		} catch (error) {
			if (deliver) throw error;
			toast.error(`Could not download XML. ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			busy = false;
		}
	}

	export async function generate(source: ReturnXmlSource | undefined, deliver?: AgentFileDelivery) {
		if (!source) {
			if (deliver) throw new Error('This return has no XML available to export.');
			return;
		}
		await download(() => exportReturnXml(source, deliver), deliver);
	}

	export function generateFiled(id: string, deliver?: AgentFileDelivery) {
		return download(() => exportFiledReturnXml(id, deliver), deliver);
	}

	export async function downloadPrepared(prepared: readonly PreparedReturnXml[] | undefined, deliver?: AgentFileDelivery) {
		if (deliver && prepared?.length !== 1) throw new Error('Choose a prepared XML revision first.');
		if (!prepared?.length || busy) {
			if (deliver) throw new Error('An XML export is already in progress.');
			return;
		}
		if (prepared.length === 1) return generate(prepared[0], deliver);
		revisions = [...prepared].reverse();
		chooserOpen = true;
	}
</script>

<Dialog bind:open={chooserOpen} title="Download prepared XML" description="Choose a saved preparation." closedByEscape={!busy} closedByBackdrop={!busy}>
	{#each revisions as revision, index (revision.id)}
		<Button variant="secondary" data-agent-native-dialog disabled={busy} onclick={() => void generate(revision)}
			{@attach agentFileExport(deliver => generate(revision, deliver))}>
			Revision {revisions.length - index} · {date.format(revision.preparedAt)}
		</Button>
	{/each}
	{#snippet footer()}
		<Button variant="secondary" disabled={busy} onclick={() => { chooserOpen = false; }}>Cancel</Button>
	{/snippet}
</Dialog>

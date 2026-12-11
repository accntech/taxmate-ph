<script lang="ts">
	import { Button, Dialog } from '#lib/components/ui/index.ts';
	import { toast } from '#lib/components/ui/toaster/index.ts';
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

	async function download(exportFile: () => Promise<boolean>) {
		if (busy) return;
		busy = true;
		try {
			if (await exportFile()) {
				chooserOpen = false;
				toast.success('XML downloaded.');
			}
		} catch (error) {
			toast.error(`Could not download XML. ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			busy = false;
		}
	}

	export function generate(source: ReturnXmlSource | undefined) {
		if (source) return download(() => exportReturnXml(source));
	}

	export function generateFiled(id: string) {
		return download(() => exportFiledReturnXml(id));
	}

	export function downloadPrepared(prepared: readonly PreparedReturnXml[] | undefined) {
		if (!prepared?.length || busy) return;
		if (prepared.length === 1) {
			void generate(prepared[0]);
			return;
		}
		revisions = [...prepared].reverse();
		chooserOpen = true;
	}
</script>

<Dialog bind:open={chooserOpen} title="Download prepared XML" description="Choose a saved preparation." closedByEscape={!busy} closedByBackdrop={!busy}>
	{#each revisions as revision, index (revision.id)}
		<Button variant="secondary" disabled={busy} onclick={() => void generate(revision)}>
			Revision {revisions.length - index} · {date.format(revision.preparedAt)}
		</Button>
	{/each}
	{#snippet footer()}
		<Button variant="secondary" disabled={busy} onclick={() => { chooserOpen = false; }}>Cancel</Button>
	{/snippet}
</Dialog>

<script lang="ts">
	import Grid from '@solar-icons/svelte-v2/linear/grid-2x2';
	import ListCheck from '@solar-icons/svelte-v2/linear/list-check';
	import Chart from '@solar-icons/svelte-v2/linear/chart';
	import Archive from '@solar-icons/svelte-v2/linear/archive';
	import Buildings from '@solar-icons/svelte-v2/linear/buildings-2';
	import ArrowRightUp from '@solar-icons/svelte-v2/linear/arrow-right-up';
	import Bag from '@solar-icons/svelte-v2/linear/bag';
	import Delivery from '@solar-icons/svelte-v2/linear/delivery';
	import Global from '@solar-icons/svelte-v2/linear/global';
	import Add from '@solar-icons/svelte-v2/linear/add';
	import Download from '@solar-icons/svelte-v2/linear/download';
	import Upload from '@solar-icons/svelte-v2/linear/upload';
	import Magnifier from '@solar-icons/svelte-v2/linear/minimalistic-magnifier';
	import Check from '@solar-icons/svelte-v2/linear/check';
	import FileText from '@solar-icons/svelte-v2/linear/file-text';
	import ArrowRight from '@solar-icons/svelte-v2/linear/arrow-right';
	import Pen from '@solar-icons/svelte-v2/linear/pen';
	import TrashBin from '@solar-icons/svelte-v2/linear/trash-bin-trash';
	import Close from '@solar-icons/svelte-v2/linear/close';
	import Printer from '@solar-icons/svelte-v2/linear/printer';
	import DangerCircle from '@solar-icons/svelte-v2/linear/danger-circle';

	const icons = {
		grid: Grid,
		list: ListCheck,
		chart: Chart,
		archive: Archive,
		building: Buildings,
		sales: ArrowRightUp,
		purchases: Bag,
		imports: Delivery,
		services: Global,
		plus: Add,
		download: Download,
		upload: Upload,
		search: Magnifier,
		check: Check,
		file: FileText,
		arrow: ArrowRight,
		edit: Pen,
		trash: TrashBin,
		close: Close,
		printer: Printer,
		warning: DangerCircle,
	};
</script>

<!-- The workspace DOM renderer references these symbols after replacing its contents. -->
<svg width="0" height="0" class="sprite" aria-hidden="true" focusable="false">
	{#each Object.entries(icons) as [name, Icon] (name)}
		<symbol id={`vat-relief-icon-${name}`} viewBox="0 0 24 24">
			<Icon size={24} />
		</symbol>
	{/each}
</svg>

<style>
	.sprite {
		position: absolute;
	}
</style>

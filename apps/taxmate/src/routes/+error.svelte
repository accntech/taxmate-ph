<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ErrorState, Page } from '#lib/components/ui/index.ts';

	const missing = $derived(page.status === 404);
	const title = $derived(missing ? 'Page not found' : 'Could not open this page');
</script>

<svelte:head><title>{title} | TaxMate PH</title></svelte:head>

<Page>
	<ErrorState
		variant="page"
		{title}
		description={missing
			? 'This address does not point to a TaxMate page. Open the workspace to continue.'
			: 'Return to the workspace and open the page again.'}
		backHref={resolve('/')}
		backLabel="Back to workspace"
		announce={false}
	/>
</Page>

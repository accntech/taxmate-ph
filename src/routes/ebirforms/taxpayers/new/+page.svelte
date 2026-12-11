<script lang="ts">
	import { page } from '$app/state';
	import TaxpayerProfileEditor from '#lib/ebirforms/taxpayer-profile-editor.svelte';
</script>

<TaxpayerProfileEditor fromTinLibrary={page.url.searchParams.get('from') === 'tin-library'} />

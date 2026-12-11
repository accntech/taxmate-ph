<script lang="ts">
  import { page } from '$app/state';
  import VatTaxpayerEditor from '#lib/vat-relief/vat-taxpayer-editor.svelte';
</script>

{#key page.params.id}
  <VatTaxpayerEditor profileId={page.params.id} />
{/key}

<script lang="ts">
  import { invalidate } from '$app/navigation';
  import TaxpayerProfileEditor from '#lib/ebirforms/taxpayer-profile-editor.svelte';
  import { vatDirectoryData } from '#lib/vat-relief/routes.ts';

  function refreshDirectory() {
    return invalidate(vatDirectoryData);
  }
</script>

<TaxpayerProfileEditor vatRelief onSaved={refreshDirectory} />

<script lang="ts">
  import { resolve } from '$app/paths';
  import { Button, ButtonLink, Dialog } from '#lib/components/ui/index.ts';
  import type { QapDraftPlan } from './lib/qap-drafts';

  let { plans, failed, busy, onsync }: {
    plans: QapDraftPlan[];
    failed: boolean;
    busy: boolean;
    onsync: (approved?: QapDraftPlan['code']) => Promise<void>;
  } = $props();

  let confirming = $state<QapDraftPlan>();
  let open = $state(false);

  function amend(plan: QapDraftPlan) {
    confirming = plan;
    open = true;
  }
</script>

<section aria-label="Linked returns">
  <h3>Linked returns</h3>
  <div class="links">
    {#each plans as plan (plan.code)}
      {@const record = plan.record}
      <div class="return">
        {#if record}
          {@const path = resolve('/ebirforms/taxpayers/[id]/forms/[formCode]', { id: record.taxpayerId, formCode: record.formCode })}
          <ButtonLink variant="secondary" size="sm" href={path + '?' + new URLSearchParams({ return: record.id })}>
            {plan.label} · {record.status}
          </ButtonLink>
        {:else}
          <strong>{plan.label}</strong>
        {/if}
        {#if plan.warning}<p role="status">{plan.warning}</p>{/if}
        {#if plan.confirm}
          <Button variant="secondary" size="sm" disabled={busy} onclick={() => amend(plan)}>Create amended draft</Button>
        {/if}
      </div>
    {/each}
  </div>
  {#if failed}<p role="status">Draft sync is unavailable. Check your saved returns and retry.</p>{/if}
  {#if failed || plans.some(plan => plan.change || (plan.warning && !plan.confirm))}
    <Button variant="secondary" size="sm" disabled={busy} onclick={() => onsync()}>Sync drafts</Button>
  {/if}
</section>

<Dialog bind:open title="Create amended draft?" hideCloseButton
  description={confirming?.label + ' has already been filed. Create a separate draft from the active QAP records? Review previous payments before filing.'}>
  {#snippet footer()}
    <Button variant="secondary" onclick={() => open = false}>Cancel</Button>
    <Button disabled={busy} onclick={() => { open = false; void onsync(confirming?.code); }}>Create amended draft</Button>
  {/snippet}
</Dialog>

<style>
  section {
    display: grid;
    width: 100%;
    gap: .625rem;
    justify-items: start;
    border-block-start: 1px solid var(--border-soft);
    padding-block-start: .875rem;
    font-size: .875rem;
  }
  .links { display: flex; flex-wrap: wrap; gap: .75rem; }
  .return { display: grid; justify-items: start; align-content: start; gap: .5rem; }
  p { color: var(--fg-muted); margin: 0; max-width: 48ch; line-height: 1.5; }
</style>

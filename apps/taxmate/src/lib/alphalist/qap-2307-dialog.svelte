<script lang="ts">
  import AddCircle from '@solar-icons/svelte/linear/add-circle';
  import { Button, Dialog } from '#lib/components/ui/index.ts';
  import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import MonthYearInput from '#lib/components/ui/month-year-input/month-year-input.svelte';
  import type { Filing } from './lib/domain';
  import { qapFor2307 } from './lib/certificate-options';

  let { agent, filings, disabled, oncontinue }: {
    agent: { id: string; name: string; tin: string };
    filings: Filing[];
    disabled: boolean;
    oncontinue: (agentId: string, period: string) => Promise<void>;
  } = $props();

  let open = $state(false);
  let paymentMonth = $state('');
  let error = $state('');

  function start() {
    const today = new Date();
    paymentMonth = String(today.getMonth() + 1).padStart(2, '0') + '/' + today.getFullYear();
    error = '';
    open = true;
  }

  async function continueToPayee(event: SubmitEvent) {
    event.preventDefault();
    const target = qapFor2307(filings, agent.id, paymentMonth);
    if (!target || target.archived) {
      error = target ? 'Restore the archived QAP for this month before adding a payee.' : 'Enter a valid payment month and year.';
      return;
    }
    try {
      await oncontinue(agent.id, paymentMonth);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }
</script>

<Button onclick={start} {disabled}><AddCircle size={18} aria-hidden="true" />Create Form 2307</Button>
<Dialog bind:open title="Create Form 2307" hideCloseButton
  description="Save a payee in the QAP and download Form 2307. TaxMate syncs eligible 1601-EQ and 0619-E drafts when you save.">
  {#if open}
    <form id="qap-2307" onsubmit={continueToPayee} novalidate>
      {#if error}<ErrorState variant="inline" description={error} />{/if}
      <p><strong data-record-text>{agent.name}</strong> · {agent.tin}</p>
      <MonthYearInput id="qap-month" label="Payment month" required minYear={1900} maxYear={2100}
        value={paymentMonth} onvaluechange={value => { paymentMonth = value; error = ''; }} />
    </form>
  {/if}
  {#snippet footer()}
    <Button variant="secondary" onclick={() => open = false}>Cancel</Button>
    <Button form="qap-2307" type="submit">Continue</Button>
  {/snippet}
</Dialog>

<style>
  form { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr); }
  p { margin: 0; overflow-wrap: anywhere; font-size: .875rem; }
</style>

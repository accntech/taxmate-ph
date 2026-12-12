<script lang="ts">
  import AddCircle from '@solar-icons/svelte/linear/add-circle';
  import { Button, Combobox, Dialog, Label } from '#lib/components/ui/index.ts';
  import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import MonthYearInput from '#lib/components/ui/month-year-input/month-year-input.svelte';
  import type { Filing } from './lib/domain';
  import { qapFor2307 } from './lib/certificate-options';

  let { agents, filings, disabled, oncontinue }: {
    agents: { id: string; name: string; tin: string }[];
    filings: Filing[];
    disabled: boolean;
    oncontinue: (agentId: string, period: string) => Promise<void>;
  } = $props();

  let open = $state(false);
  let agentId = $state('');
  let paymentMonth = $state('');
  let error = $state('');

  function start() {
    const today = new Date();
    paymentMonth = String(today.getMonth() + 1).padStart(2, '0') + '/' + today.getFullYear();
    agentId = agents.length === 1 ? agents[0].id : '';
    error = '';
    open = true;
  }

  async function continueToPayee(event: SubmitEvent) {
    event.preventDefault();
    if (!agents.some(row => row.id === agentId)) {
      error = 'Select a withholding agent.';
      return;
    }
    const target = qapFor2307(filings, agentId, paymentMonth);
    if (!target || target.archived) {
      error = target ? 'Restore the archived QAP for this month before adding a payee.' : 'Enter a valid payment month and year.';
      return;
    }
    try {
      await oncontinue(agentId, paymentMonth);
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
      {#if agents.length === 1}
        <p><strong data-record-text>{agents[0].name}</strong> · {agents[0].tin}</p>
      {:else}
        <div class="agent-picker">
          <Label for="qap-agent">Withholding agent</Label>
          <Combobox id="qap-agent" value={agentId || null} placeholder="Choose withholding agent"
            options={agents.map(row => ({ value: row.id, label: row.name, secondary: row.tin }))}
            searchPlaceholder="Search name or TIN" monospace="secondary" wrapOptions
            onValueChange={value => { agentId = typeof value === 'string' ? value : ''; error = ''; }} />
        </div>
      {/if}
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
  form, .agent-picker { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr); }
  .agent-picker { gap: .5rem; }
  p { margin: 0; overflow-wrap: anywhere; font-size: .875rem; }
</style>

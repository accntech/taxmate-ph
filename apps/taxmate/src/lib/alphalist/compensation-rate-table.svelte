<script lang="ts">
  import { Button } from '#lib/components/ui/index.ts';
  import { compensationTaxSchedule, compensationTaxSchedules } from './lib/payroll';

  let { year, taxableCompensation }: { year: number; taxableCompensation?: string } = $props();

  const filingPeriod = $derived(compensationTaxSchedule(year));
  let selectedFrom = $state<number>();
  const selected = $derived(compensationTaxSchedules.find(({ from }) => from === selectedFrom)
    ?? filingPeriod ?? compensationTaxSchedules[compensationTaxSchedules.length - 1]);
  const taxable = $derived(taxableCompensation?.trim() ? Number(taxableCompensation) : undefined);
  const applicableIndex = $derived(
    selected === filingPeriod && taxable !== undefined
      ? selected.brackets.findIndex((_, index) => {
        const next = selected.brackets[index + 1];
        return !next || taxable <= next.threshold;
      })
      : -1
  );
  const pesos = new Intl.NumberFormat('en-PH', {
    style: 'currency', currency: 'PHP', maximumFractionDigits: 0,
  });
  const periodLabel = ({ from, through }: { from: number; through?: number }) =>
    through ? `${from}–${through}` : `${from} onward`;
</script>

<div class="rate-reference">
  {#if filingPeriod}
    <p class="filing-period">Filing year <strong>{year}</strong> uses {periodLabel(filingPeriod)} rates.</p>
  {/if}

  <div class="rate-periods" role="group" aria-label="Rate periods">
    {#each compensationTaxSchedules as period (period.from)}
      <Button class="period-option" size="sm" variant={selected === period ? 'primary' : 'secondary'}
        aria-pressed={selected === period} onclick={() => { selectedFrom = period.from; }}>
        {periodLabel(period)}
      </Button>
    {/each}
  </div>

  <table aria-label={`Graduated tax rates for ${periodLabel(selected)}`}>
    <colgroup><col class="band-column" /><col class="base-column" /><col class="rate-column" /></colgroup>
    <thead>
      <tr><th scope="col">Taxable compensation</th><th scope="col">Base tax</th><th scope="col">Rate on excess</th></tr>
    </thead>
    <tbody>
      {#each selected.brackets as row, index (row.threshold)}
        {@const upper = selected.brackets[index + 1]?.threshold}
        {@const applies = index === applicableIndex}
        <tr aria-current={applies ? 'true' : undefined} class={{ applicable: applies }}>
          <th scope="row">
            {#if row.threshold === 0 && upper !== undefined}
              Up to {pesos.format(upper)}
            {:else}
              <span>Over {pesos.format(row.threshold)}</span>
              {#if upper !== undefined}<span class="upper">up to {pesos.format(upper)}</span>{/if}
            {/if}
            {#if applies}<span class="applicable-note">Applies to this record</span>{/if}
          </th>
          <td>{pesos.format(row.base)}</td>
          <td>{row.rate}%</td>
        </tr>
      {/each}
    </tbody>
  </table>

  <div class="rate-notes">
    <p><strong>Tax due</strong> = base tax + rate × amount above the lower limit.</p>
    <a href={selected.sourceUrl} target="_blank" rel="noreferrer">{selected.source}</a>
  </div>
</div>

<style>
  .rate-reference {
    container-type: inline-size;
    display: grid;
    gap: .75rem;
    min-width: 0;
    font-size: .8125rem;
  }
  .filing-period, .rate-notes p { margin: 0; color: var(--fg-muted); }
  .filing-period strong, .rate-notes strong { color: var(--fg); }
  .rate-periods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .375rem; }
  .rate-periods :global(.period-option) {
    min-inline-size: 0;
    height: auto;
    min-block-size: 2rem;
    padding: .25rem .25rem;
    white-space: normal;
    text-align: center;
    line-height: 1.2;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    border: 1px solid var(--border);
    font-variant-numeric: tabular-nums;
  }
  .band-column { width: 49%; }
  .base-column { width: 30%; }
  .rate-column { width: 21%; }
  :is(th, td) { padding: .375rem .625rem; border-bottom: 1px solid var(--border-soft); text-align: end; }
  th:first-child { text-align: start; }
  thead th { background: var(--paper-section-background, var(--bg-elev-2)); font-weight: 650; }
  tbody th { font-weight: 500; }
  .upper { color: var(--fg-muted); }
  .applicable { background: var(--bg-elev-2); }
  .applicable :is(th, td) { font-weight: 650; }
  .applicable-note { display: block; margin-top: .125rem; color: var(--accent); font-size: .6875rem; }
  .rate-notes { display: grid; gap: .25rem; }
  .rate-notes a { justify-self: start; color: var(--accent); }
  @container (max-width: 24rem) {
    :is(th, td) { padding: .375rem .3125rem; }
    .upper { display: block; }
  }
  @container (max-width: 18rem) {
    table, .rate-periods :global(.period-option) { font-size: .75rem; }
  }
</style>

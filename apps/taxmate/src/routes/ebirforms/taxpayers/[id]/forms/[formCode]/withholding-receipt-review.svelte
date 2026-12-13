<script lang="ts">
  import { ContentSkeleton } from '#lib/components/ui/skeleton/index.ts';
  import { ErrorState } from "#lib/components/ui/error-state/index.ts";
  import { Badge, Button, Dialog } from '#lib/components/ui/index.ts';
  import DisclosureChevron from '#lib/components/ui/disclosure-chevron/disclosure-chevron.svelte';
  import type { AnnualWithholdingQuarterReview } from '#lib/forms/carry-forward/annual-withholding-receipts.ts';

  let { year, load }: {
    year: string;
    load: (quarter: number) => Promise<AnnualWithholdingQuarterReview>;
  } = $props();

  const headingId = $props.id();
  const quarters = [1, 2, 3, 4];
  const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  const date = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
  const dateTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
  const monthYear = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const validYear = $derived(/^[1-9]\d{3}$/.test(year));

  let quarter = $state<number>();
  let dialogOpen = $state(false);
  let dialogVersion = $state(0);
  let review = $state.raw<AnnualWithholdingQuarterReview>();
  let status = $state<'loading' | 'failed' | 'ready'>('loading');
  let requestVersion = 0;

  function filingLabel(id: string, period: string) {
    const code = id === '0619E' ? '0619-E' : '1601-EQ';
    const quarter = /^(\d{4})Q([1-4])$/.exec(period);
    const month = /^(\d{4})-?(0[1-9]|1[0-2])$/.exec(period);
    const label = quarter ? 'Q' + quarter[2] + ' ' + quarter[1]
      : month ? monthYear.format(new Date(month[1] + '-' + month[2] + '-01T00:00:00Z')) : period;
    return 'Form ' + code + ' · ' + label;
  }

  function money(amount: number | undefined) {
    return amount === undefined ? '—' : currency.format(amount);
  }

  export async function openReview(next: number) {
    const version = ++requestVersion;
    if (!dialogOpen) {
      dialogVersion++;
      dialogOpen = true;
    }
    quarter = next;
    review = undefined;
    status = 'loading';
    try {
      const result = await load(next);
      if (version !== requestVersion) return;
      review = result;
      status = 'ready';
    } catch {
      if (version === requestVersion) status = 'failed';
    }
  }

  function closeReview() {
    requestVersion++;
    dialogOpen = false;
  }
</script>

<div class="receipt-review" role="group" aria-labelledby={headingId}>
  <h3 id={headingId}>Schedule 1 receipts</h3>
  {#if validYear}
    <div class="quarter-actions">
      {#each quarters as value (value)}
        <Button size="sm" variant="secondary" aria-label={'Review receipts for Q' + value}
          onclick={() => void openReview(value)}>
          Q{value}
        </Button>
      {/each}
    </div>
  {:else}
    <p>Enter the filing year to review receipts.</p>
  {/if}
</div>

{#key dialogVersion}
<Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) closeReview(); }}
  title={'Review receipts for Q' + (quarter ?? '')}
  description={year ? 'Schedule 1 · Filing year ' + year : 'Schedule 1'} hideCloseButton size="xl">
  {#if status === 'loading'}
    <ContentSkeleton label="Loading recorded receipts…" />
  {:else if status === 'failed'}
    <ErrorState variant="inline" description="TaxMate couldn’t load the receipt history for this quarter." />
    {#if quarter !== undefined}
      <Button variant="secondary" size="sm" onclick={() => { if (quarter !== undefined) void openReview(quarter); }}>Retry</Button>
    {/if}
  {:else if review}
    <div class="review-body">
      <div class="review-summary">
        <Badge tone={review.status === 'reconciled' ? 'success' : 'neutral'}>
          {review.status === 'reconciled' ? 'Recorded tax matches 1601-EQ' : review.status === 'review' ? 'Review needed' : 'Reconciliation unavailable'}
        </Badge>
        <dl class="tax-comparison">
          <div>
            <dt>Filed tax</dt>
            <dd>{money(review.declaredWithholding)}</dd>
          </div>
          <div>
            <dt>Recorded tax</dt>
            <dd>{money(review.recordedPrincipal)}</dd>
          </div>
        </dl>
        <dl class="summary-notes">
          {#if review.difference !== undefined && review.difference !== 0}
            <div>
              <dt>Difference (filed minus recorded)</dt>
              <dd>{money(review.difference)}</dd>
            </div>
          {/if}
          <div>
            <dt>Recorded penalties</dt>
            <dd>{money(review.recordedPenalties)}</dd>
          </div>
        </dl>
        {#if review.issues.length}
          <ul class="review-issues">
            {#each review.issues as issue, index (index)}
              <li>{issue}</li>
            {/each}
          </ul>
        {/if}
      </div>

      {#if review.receipts.length}
        <!-- svelte-ignore a11y_no_redundant_roles (Preserve table semantics in the stacked layout.) -->
        <table class="receipt-ledger" role="table" aria-label="Recorded receipts">
          <!-- svelte-ignore a11y_no_redundant_roles (Preserve table semantics in the stacked layout.) -->
          <thead role="rowgroup">
            <!-- svelte-ignore a11y_no_redundant_roles (Preserve table semantics in the stacked layout.) -->
            <tr role="row">
              <th scope="col" role="columnheader">Source return</th>
              <th scope="col" role="columnheader">Date paid</th>
              <th scope="col" role="columnheader">Reference</th>
              <th scope="col" role="columnheader" class="numeric">Tax paid</th>
              <th scope="col" role="columnheader" class="numeric">Penalties</th>
            </tr>
          </thead>
          <!-- svelte-ignore a11y_no_redundant_roles (Preserve table semantics in the stacked layout.) -->
          <tbody role="rowgroup">
            {#each review.receipts as receipt (receipt.sourceId)}
              {@const source = filingLabel(receipt.formCode, receipt.returnPeriod)}
              {@const filingType = receipt.amended ? 'Amended' : 'Original'}
              <!-- svelte-ignore a11y_no_redundant_roles (Preserve table semantics in the stacked layout.) -->
              <tr role="row">
                <th scope="row" role="rowheader">
                  <span class="receipt-source">{source}</span>
                  <span class="filing-type">{filingType}</span>
                  <details class="receipt-details">
                    <summary aria-label={'Filing details for ' + source + ', ' + filingType}>
                      <DisclosureChevron />Filing details
                    </summary>
                    <dl>
                      <div>
                        <dt>Date submitted</dt>
                        <dd>{dateTime.format(receipt.submittedAt)} PHT</dd>
                      </div>
                      <div>
                        <dt>Bank / agency</dt>
                        <dd>{receipt.bank || '—'}</dd>
                      </div>
                    </dl>
                  </details>
                </th>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">Date paid</span>
                  {date.format(new Date(receipt.paidOn + 'T00:00:00+08:00'))}
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">Reference</span>
                  {receipt.reference || '—'}
                </td>
                <td role="cell" class="numeric">
                  <span class="mobile-label" aria-hidden="true">Tax paid</span>
                  {money(receipt.principal)}
                </td>
                <td role="cell" class="numeric">
                  <span class="mobile-label" aria-hidden="true">Penalties</span>
                  {#if receipt.penalties}
                    {money(receipt.penalties)}
                  {:else}
                    <span class="zero-penalty" aria-hidden="true">—</span>
                    <span class="zero-penalty-label">₱0.00</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="receipt-empty">No receipts recorded for this quarter.</p>
      {/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button variant="secondary" onclick={closeReview}>Close</Button>
  {/snippet}
</Dialog>
{/key}

<style>
  .receipt-review {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .5rem .75rem;
    padding-block: .5rem;
    min-width: 0;
  }
  .receipt-review h3 { margin: 0; font: 600 .875rem/1.4 var(--font-sans); }
  .receipt-review p { margin: 0; color: var(--fg-muted); font-size: .8rem; }
  .quarter-actions { display: flex; flex-wrap: wrap; gap: .375rem; }
  .review-body { display: grid; gap: 1rem; min-width: 0; container-type: inline-size; }
  .review-summary { display: grid; gap: .625rem; justify-items: start; }
  .tax-comparison {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    width: min(100%, 24rem);
    margin: 0;
  }
  .tax-comparison dt { font-size: .8rem; color: var(--fg-muted); }
  .tax-comparison dd {
    margin: .125rem 0 0;
    font-size: 1rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .summary-notes { display: grid; gap: .25rem; margin: 0; font-size: .8rem; }
  .summary-notes div { display: flex; flex-wrap: wrap; gap: .125rem .5rem; }
  .summary-notes dt { color: var(--fg-muted); }
  .summary-notes dd { margin: 0; font-variant-numeric: tabular-nums; }
  .review-issues { margin: 0; padding-inline-start: 1.15rem; color: var(--fg-muted); font-size: .875rem; }
  .receipt-ledger { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: .875rem; }
  .receipt-ledger thead th { color: var(--fg-muted); font-size: .8rem; font-weight: 500; }
  .receipt-ledger th, .receipt-ledger td {
    padding: .5rem .5rem .5rem 0;
    text-align: start;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .receipt-ledger tr > :last-child { padding-inline-end: 0; }
  .receipt-ledger tbody tr { border-block-start: 1px solid var(--border-soft); }
  .receipt-ledger thead th:first-child { width: 30%; }
  .receipt-ledger thead th:nth-child(2) { width: 17%; }
  .receipt-ledger thead th:nth-child(3) { width: 23%; }
  .receipt-ledger .numeric { text-align: end; font-variant-numeric: tabular-nums; }
  .receipt-source { display: block; font-weight: 600; }
  .filing-type, .receipt-details, .zero-penalty { color: var(--fg-muted); }
  .zero-penalty-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .filing-type, .receipt-details { font-size: .8rem; font-weight: 400; }
  .receipt-details { display: inline-block; max-width: 100%; margin-inline-start: .375rem; }
  .receipt-details[open] { display: block; margin-inline-start: 0; }
  .receipt-details summary { color: var(--accent); cursor: pointer; width: fit-content; }
  .receipt-details summary:hover { text-decoration: underline; }
  .receipt-details summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .receipt-details dl { display: grid; gap: .25rem; margin: .375rem 0 0; }
  .receipt-details dd { margin: .125rem 0 0; color: var(--fg); }
  .mobile-label { display: none; }
  .receipt-empty { margin: 0; color: var(--fg-muted); font-size: .875rem; }
  @container (max-width: 32rem) {
    .receipt-ledger, .receipt-ledger tbody { display: block; }
    .receipt-ledger thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .receipt-ledger tbody tr {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: .375rem .75rem;
      padding-block: .625rem;
    }
    .receipt-ledger tbody :is(th, td) { padding: 0; }
    .receipt-ledger tbody .numeric { text-align: start; }
    .receipt-ledger tbody th { grid-column: 1 / -1; }
    .mobile-label { display: block; color: var(--fg-muted); font-size: .8rem; }
  }
</style>

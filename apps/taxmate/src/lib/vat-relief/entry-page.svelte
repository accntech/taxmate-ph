<script lang="ts">
	import { ErrorState } from '#lib/components/ui/error-state/index.ts';
  import { onMount, tick, untrack } from 'svelte';
  import { Button, CurrencyInput, DateInput, Dialog, Input, TinInput } from '#lib/components/ui/index.ts';
  import { commitCurrencyInput } from '#lib/components/ui/currency-input/currency.ts';
  import Icon from '#lib/components/ui/icon/icon.svelte';
  import { glyphs } from '#lib/components/ui/icons.ts';
  import { getTinDigits } from '#lib/components/ui/tin-input/tin.ts';
  import { tinKey } from '#lib/profiles/tin-library.ts';
  import { settings } from '#lib/settings.svelte.ts';
  import CounterpartyCommand from './counterparty-command.svelte';
  import { relatedVatAmount } from './relief';
  import type { Counterparty, ListingDetail, ListingEntry, ListingField, ListingKind } from './listing-view';

  type EntrySection = { label: string; fields: string[]; note?: string };
  const personalName = ['last', 'first', 'middle'];
  const counterparty = ['tin', 'registered', ...personalName];
  const address = { label: 'Address', fields: ['address1', 'address2'] };
  const netOfVat = 'Enter amounts excluding VAT.';
  const sectionsByKind: Record<ListingKind, EntrySection[]> = {
    S: [
      { label: 'Customer details', fields: counterparty },
      address,
      { label: 'Sales amounts', fields: ['taxable', 'exempt', 'zero', 'vat'], note: netOfVat },
    ],
    P: [
      { label: 'Supplier details', fields: counterparty },
      address,
      { label: 'Purchase amounts', fields: ['services', 'capital', 'goods', 'exempt', 'zero', 'vat'], note: netOfVat },
    ],
    I: [
      { label: 'Import details', fields: ['entry', 'registered', 'country', 'assessment', 'imported'] },
      { label: 'Import amounts', fields: ['dutiable', 'charges', 'exempt', 'taxable'] },
      { label: 'VAT payment', fields: ['receipt', 'paid', 'vat'] },
    ],
    V: [
      { label: 'Service provider', fields: ['registered', ...personalName, 'country'] },
      { label: 'Service details', fields: ['nature', 'from', 'to', 'taxable'] },
      { label: 'VAT remittance', fields: ['receipt', 'paid', 'vat'] },
    ],
  };

  let { listing, entry, oncancel, onsave }: {
    listing: ListingDetail;
    entry?: ListingEntry;
    oncancel: () => void;
    onsave: (values: Record<string, string>) => Promise<void>;
  } = $props();

  const title = $derived(`${entry ? 'Edit' : 'Add'} ${listing.singular}`);
  const titleId = $props.id();
  const partyHeadingId = `${titleId}-counterparty`;
  const fields = $derived(new Map(listing.fields.map(field => [field.key, field])));
  const usesTinLibrary = $derived(listing.kind === 'S' || listing.kind === 'P');
  const partyLabel = $derived(listing.kind === 'P' ? 'supplier' : 'customer');
  const searchTitle = $derived(`Search ${partyLabel}s`);
  const vatRate = $derived(settings.prefs.vatReliefRate);
  const vatHelp = $derived(listing.kind !== 'S'
    ? 'Calculated from taxable amounts. You can enter the actual VAT.'
    : Number(vatRate) === 0
      ? 'A 0% rate cannot calculate VATable sales from Output VAT.'
      : 'Edit either VATable sales or Output VAT to update the other.');
  let searchOpen = $state(false);
  let heading: HTMLHeadingElement;
  let errorTarget = $state<HTMLDivElement>();
  const initialValues: Record<string, string> = untrack(() => entry
    ? { ...Object.fromEntries(listing.fields.map(({ key }) => [key, entry[key] ?? ''])), branch: entry.branch ?? '' }
    : {});
  let values = $state<Record<string, string>>({ ...initialValues });
  let error = $state('');
  let saving = $state(false);
  let tinAtFocus = '';

  onMount(() => heading.focus());

  export function hasEdits() {
    return Object.entries(values).some(([key, value]) => value !== (initialValues[key] ?? ''));
  }

  export function isSaving() {
    return saving;
  }

  function update(key: string, value: string) {
    if ((values[key] ?? '') === value) return;
    values[key] = value;
    error = '';
  }

  function updateAmount(key: string, text: string) {
    update(key, commitCurrencyInput(text, 2, true));
    const related = relatedVatAmount(listing.kind, key, values, vatRate);
    if (related) values[related.key] = related.value;
  }

  function updateTin(text: string) {
    const digits = getTinDigits(text);
    update('tin', digits.slice(0, 9));
    update('branch', digits.slice(9));
  }

  async function showError(cause: unknown) {
    error = cause instanceof Error ? cause.message : String(cause);
    await tick();
    errorTarget?.focus({ preventScroll: true });
    errorTarget?.scrollIntoView({ block: 'center' });
  }

  function fillCounterparty(party: Counterparty) {
    values = { ...values, ...party.fields };
    error = '';
    searchOpen = false;
  }

  function lookupCounterparty(text: string) {
    const digits = getTinDigits(text);
    if (digits === tinAtFocus) return;

    const tin = digits.slice(0, 9);
    const branch = digits.slice(9);
    if (tin.length !== 9 || (branch && branch.length < 3)) return;

    const matches = branch
      ? listing.counterparties.filter(party => party.id === tinKey(tin, branch))
      : listing.counterparties.filter(party => party.fields.tin === tin);
    if (matches.length === 1) fillCounterparty(matches[0]);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (saving) return;
    saving = true;
    error = '';
    try {
      await onsave({ ...values });
    } catch (cause) {
      await showError(cause);
    } finally {
      saving = false;
    }
  }
</script>

{#snippet entryField(field: ListingField)}
  {@const value = values[field.key] ?? ''}
  {@const id = `${titleId}-${field.key}`}
  {#if field.type === 'amount'}
    <CurrencyInput
      {id}
      name={field.key}
      label={field.label}
      {value}
      allowNegative
      placeholder="0.00"
      help={field.key === 'vat' ? vatHelp : undefined}
      error={/^-?\d+\.\d{3,}$/.test(value) ? 'Use up to two decimal places.' : undefined}
      oninput={event => updateAmount(field.key, event.currentTarget.value)}
    />
  {:else if field.type === 'date'}
    <DateInput
      {id}
      segmentIds={{ month: id, day: `${id}-day`, year: `${id}-year` }}
      label={field.label}
      {value}
      disabled={saving}
      onchange={next => update(field.key, next)}
    />
  {:else if field.type === 'tin'}
    <TinInput
      {id}
      name={field.key}
      label="TIN / branch"
      value={value + (values.branch ?? '')}
      help="Use the 9-digit TIN followed by its 5-digit branch code."
      onchange={updateTin}
      onfocus={(event) => { tinAtFocus = getTinDigits(event.currentTarget.value); }}
      onblur={(event) => lookupCounterparty(event.currentTarget.value)}
    />
  {:else}
    <Input
      {id}
      name={field.key}
      label={field.label}
      {value}
      maxlength={field.max}
      oninput={event => update(field.key, event.currentTarget.value)}
    />
  {/if}
{/snippet}

<div class="vat-entry-page">
  <div class="back">
    <Button variant="ghost" size="sm" disabled={saving} onclick={oncancel}>
      <span aria-hidden="true">←</span> Back to listing
    </Button>
  </div>

  <form aria-labelledby={titleId} aria-busy={saving} novalidate onsubmit={submit}>
    <header>
      <h1 id={titleId} tabindex="-1" bind:this={heading}>{title}</h1>
      <p class="entry-context">
        <span>{listing.taxpayer.name}</span>
        <span class="font-mono">{listing.taxpayer.identifier}</span>
        <span>{listing.month}</span>
      </p>
    </header>

    <div class="editor-fields">
      {#each sectionsByKind[listing.kind] as section, index (section.label)}
        {@const isPartySection = index === 0 && usesTinLibrary}
        <fieldset class:party-section={isPartySection} aria-labelledby={isPartySection ? partyHeadingId : undefined} disabled={saving}>
          {#if isPartySection}
            <div class="party-heading">
              <h2 id={partyHeadingId}>{section.label}</h2>
              <Button variant="secondary" size="sm" aria-haspopup="dialog" onclick={event => {
                event.currentTarget.focus({ preventScroll: true });
                searchOpen = true;
              }}>
                <span class="search-icon" aria-hidden="true"><Icon icon={glyphs.search} /></span>
                {searchTitle}
              </Button>
            </div>
          {:else}
            <legend>{section.label}</legend>
          {/if}
          {#if section.note}
            <p class="section-note">{section.note}</p>
          {/if}
          <div class="field-grid">
            {#each section.fields as key (key)}
              {@const field = fields.get(key)}
              {#if field}
                <div class={[
                  'entry-field',
                  {
                    'field-wide': section === address || key === 'nature' || (key === 'registered' && listing.kind === 'V'),
                    'tin-field': key === 'tin',
                    'counterparty-name': key === 'registered' && (listing.kind === 'S' || listing.kind === 'P'),
                    'personal-name': personalName.includes(key),
                  },
                ]}>
                  {@render entryField(field)}
                </div>
              {/if}
            {/each}
          </div>
        </fieldset>
      {/each}
    </div>

    {#if error}
      <ErrorState variant="inline" description={error} class="entry-error" bind:element={errorTarget} />
    {/if}
    <footer role="group" aria-label="Entry actions">
      <Button type="submit" disabled={saving}>{saving ? 'Saving…' : entry ? 'Update entry' : 'Add entry'}</Button>
      <Button variant="secondary" disabled={saving} onclick={oncancel}>Cancel</Button>
    </footer>
  </form>
</div>

{#if usesTinLibrary}
  <Dialog bind:open={searchOpen} layout="command" size="2xl" hideCloseButton title={searchTitle}>
    {#if searchOpen}
      <CounterpartyCommand counterparties={listing.counterparties} {partyLabel} onselect={fillCounterparty} oncancel={() => searchOpen = false} />
    {/if}
  </Dialog>
{/if}

<style>
  .vat-entry-page {
    width: 100%;
    max-width: 56rem;
    margin-inline: auto;
    display: grid;
    gap: .5rem;
  }
  .back { justify-self: start; }
  form {
    container-type: inline-size;
    min-width: 0;
    overflow: clip;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-panel);
    background: var(--bg-elev);
  }
  header {
    padding: 1rem;
    border-bottom: 1px solid var(--border-soft);
  }
  h1 {
    width: fit-content;
    font-family: var(--font-serif);
    font-size: 1.5rem;
    font-weight: 650;
    line-height: 1.25;
  }
  .entry-context {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: .125rem .75rem;
    margin-top: .375rem;
    color: var(--fg-muted);
    font-size: .8125rem;
    overflow-wrap: anywhere;
  }
  .entry-context span:first-child { font-weight: 600; color: var(--fg); }
  fieldset { min-width: 0; margin: 0; padding: 1rem; border: 0; }
  fieldset + fieldset { border-top: 1px solid var(--border-soft); }
  fieldset.party-section { padding: 0; }
  .party-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .5rem 1rem;
    padding: .75rem 1rem;
    border-bottom: 1px solid var(--border-soft);
    background: color-mix(in oklch, var(--accent-soft) 75%, var(--bg-elev));
  }
  .party-heading h2 {
    font-size: 1rem;
    font-weight: 650;
    line-height: 1.25;
  }
  .party-section .field-grid { padding: 1rem; }
  legend {
    float: left;
    width: 100%;
    margin-bottom: .625rem;
    font-size: .875rem;
    font-weight: 600;
  }
  .section-note {
    clear: both;
    margin-bottom: .625rem;
    color: var(--fg-muted);
    font-size: .8125rem;
  }
  .field-grid {
    clear: both;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: var(--form-field-row-gap) var(--form-field-column-gap);
  }
  .entry-field { min-width: 0; }
  .search-icon { display: inline-flex; flex: none; width: 1rem; height: 1rem; }
  .editor-fields :global(input),
  .editor-fields :global(button) { scroll-margin-block: 4rem; }
  form :global(.entry-error) { margin: 0 1rem 0.75rem; }
  footer {
    position: sticky;
    bottom: 0;
    z-index: 10;
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
    padding: .75rem 1rem;
    border-top: 1px solid var(--border-soft);
    background: var(--bg-elev);
  }
  @media (width < 48rem) {
    :global(html:not([data-tauri-platform])) .vat-entry-page {
      .back { display: none; }
      .party-heading { display: grid; justify-items: start; }
      .field-grid { grid-template-columns: minmax(0, 1fr); }
      .field-grid > .entry-field { grid-column: 1 / -1; }
      .editor-fields :global(input), .editor-fields :global(button) {
        scroll-margin-block-start: var(--app-shell-top, 4rem);
        scroll-margin-block-end: 5rem;
      }
      footer {
        bottom: var(--mobile-nav-height, 0px);
        padding-block-end: max(.75rem, env(safe-area-inset-bottom));
      }
    }
  }

  @container (min-width: 32rem) {
    header, fieldset, footer, .party-heading, .party-section .field-grid { padding-inline: 1.25rem; }
    .field-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .entry-field { grid-column: span 3; }
    .field-wide { grid-column: 1 / -1; }
    .personal-name { grid-column: span 2; }
    .tin-field { grid-column: span 2; }
    .counterparty-name { grid-column: span 4; }
  }
</style>

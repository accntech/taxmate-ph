<script lang="ts">
  import { untrack } from 'svelte';
  import { Button, CurrencyInput, DateInput, Dialog, Input, Select, TinInput, Tooltip } from '#lib/components/ui/index.ts';
  import Icon from '#lib/components/ui/icon/icon.svelte';
  import DisclosureChevron from '#lib/components/ui/disclosure-chevron/disclosure-chevron.svelte';
  import { glyphs } from '#lib/components/ui/icons.ts';
  import { formatTinValue, getTinDigits } from '#lib/components/ui/tin-input/tin.ts';
  import CounterpartyCommand from '#lib/vat-relief/counterparty-command.svelte';
  import type { Counterparty } from '#lib/vat-relief/listing-view.ts';
  import { cents, currency, displayName, type Field, type Form, type Workspace } from './lib/domain';
  import {
    compensationEntrySections,
    type CompensationEntryField, type CompensationEntryGroup, type CompensationEntrySection,
  } from './lib/compensation-entry-layout';
  import './record-paper.css';
  import {
    calculateCompensationTotals,
    compensationComputedKeys,
    compensationTaxSchedule,
  } from './lib/payroll';
  import CompensationRateTable from './compensation-rate-table.svelte';

  let {
    form,
    year,
    recipients,
    schedule = $bindable(),
    values = $bindable(),
    errors = $bindable(),
  }: {
    form: Form;
    year: number;
    recipients: Workspace['recipients'];
    schedule: string;
    values: Record<string, string>;
    errors: Record<string, string>;
  } = $props();

  const uid = $props.id();
  const originalValues = untrack(() => ({ ...values }));
  const firstDay = $derived(`${year}-01-01`);
  const lastDay = $derived(`${year}-12-31`);
  const fields = $derived(form.schedules.find((item) => item.id === schedule)?.fields ?? []);
  const sections = $derived(compensationEntrySections(schedule, fields, year));
  const taxSchedule = $derived(compensationTaxSchedule(year));
  const calculated = $derived.by(() => {
    if (!taxSchedule) return values;
    try {
      return calculateCompensationTotals(values, schedule, year);
    } catch {
      return null;
    }
  });
  const employees = $derived(recipients.filter(({ values }) =>
    values.last_name || values.first_name || values.middle_name
  ).map(({ id, values }): Counterparty => ({
    id,
    label: displayName(values),
    identifier: formatTinValue(values.tin + values.branch_code.padStart(5, '0')),
    fields: { last: values.last_name, first: values.first_name, middle: values.middle_name },
  })));

  // BIR RMC 15-2025, Annex A, lists these codes for transmission.
  const codeOptions: Record<string, { value: string; label: string }[]> = {
    employment_status: [
      { value: 'R', label: 'Regular (R)' },
      { value: 'C', label: 'Casual (C)' },
      { value: 'CP', label: 'Contractual or project-based (CP)' },
      { value: 'S', label: 'Seasonal (S)' },
      { value: 'P', label: 'Probationary (P)' },
      { value: 'AL', label: 'Apprentice or learner (AL)' },
    ],
    reason_separation: [
      { value: 'NA', label: 'Not applicable' },
      { value: 'T', label: 'Terminated or resigned' },
      { value: 'TR', label: 'Transferred' },
      { value: 'R', label: 'Retired' },
      { value: 'D', label: 'Death' },
    ],
    subs_filing: [
      { value: 'Y', label: 'Yes' },
      { value: 'N', label: 'No' },
    ],
  };

  let searchOpen = $state(false);
  let ratesOpen = $state(false);
  let tinAtFocus = '';
  let sheet = $state.raw<HTMLDivElement>();
  const hasCompensation = $derived(
    !!(values.net_taxable_comp_income?.trim() || values.tax_due?.trim()) ||
      sections.some(({ groups }) => groups.some(({ id, fields }) =>
        (id === 'taxable' || id === 'exempt' || id === 'wage-basis' || id === 'employer-totals') &&
        fields.some(({ key }) => (id !== 'wage-basis' || key === 'nontax_basic_sal') && values[key]?.trim())
      ))
  );
  const taxState = $derived(calculated && taxSchedule && !hasCompensation ? 'Awaiting compensation' : '');

  function focusAndReveal(element: HTMLElement | undefined) {
    if (!element) return false;
    for (let panel = element.closest('details'); panel; panel = panel.parentElement?.closest('details') ?? null) {
      panel.open = true;
    }
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'center' });
    return true;
  }

  export function focusFirstError() {
    const row = Array.from(sheet?.querySelectorAll<HTMLElement>('[data-compensation-field]') ?? [])
      .find(({ dataset }) => fieldError(dataset.compensationField!));
    return focusAndReveal(row?.querySelector<HTMLElement>('input, [role="combobox"], output[tabindex]') ?? undefined);
  }

  function fieldError(key: string) {
    return key === 'tin' ? errors.tin || errors.branch_code : errors[key];
  }

  function update(key: string, next: string) {
    if (values[key] === next) return;
    values[key] = next;
    if (errors[key]) delete errors[key];
    if (next.trim() && (key === 'first_name' || key === 'middle_name')) delete errors.last_name;
  }

  function hasReportedValues(fields: CompensationEntryField[]) {
    return fields.some(({ key }) => originalValues[key]?.trim() && !/^0+(\.0+)?$/.test(originalValues[key]));
  }

  function fillEmployee(employee: Counterparty) {
    const recipient = recipients.find(({ id }) => id === employee.id);
    if (!recipient) return;
    const { tin, branch_code, last_name, first_name, middle_name } = recipient.values;
    values = {
      ...values, tin, branch_code, last_name, first_name, middle_name,
      certificate_address: recipient.values.certificate_address ?? '',
      certificate_birth_date: recipient.values.certificate_birth_date ?? '',
    };
    for (const key of ['tin', 'branch_code', 'last_name', 'first_name', 'middle_name']) {
      if (errors[key]) delete errors[key];
    }
    searchOpen = false;
  }

  function updateTin(text: string) {
    const digits = getTinDigits(text);
    const branch = digits.slice(9);
    update('tin', digits.slice(0, 9));
    update('branch_code', branch.length === 5 && branch.startsWith('0') ? branch.slice(1) : branch);
  }

  function lookupTin(text: string) {
    const digits = getTinDigits(text);
    if (digits === tinAtFocus || digits.length < 9 || (digits.length > 9 && digits.length < 13)) return;
    const matches = employees.filter((employee) => {
      const identifier = getTinDigits(employee.identifier);
      return digits.length === 9
        ? identifier.startsWith(digits)
        : identifier === digits.slice(0, 9) + digits.slice(9).padStart(5, '0');
    });
    if (matches.length === 1) fillEmployee(matches[0]);
  }

  const period = ({ from, through }: { from: number; through?: number }) =>
    through ? `${from}–${through}` : `${from} onward`;

  function calculatedAmount(key: string) {
    if (key === 'tax_due' && taxState) return taxState;
    if (taxState && ['amt_wthld_dec', 'over_wthld', 'actual_amt_wthld'].includes(key)) return '—';
    if (!calculated) return '—';
    const amount = calculated[key] ?? values[key];
    if (!amount) return '—';
    try {
      return currency(cents(amount));
    } catch {
      return '—';
    }
  }
</script>

{#snippet itemLabel(field: CompensationEntryField, label: string)}
  {#if field.reference}<Tooltip floating label="Form 2316 item {field.reference}"><span class="paper-item-number">{field.reference}</span></Tooltip>{/if}
  {label}
{/snippet}

{#snippet recordField(field: CompensationEntryField, asRow: boolean)}
  {@const label = field.label.replace(/^(Present|Previous) employer · /, '')}
  {@const id = `${uid}-${field.key}`}
  {@const value = values[field.key] ?? ''}
  {@const options = codeOptions[field.key]}
  {@const fieldIssue = fieldError(field.key)}
  <div class={[
    asRow ? 'amount-row' : 'editor-cell',
    field.key === 'tin' && 'identity-tin',
    ['tax_due', 'actual_amt_wthld'].includes(field.key) && 'important-total',
  ]} data-compensation-field={field.key}>
    {#if compensationComputedKeys.has(field.key)}
      <span id={id} class="amount-label">{@render itemLabel(field, label)}</span>
      <output tabindex="-1" aria-live="off" aria-labelledby={id}
        data-calculated={field.key} class={{ pending: field.key === 'tax_due' && !!taxState }}>
        {calculatedAmount(field.key)}
      </output>
      {#if fieldIssue}<span class="amount-error">{fieldIssue}</span>{/if}
    {:else if field.key === 'tin'}
      <TinInput {id} name="tin" label="TIN / branch" error={fieldIssue}
        value={(values.tin ?? '') + (values.tin?.length === 9 ? values.branch_code ?? '' : '')}
        onchange={updateTin} onfocus={(event) => { tinAtFocus = getTinDigits(event.currentTarget.value); }}
        onblur={(event) => lookupTin(event.currentTarget.value)} />
    {:else if options}
      <Select {id} {label} {value} error={fieldIssue} wrapLabels onchange={(next) => update(field.key, next)}
        help={field.key === 'subs_filing' ? 'Check single-employer eligibility and verify the withholding before selecting Yes.' : undefined}
        options={value && !options.some((option) => option.value === value)
          ? [...options, { value, label: `Unrecognized saved code (${value})` }]
          : options} />
    {:else if field.type === 'date'}
      <DateInput {id} {label} {value} error={fieldIssue} min={firstDay} max={lastDay}
        onchange={(next) => update(field.key, next)} />
    {:else if field.type === 'amount'}
      <label for={id} class="amount-label">{@render itemLabel(field, label)}</label>
      {#if field.key === 'factor_used'}
        <Input {id} name={field.key} {value} error={fieldIssue} maxlength={field.maxLength}
          inputmode="decimal" oninput={(event) => update(field.key, event.currentTarget.value)} />
      {:else}
        <CurrencyInput {id} name={field.key} aria-label={field.label} placeholder="0.00" {value}
          showFormatError={false} error={fieldIssue}
          onchange={(next) => update(field.key, next)} />
      {/if}
    {:else}
      {#if asRow}<label for={id} class="amount-label">{@render itemLabel(field, label)}</label>{/if}
      <Input {id} name={field.key} label={asRow ? '' : label} {value} error={fieldIssue} maxlength={field.maxLength}
        oninput={(event) => update(field.key, event.currentTarget.value)} />
    {/if}
  </div>
{/snippet}

{#snippet groupFields(group: CompensationEntryGroup)}
  {#each group.fields as field (field.key)}
    {#if field.key !== 'branch_code'}
      {@render recordField(field, field.type === 'amount' || group.id === 'legacy')}
    {/if}
  {/each}
{/snippet}

{#snippet sectionFields(section: CompensationEntrySection)}
  {#if section.description}<p class="editor-note">{section.description}</p>{/if}
  {#each section.groups as group (group.id)}
    {#if group.id === 'exempt'}
      {@const groupHeading = `${uid}-${section.id}-exempt`}
      <details class="exempt-details" aria-labelledby={groupHeading} open={hasReportedValues(group.fields)}>
        <summary id={groupHeading}><DisclosureChevron />{group.title}</summary>
        {@render groupFields(group)}
      </details>
    {:else if ['identity', 'registration', 'period', 'status', 'filing'].includes(group.id)}
      <div class={['editor-grid', group.id === 'identity' && 'employee-identity']}>
        {@render groupFields(group)}
      </div>
    {:else}
      {#if group.title}<h4 class="group-heading">{group.title}</h4>{/if}
      {@render groupFields(group)}
    {/if}
  {/each}
{/snippet}

<div class="paper-sheet record-paper" bind:this={sheet}>
  <div class="schedule-row">
    <Select label="Schedule" wrapLabels bind:value={schedule}
      options={form.schedules.map((item) => ({ value: item.id, label: `${item.id} · ${item.title}` }))} />
  </div>
  {#each sections as section (schedule + section.id)}
    {@const heading = `${uid}-${section.id}`}
    {#if section.collapsed}
      <details class="record-part" aria-labelledby={heading}
        open={section.groups.some((group) => hasReportedValues(group.fields))}>
        <summary class="paper-band" id={heading}><DisclosureChevron />{section.title}</summary>
        {@render sectionFields(section)}
      </details>
    {:else}
      <section class="record-part" aria-labelledby={heading}>
        <div class="paper-band">
          {#if section.id === 'tax-review'}
            <h3 id={heading}>{section.title}</h3>
            <Button variant="secondary" size="sm" aria-haspopup="dialog" onclick={() => { ratesOpen = true; }}>
              Graduated tax rates
            </Button>
          {:else}
            <h3 id={heading}>{section.title}</h3>
            {#if section.id === 'recipient'}
              <Button variant="secondary" size="sm" aria-haspopup="dialog" onclick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                searchOpen = true;
              }}>
                <span aria-hidden="true" class="search-icon"><Icon icon={glyphs.search} /></span>
                Search employees
              </Button>
            {/if}
          {/if}
        </div>
        {#if section.id === 'tax-review'}
          <p class="editor-note">
            {taxSchedule ? `Filing year ${year} · ${period(taxSchedule)} rates` : 'Graduated rates are available from 2010.'}
          </p>
        {/if}
        {@render sectionFields(section)}
      </section>
    {/if}
  {/each}
</div>

<Dialog bind:open={searchOpen} layout="command" size="2xl" hideCloseButton title="Search employees">
  {#if searchOpen}
    <CounterpartyCommand counterparties={employees} partyLabel="employee"
      onselect={fillEmployee} oncancel={() => { searchOpen = false; }} />
  {/if}
</Dialog>

<Dialog bind:open={ratesOpen} size="lg" title="Graduated tax rates">
  {#if ratesOpen}
    <CompensationRateTable {year} taxableCompensation={hasCompensation ? calculated?.net_taxable_comp_income : undefined} />
  {/if}
</Dialog>

<style>
  summary.paper-band { display: list-item; }
  .record-part:not([open]) > summary.paper-band { border-bottom: 0; }
  .editor-grid + .editor-grid { border-top: 1px solid var(--border-soft); }
  .editor-cell { min-width: 0; }
  .identity-tin { grid-column: 1 / -1; }
  .editor-note {
    margin: 0;
    color: var(--fg-muted);
    font-size: var(--form-label-size);
    padding: .625rem .75rem;
    border-bottom: 1px solid var(--border-soft);
  }
  .group-heading, .exempt-details > summary {
    margin: 0;
    padding: .5rem .75rem;
    border-bottom: 1px solid var(--border-soft);
    font-size: .8125rem;
    font-weight: 650;
  }
  summary { cursor: pointer; }
  .exempt-details:not([open]) > summary { color: var(--fg-muted); }
  .amount-label:has(.paper-item-number) { display: grid; grid-template-columns: 1.625rem minmax(0, 1fr); }
  .amount-label:not(:has(.paper-item-number)) { padding-inline-start: 1.625rem; }
  .amount-label .paper-item-number { color: var(--fg-muted); }
  .amount-row output {
    font: 600 .875rem/1.35 var(--font-mono);
    text-align: end;
    overflow-wrap: anywhere;
  }
  .amount-row output.pending { color: var(--fg-muted); font: 500 .8125rem/1.35 var(--font-sans); }
  .amount-error { grid-column: 2; color: var(--danger); }
  @container paper-form (min-width: 33rem) {
    .employee-identity { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .identity-tin { max-inline-size: calc((100% - var(--form-field-column-gap)) / 2); }
  }
  @container paper-form (max-width: 20rem) {
    .amount-label:has(.paper-item-number) { grid-template-columns: 1.125rem minmax(0, 1fr); }
    .amount-label:not(:has(.paper-item-number)) { padding-inline-start: 1.125rem; }
  }
</style>

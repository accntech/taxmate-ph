<script lang="ts">
  import { Button, CurrencyInput, DateInput, Dialog, Input, Select, TinInput } from "#lib/components/ui/index.ts";
  import DisclosureChevron from "#lib/components/ui/disclosure-chevron/disclosure-chevron.svelte";
  import Icon from "#lib/components/ui/icon/icon.svelte";
  import { glyphs } from "#lib/components/ui/icons.ts";
  import { formatTinValue, getTinDigits } from "#lib/components/ui/tin-input/tin.ts";
  import AtcPicker from "#lib/forms/shared/editor/atc-picker.svelte";
  import CounterpartyCommand from "#lib/vat-relief/counterparty-command.svelte";
  import type { Counterparty } from "#lib/vat-relief/listing-view.ts";
  import birLookups from "./lib/bir-lookups.json";
  import { calculatedTax, displayName, type Filing, type Form, type Workspace } from "./lib/domain";
  import { fringeBenefitRate, grossedUpFringeBenefit } from "./lib/fringe-benefits";
  import { withholdingScheduleFields, type EntrySection } from "./lib/payment-entry-layout";
  import { percentageMapAtcs, referenceRate, sawtReferenceRate, vatMapAtcs } from "./lib/reference-rate";
  import "./record-paper.css";

  let {
    form,
    period,
    sections,
    recipients,
    disabled,
    fixedSchedule = false,
    preserveWithholding = false,
    schedule = $bindable(),
    values = $bindable(),
  }: {
    form: Form;
    period: Pick<Filing, "year" | "month">;
    sections: EntrySection[];
    recipients: Workspace["recipients"];
    disabled: boolean;
    fixedSchedule?: boolean;
    preserveWithholding?: boolean;
    schedule: string;
    values: Record<string, string>;
  } = $props();

  const id = $props.id();
  let searchOpen = $state(false);
  const generalAtcs = Object.entries(birLookups.atcs)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([value, label]) => ({ value, label }));
  const isVatMap = $derived(form.id === "1600VT");
  const isPercentageMap = $derived(form.id === "1600PT");
  const mapAtcs = $derived(isVatMap ? vatMapAtcs(period) : percentageMapAtcs(period));
  const atcs = $derived(isVatMap || isPercentageMap
    ? Array.from(new Map(mapAtcs.map(({ code, description }) => [
        code, { value: code, label: mapAtcLabel(description) },
      ])).values()).sort((left, right) => left.value.localeCompare(right.value))
    : generalAtcs);
  const isEstate = $derived(form.id === "1621");
  const partyLabel = $derived(isEstate ? "estate" : form.id === "SAWT" ? "withholding agent" : "payee");
  const searchLabel = $derived(`Search ${partyLabel}s`);
  // BIR RMC 25-2024, Annex A, lists the codes stored in STATUS_CODE.
  const payeeStatuses = [
    { value: "", label: "Not specified" },
    { value: "A", label: "Filipino citizen (A)" },
    { value: "B", label: "Resident alien individual (B)" },
    { value: "C", label: "Non-resident alien engaged in business (C)" },
    { value: "D", label: "Non-resident alien not engaged in business (D)" },
    { value: "E", label: "Domestic corporation (E)" },
    { value: "F", label: "Resident foreign corporation (F)" },
    { value: "G", label: "Non-resident foreign corporation (G)" },
  ];
  const statusOptions = $derived.by(() => {
    const code = values.status_code;
    if (code && !payeeStatuses.some(({ value }) => value === code)) {
      return [...payeeStatuses, { value: code, label: `Unrecognized saved code (${code})` }];
    }
    return payeeStatuses;
  });
  const fields = $derived(form.schedules.find(({ id }) => id === schedule)?.fields ?? []);
  const scheduleDrafts = new Map<string, Record<string, string>>();
  const isFinalWithholding = $derived(form.id === "1601FQ" || form.id === "1604F");
  const isFringe = $derived(fields.some(({ key }) => key === "fringe_benefit"));
  const isExemptFinal = $derived(isFinalWithholding && sections.some(({ id }) => id === "exempt-income"));
  const hasWithholding = $derived(fields.some(({ key }) => key === "tax_rate") && !isExemptFinal);
  const counterparties = $derived(recipients
    .filter(({ values }) => !isEstate || values.registered_name?.trim())
    .filter(({ values }) => !isFringe || values.last_name || values.first_name || values.middle_name)
    .map(({ id, values }): Counterparty => ({
    id,
    label: displayName(values),
    identifier: formatTinValue(values.tin + (values.branch_code ?? "")),
    fields: {
      registered: values.registered_name,
      last: values.last_name,
      first: values.first_name,
      middle: values.middle_name,
    },
  })));

  function selectCounterparty(party: Counterparty) {
    const record = recipients.find(({ id }) => id === party.id);
    if (record) {
      if (isEstate) {
        values.tin = record.values.tin;
        values.branch_code = record.values.branch_code || "0000";
        values.registered_name = record.values.registered_name;
      } else {
        values = { ...values, ...record.values };
      }
    }
    searchOpen = false;
  }

  function selectSchedule(next: string) {
    if (next === schedule) return;
    if (isFinalWithholding) {
      const draft: Record<string, string> = {};
      const keys = form.id === "1601FQ" ? [...withholdingScheduleFields, "status_code"] : withholdingScheduleFields;
      for (const key of keys) {
        if (Object.hasOwn(values, key)) draft[key] = values[key];
        delete values[key];
      }
      scheduleDrafts.set(schedule, draft);
      Object.assign(values, scheduleDrafts.get(next));
    }
    schedule = next;
  }

  function updateAmount(key: string, value: string) {
    if ((values[key] ?? "") === value) return;
    values[key] = value;
    if (isFringe) {
      if (key === "fringe_benefit" || key === "monetary_value") recalculateFringe(key === "fringe_benefit");
    } else if (!isExemptFinal && key !== "actual_amt_wthld" && (hasWithholding || values.tax_rate)) {
      // Keep the taxable draft in sync when income is edited on the exempt schedule.
      recalculateWithholding();
    }
  }

  function mapAtcLabel(label: string) {
    const sentence = label[0].toUpperCase() + label.slice(1).toLowerCase();
    return sentence.replace(/\b(vat|rbe|dsp|wa|tv|109bb)(s?)\b/gi, (_, acronym: string, plural: string) => acronym.toUpperCase() + plural)
      .replace(/\b(?:phils|philippines)\b/gi, "Philippines")
      .replace(/\bsec\. (?=109BB)/, "section ");
  }

  function incomeDescription(label: string, maxLength: number) {
    // DAT accepts only printable ASCII without quotes, commas, or apostrophes.
    const text = label.normalize("NFKD")
      .replace(/\p{M}|["'‘’“”]/gu, "")
      .replace(/,|[^\x20-\x7E]/g, " ")
      .replace(/ +/g, " ")
      .trim();
    if (text.length <= maxLength) return text;

    const payment = text.split(/\s*-\s*if\b/i, 1)[0];
    if (payment.length <= maxLength) return payment;
    const prefix = payment.slice(0, maxLength + 1);
    const boundary = prefix.lastIndexOf(" ");
    return prefix.slice(0, boundary > 0 ? boundary : maxLength).replace(/[ ,;:-]+$/, "");
  }

  function selectAtc(code: string) {
    const previous = values.atc_code ?? "";
    const changed = previous !== code;
    values.atc_code = code;
    const nature = fields.find(({ key }) => key === "nature_income");
    if (nature) {
      const option = atcs.find(({ value }) => value === code);
      if (option) {
        let description = option.label;
        if (isVatMap) {
          description = mapAtcLabel(description.replace(/^(?:final withholding VAT on (?:payments for )?|VAT withholding on |VAT on )/i, ""));
        } else if (isPercentageMap) {
          const detail = description.split(" (on ")[1];
          if (detail) description = mapAtcLabel(detail.replace(/\)$/, ""));
        }
        values.nature_income = incomeDescription(description, nature.maxLength);
      } else if (changed) {
        values.nature_income = "";
      }
    }

    if (isFringe) {
      if (fringeBenefitRate(code, period.year)) recalculateFringe(!!values.fringe_benefit);
      else if (changed && fringeBenefitRate(previous, period.year)) {
        values.monetary_value = "";
        values.actual_amt_wthld = "";
      }
      return;
    }
    if (isExemptFinal) return;

    if (!hasWithholding) {
      if (changed) {
        delete values.tax_rate;
        delete values.actual_amt_wthld;
      }
      return;
    }

    const rate = form.id === "SAWT"
      ? sawtReferenceRate(code, period)
      : referenceRate(form.id, schedule, code, period);
    if (!changed && rate === undefined) return;
    values.tax_rate = rate ?? "";
    recalculateWithholding();
  }

  function recalculateWithholding() {
    if (preserveWithholding) return;
    const { income_payment: income, tax_rate: rate } = values;
    try {
      values.actual_amt_wthld = income && rate ? calculatedTax(income, rate) : "";
    } catch {
      // An unfinished amount or rate has no calculated withholding yet.
      values.actual_amt_wthld = "";
    }
  }

  function recalculateFringe(fromBenefit: boolean) {
    const rate = fringeBenefitRate(values.atc_code ?? "", period.year);
    if (!rate) return;
    try {
      if (fromBenefit) {
        const benefit = values.fringe_benefit;
        values.monetary_value = benefit ? grossedUpFringeBenefit(benefit, rate) : "";
      }
      const gross = values.monetary_value;
      values.actual_amt_wthld = gross ? calculatedTax(gross, rate) : "";
    } catch {
      if (fromBenefit) values.monetary_value = "";
      values.actual_amt_wthld = "";
    }
  }

  function updateTin(text: string) {
    const digits = getTinDigits(text);
    values.tin = digits.slice(0, 9);
    values.branch_code = digits.slice(9);
  }

  function completeBranch() {
    if (values.tin?.length !== 9) return;
    const branch = values.branch_code;
    if (!branch) values.branch_code = "0000";
    else if (branch.length === 5 && branch.startsWith("0")) values.branch_code = branch.slice(1);
  }
</script>

{#snippet sectionFields(section: EntrySection)}
  {#if section.description}<p class="section-description">{section.description}</p>{/if}
  {#each section.groups as group (group.fields[0].key)}
    {#if group.fields.some((field) => field.type !== "amount")}
      {@const identity = section.id === "recipient"}
      <div class={["editor-grid", {
        "recipient-fields": identity,
        "individual-recipient": identity && !group.fields.some(({ key }) => key === "registered_name"),
      }]}>
        {#each group.fields as field (field.key)}
          {@const value = values[field.key] ?? ""}
          {@const controlId = `${id}-${field.key}`}
          {#if field.key === "tin"}
            <div class="recipient-tin">
              <TinInput id={controlId} name="tin" label="TIN / branch" placeholder="000-000-000-0000"
                value={value + (value.length === 9 ? values.branch_code ?? "" : "")}
                onchange={updateTin} onblur={completeBranch}
                onkeydown={(event) => { if (event.key === "Enter") completeBranch(); }} />
            </div>
          {:else if field.key === "atc_code"}
            <AtcPicker id={controlId} {value} formCode={form.id} category="" fieldOptions={atcs}
              {disabled} useFieldOptionsOnly={isVatMap || isPercentageMap || form.id === "1601EQ" || form.id === "1601FQ"} showSelectedDescription={false} onchange={selectAtc} />
          {:else if field.key === "status_code"}
            <Select id={controlId} label="Residency or nationality" {value} options={statusOptions}
              {disabled} wrapLabels onchange={(code) => (values.status_code = code)} />
          {:else if field.type === "date"}
            <DateInput id={controlId} label={field.label} {value} {disabled}
              onchange={(date) => (values[field.key] = date)} />
          {:else if field.key !== "branch_code" && field.type !== "amount"}
            <div class={{ "registered-name": field.key === "registered_name" }}>
              <Input id={controlId} name={field.key} label={field.label} {value} maxlength={field.maxLength}
                oninput={(event) => (values[field.key] = event.currentTarget.value)} />
            </div>
          {/if}
        {/each}
      </div>
    {/if}
    {#each group.fields.filter(({ type }) => type === "amount") as field (field.key)}
      {@const controlId = `${id}-${field.key}`}
      {@const value = values[field.key] ?? ""}
      <div class={["amount-row", { "important-total": field.key === "actual_amt_wthld" }]}>
        <label for={controlId} class="amount-label">{field.label}</label>
        {#if field.key === "tax_rate"}
          <Input id={controlId} name={field.key} {value} inputmode="decimal"
            placeholder="0.00" maxlength={field.maxLength}
            oninput={(event) => updateAmount(field.key, event.currentTarget.value)} />
        {:else}
          <CurrencyInput id={controlId} name={field.key} {value} placeholder="0.00"
            showFormatError={false} onchange={(amount) => updateAmount(field.key, amount)} />
        {/if}
      </div>
    {/each}
  {/each}
{/snippet}

<div class="paper-sheet record-paper">
  {#if !fixedSchedule}
    <div class="schedule-row">
      <Select label="Schedule" wrapLabels {disabled} value={schedule} onchange={selectSchedule}
        options={form.schedules.map(({ id, title }) => ({ value: id, label: `${id} · ${title}` }))} />
    </div>
  {/if}
  {#each sections as section (section.id)}
    {@const heading = `${id}-${section.id}`}
    {@const hasLookup = section.id === "recipient" || section.id === "estate"}
    {#if section.collapsed}
      {#if section.groups.some(({ fields }) => fields.some(({ key }) => values[key]?.trim()))}
        <details class="record-part" aria-labelledby={heading}>
          <summary class="paper-band legacy-band" id={heading}><DisclosureChevron />{section.title}</summary>
          {@render sectionFields(section)}
        </details>
      {/if}
    {:else}
      <section class="record-part" aria-labelledby={heading}>
        <div class="paper-band">
          <h3 id={heading}>{section.title}</h3>
          {#if hasLookup}
            <Button variant="secondary" size="sm" aria-haspopup="dialog" onclick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              searchOpen = true;
            }}>
              <span aria-hidden="true" class="search-icon"><Icon icon={glyphs.search} /></span>
              {searchLabel}
            </Button>
          {/if}
        </div>
        {@render sectionFields(section)}
      </section>
    {/if}
  {/each}
</div>

<Dialog bind:open={searchOpen} layout="command" size="2xl" hideCloseButton title={searchLabel}>
  {#if searchOpen}
    <CounterpartyCommand {counterparties} {partyLabel}
      onselect={selectCounterparty} oncancel={() => (searchOpen = false)} />
  {/if}
</Dialog>

<style>
  .legacy-band { display: list-item; cursor: pointer; }
  .record-part:not([open]) > .legacy-band { border-bottom: 0; }
  .section-description { padding: .625rem .75rem; margin: 0; font-size: .8125rem; color: var(--fg-muted); }
  .recipient-fields > div { min-width: 0; }
  .editor-grid + .amount-row { border-top: 1px solid var(--border-soft); }

  @container paper-form (max-width: 20rem) {
    .amount-row { --amount-column: 8.5rem; }
  }

  @container paper-form (min-width: 33rem) {
    .recipient-fields { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .legacy-band { display: list-item; cursor: pointer; }
  .record-part:not([open]) > .legacy-band { border-bottom: 0; }
  .section-description { padding: .625rem .75rem; margin: 0; font-size: .8125rem; color: var(--fg-muted); }
  .recipient-fields > div { grid-column: span 2; }
    .recipient-fields > :is(.recipient-tin, .registered-name) { grid-column: span 3; }
    .individual-recipient > .recipient-tin {
      grid-column: 1 / -1;
      inline-size: calc((100% - var(--form-field-column-gap)) / 2);
    }
  }
</style>

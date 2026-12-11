<script lang="ts">
  import { Button as SdkButton } from "@ui-sdk/svelte/button";
  import {
    Calendar,
    CalendarDay,
    CalendarGrid,
    CalendarHeading,
    CalendarNext,
    CalendarPrevious,
    CalendarWeekday,
    CalendarWeekdays,
    CalendarWeeks,
  } from "@ui-sdk/svelte/calendar";
  import { Icon as SolarIcon } from "../icon/base";

  import { glyphs } from "../glyphs";

  import { calendar as calendarLayout } from "./date-calendar.styles";

  import * as stylex from "@stylexjs/stylex";
  import {
    parseIso,
    formatIso,
    daysInMonth,
    clampIso,
    monthNames,
  } from "./date-helpers";

  type Props = {
    value?: string;
    min?: string;
    max?: string;
    locale?: string;
    weekStartsOn?: 0 | 1;
    disabled?: boolean;
    onSelect: (iso: string) => void;
  };

  let {
    value = "",
    min,
    max,
    locale = "en-US",
    weekStartsOn = 0,
    disabled: calendarDisabled = false,
    onSelect,
  }: Props = $props();

  let view = $state<"days" | "months" | "years">("days");

  let cursorYear = $state(0);
  let cursorMonth = $state(0);
  let focusedIso = $state("");

  function initializeCursor() {
    const now = new Date();
    const today = formatIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
    setCursor(parseIso(value) ? value : today);
  }

  function setCursor(iso: string) {
    focusedIso = clampIso(iso, min, max);
    const parts = parseIso(focusedIso)!;
    cursorYear = parts.y;
    cursorMonth = parts.m;
  }

  function syncMonth(month: string) {
    const [year, monthNumber] = month.split("-").map(Number);
    const day = parseIso(focusedIso)!.d;
    setCursor(formatIso(year, monthNumber, Math.min(day, daysInMonth(year, monthNumber))));
  }

  initializeCursor();

  const months = $derived(monthNames(locale));
  const month = $derived(formatIso(cursorYear, cursorMonth, 1).slice(0, 7));
</script>

<Calendar
  class={[stylex.attrs(calendarLayout.root).class, "root"]}
  value={value || null}
  {month}
  {min}
  {max}
  {locale}
  {weekStartsOn}
  disabled={calendarDisabled}
  fixedWeeks
  showOutsideDays
  deselectable
  onMonthChange={syncMonth}
  onFocusedChange={(iso) => (focusedIso = iso)}
  onValueChange={(iso) => {
    // Pressing the selected day again confirms it and closes the picker.
    onSelect(typeof iso === "string" ? iso : value);
  }}
>
  <div class={[stylex.attrs(calendarLayout.header).class]}>
    {#if view === "days"}
      <CalendarPrevious
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronLeft} /></span
        >
      </CalendarPrevious>
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.viewButton).class]}
        aria-label="Switch to months view"
        disabled={calendarDisabled}
        onclick={() => (view = "months")}
      >
        <CalendarHeading>
          {#snippet render({ props })}
            <span {...props}>{months[cursorMonth - 1]} <span class="font-mono">{cursorYear}</span></span>
          {/snippet}
        </CalendarHeading>
      </SdkButton>
      <CalendarNext
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronRight} /></span
        >
      </CalendarNext>
    {:else if view === "months"}
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
        aria-label="Previous year"
        disabled={calendarDisabled}
        onclick={() => (cursorYear -= 1)}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronLeft} /></span
        >
      </SdkButton>
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.viewButton).class, "font-mono"]}
        aria-label="Switch to years view"
        disabled={calendarDisabled}
        onclick={() => (view = "years")}>{cursorYear}</SdkButton
      >
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
        aria-label="Next year"
        disabled={calendarDisabled}
        onclick={() => (cursorYear += 1)}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronRight} /></span
        >
      </SdkButton>
    {:else}
      {@const decadeStart = Math.floor(cursorYear / 10) * 10}
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
        aria-label="Previous decade"
        disabled={calendarDisabled}
        onclick={() => (cursorYear -= 10)}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronLeft} /></span
        >
      </SdkButton>
      <span class={[stylex.attrs(calendarLayout.decadeLabel).class, "font-mono"]}
        >{decadeStart}–{decadeStart + 9}</span
      >
      <SdkButton
        type="button"
        class={[stylex.attrs(calendarLayout.navigationButton).class]}
        aria-label="Next decade"
        disabled={calendarDisabled}
        onclick={() => (cursorYear += 10)}
      >
        <span
          data-icon
          class={[stylex.attrs([calendarLayout.navigationIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.chevronRight} /></span
        >
      </SdkButton>
    {/if}
  </div>

  {#if view === "days"}
    <CalendarGrid class={stylex.attrs(calendarLayout.days).class}>
      <CalendarWeekdays>
        {#snippet children(index)}
          <CalendarWeekday {index} class={stylex.attrs(calendarLayout.weekday).class}>
            {#snippet children(state)}{state.label.slice(0, 2)}{/snippet}
          </CalendarWeekday>
        {/snippet}
      </CalendarWeekdays>
      <CalendarWeeks>
        {#snippet children(cell)}
          <CalendarDay value={cell.date} class={[stylex.attrs(calendarLayout.day).class, "font-mono"]} />
        {/snippet}
      </CalendarWeeks>
    </CalendarGrid>
  {:else if view === "months"}
    <div class={[stylex.attrs(calendarLayout.periods).class]}>
      {#each months as name, i (name)}
        {@const m = i + 1}
        {@const firstOfMonth = formatIso(cursorYear, m, 1)}
        {@const lastOfMonth = formatIso(
          cursorYear,
          m,
          daysInMonth(cursorYear, m),
        )}
        {@const disabled =
          calendarDisabled ||
          (max ? firstOfMonth > max : false) ||
          (min ? lastOfMonth < min : false)}
        <SdkButton
          type="button"
          class={[stylex.attrs(calendarLayout.period).class]}
          data-selected={m === cursorMonth ? "true" : undefined}
          {disabled}
          onclick={() => {
            const day = parseIso(focusedIso)!.d;
            setCursor(
              formatIso(
                cursorYear,
                m,
                Math.min(day, daysInMonth(cursorYear, m)),
              ),
            );
            view = "days";
          }}
        >
          {#snippet render({ props })}
            <button {...props} data-disabled={disabled ? "true" : undefined}>{name.slice(0, 3)}</button>
          {/snippet}
        </SdkButton>
      {/each}
    </div>
  {:else}
    {@const decadeStart = Math.floor(cursorYear / 10) * 10}
    <div class={[stylex.attrs(calendarLayout.periods).class]}>
      {#each Array.from({ length: 12 }, (_, i) => decadeStart - 1 + i) as y (y)}
        {@const firstOfYear = formatIso(y, 1, 1)}
        {@const lastOfYear = formatIso(y, 12, 31)}
        {@const disabled =
          calendarDisabled ||
          (max ? firstOfYear > max : false) ||
          (min ? lastOfYear < min : false)}
        <SdkButton
          type="button"
          class={[stylex.attrs(calendarLayout.period).class, "font-mono"]}
          data-selected={y === cursorYear ? "true" : undefined}
          {disabled}
          onclick={() => {
            const day = parseIso(focusedIso)!.d;
            setCursor(
              formatIso(
                y,
                cursorMonth,
                Math.min(day, daysInMonth(y, cursorMonth)),
              ),
            );
            view = "months";
          }}
        >
          {#snippet render({ props })}
            <button {...props} data-disabled={disabled ? "true" : undefined}>{y}</button>
          {/snippet}
        </SdkButton>
      {/each}
    </div>
  {/if}
</Calendar>

<style>
  @layer overrides {
    :where(.root > :global(:not(:last-child))) {
      --sx-space-y-reverse: 0;
      margin-block-start: calc(
        calc(var(--spacing) * 2) * var(--sx-space-y-reverse)
      );
      margin-block-end: calc(
        calc(var(--spacing) * 2) * calc(1 - var(--sx-space-y-reverse))
      );
    }
  }
</style>

<script lang="ts">
  import { Button } from "@ui-sdk/svelte/button";
  import { Icon as SolarIcon } from "../icon/base";

  import { glyphs } from "../glyphs";

  import { themeToggle } from "./theme-toggle.styles";
  import ThemeToggleIcon from "./theme-toggle-icon.svelte";

  import { styleAttributes } from "../styles/style-attributes";

  import * as stylex from "@stylexjs/stylex";
  import { onMount } from "svelte";
  import { resetMode, setMode, userPrefersMode } from "mode-watcher";
  import { Tooltip } from "../tooltip";

  type ThemeMode = "light" | "system" | "dark";

  let {
    sx,
    class: className = "",
    variant = "segmented",
    mode,
    onModeChange,
  }: {
    class?: string;
    variant?: "segmented" | "cycle";
    mode?: ThemeMode;
    onModeChange?: (mode: ThemeMode) => void;
    sx?: stylex.StyleXStyles;
  } = $props();

  const options = [
    { pref: "light", label: "Light theme" },
    { pref: "system", label: "System theme" },
    { pref: "dark", label: "Dark theme" },
  ] as const;

  const currentMode = $derived(mode ?? userPrefersMode.current ?? "system");
  const activeIndex = $derived(
    options.findIndex((option) => option.pref === currentMode),
  );

  let leftExt = $state(0);
  let rightExt = $state(0);
  let collapseTimer: ReturnType<typeof setTimeout> | null = null;

  function applyMode(pref: ThemeMode) {
    if (onModeChange) onModeChange(pref);
    else if (pref === "system") resetMode();
    else setMode(pref);
  }

  function selectTheme(pref: ThemeMode) {
    if (pref === currentMode) return;
    const newIdx = options.findIndex((o) => o.pref === pref);
    const fromIdx = activeIndex;

    leftExt = Math.min(fromIdx, newIdx);
    rightExt = Math.max(fromIdx, newIdx);

    if (collapseTimer) clearTimeout(collapseTimer);
    collapseTimer = setTimeout(() => {
      leftExt = newIdx;
      rightExt = newIdx;
    }, 160);

    applyMode(pref);
  }

  const cycleOrder = ["light", "dark", "system"] as const;
  const cycleLabel = {
    light: "Light theme",
    dark: "Dark theme",
    system: "System theme",
  } as const;

  let mounted = $state(false);
  const showMode = $derived(mounted || mode !== undefined);
  onMount(() => {
    leftExt = activeIndex;
    rightExt = activeIndex;
    mounted = true;
  });

  function cycleTheme() {
    const idx = cycleOrder.indexOf(currentMode);
    applyMode(cycleOrder[(idx + 1) % cycleOrder.length]);
  }
</script>

{#if variant === "cycle"}
  <Tooltip
    label={showMode ? cycleLabel[currentMode] : "Theme"}
    placement="bottom"
  >
    <Button
      type="button"
      {...styleAttributes(
        [themeToggle.cycleButton, sx],
        [className].flat(Infinity).filter(Boolean).join(" "),
      )}
      aria-label={showMode ? cycleLabel[currentMode] : "Theme"}
      onclick={cycleTheme}
    >
      {#if !showMode}
        <span
          class={[stylex.attrs(themeToggle.placeholder).class]}
          aria-hidden="true"
        ></span>
      {:else}
        <span data-icon class={stylex.attrs(themeToggle.cycleIcon).class}>
          <ThemeToggleIcon mode={currentMode} />
        </span>
      {/if}
    </Button>
  </Tooltip>
{:else}
  <div
    {...styleAttributes(
      [themeToggle.options, sx],
      [className].flat(Infinity).filter(Boolean).join(" "),
    )}
    role="radiogroup"
    aria-label="Theme"
  >
    {#if mounted}
      <span
        aria-hidden="true"
        class={[stylex.attrs(themeToggle.selectionIndicator).class]}
        style="--l: {leftExt}; --r: {rightExt};"
      ></span>
    {/if}
    {#each options as { pref, label } (pref)}
      {@const on = showMode && currentMode === pref}
      <Tooltip {label} placement="bottom">
        <Button
          type="button"
          class={[
            stylex.attrs(
              themeToggle.option,
              on ? themeToggle.selected : themeToggle.unselected,
            ).class,
          ]}
          aria-label={label}
          role="radio"
          aria-checked={on}
          onclick={() => selectTheme(pref)}
        >
          {#if pref === "light"}
            <span
              data-icon
              class={[stylex.attrs([themeToggle.modeIcon]).class]}
              aria-hidden="true"><SolarIcon icon={glyphs.sun} /></span
            >
          {:else if pref === "system"}
            <span
              data-icon
              class={[stylex.attrs([themeToggle.modeIcon]).class]}
              aria-hidden="true"><SolarIcon icon={glyphs.monitor} /></span
            >
          {:else}
            <span
              data-icon
              class={[stylex.attrs([themeToggle.modeIcon]).class]}
              aria-hidden="true"><SolarIcon icon={glyphs.moon} /></span
            >
          {/if}
        </Button>
      </Tooltip>
    {/each}
  </div>
{/if}

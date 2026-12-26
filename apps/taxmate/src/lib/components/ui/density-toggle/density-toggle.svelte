<script lang="ts">
  import { Tooltip } from "../tooltip";
  import { Toggle } from "@ui-sdk/svelte/toggle";

  type T = "compact" | "comfortable";
  import SolarIcon from "../icon/icon.svelte";
  import { glyphs } from "../icons";
  import type { IconComponent } from "../icons";

  import { createToggleIndicator } from "../toggle-group/toggle-indicator.svelte";

  type Option = {
    value: T;
    label: string;
    icon?: IconComponent;
  };

  import type { AriaAttributes } from "svelte/elements";

  type Props = {
    id?: string;
    "aria-describedby"?: AriaAttributes["aria-describedby"];
    value: T;
    options?: Option[];
    onchange: (v: T) => void;
    variant?: "outline" | "ghost";
    ariaLabel?: string;
    disabled?: boolean;
    fullWidth?: boolean;
    class?: string;
  };
  let {
    id,
    "aria-describedby": describedBy,
    value,
    options = [
      { value: "compact", label: "Compact rows", icon: glyphs.rowsCompact },
      {
        value: "comfortable",
        label: "Comfortable rows",
        icon: glyphs.rowsComfortable,
      },
    ],
    onchange,
    variant = "outline",
    ariaLabel = "Row density",
    disabled = false,
    fullWidth = false,
    class: klass = "",
  }: Props = $props();

  let container = $state<HTMLDivElement | undefined>();
  let buttonRefs: HTMLButtonElement[] = $state([]);
  const { indicator, animateTo } = createToggleIndicator(
    () => container,
    (index) => buttonRefs[index],
    () => options.findIndex((option) => option.value === value),
  );

  function handleClick(nextVal: T) {
    if (disabled || nextVal === value) return;
    if (variant === "outline") {
      animateTo(options.findIndex((option) => option.value === nextVal));
    }
    onchange(nextVal);
  }
</script>

<div
  bind:this={container}
  {id}
  role="group"
  aria-describedby={describedBy}
  aria-label={ariaLabel}
  class={["taxmate-toggle", `taxmate-${variant}`, fullWidth && "full-width", klass]}
>
  {#if variant === "outline"}
    <div
      aria-hidden="true"
      class="indicator"
      style:left="{indicator.left}px"
      style:width="{indicator.width}px"
      style:opacity={indicator.measured && indicator.width > 0 ? 1 : 0}
      style:transition={indicator.transition}
    ></div>
  {/if}
  {#each options as opt, i (opt.value)}
    {@const pressed = value === opt.value}
    <Tooltip floating label={opt.label} class="density-hint">
      <Toggle
        {pressed}
        aria-describedby={describedBy}
        {disabled}
        onPressedChange={(next, details) => {
          details.cancel();
          if (next) handleClick(opt.value);
        }}
      >
        {#snippet render({ props: { "aria-pressed": ariaPressed, ...buttonProps } })}
          <button
            {...buttonProps}
            bind:this={buttonRefs[i]}
            aria-label={opt.label}
            aria-pressed={ariaPressed as "true" | "false"}
            class={{ pressed }}
          >
            {#if opt.icon}
              <span data-icon class="density-icon" aria-hidden="true">
                <SolarIcon icon={opt.icon} />
              </span>
            {:else}
              {opt.label}
            {/if}
          </button>
        {/snippet}
      </Toggle>
    </Tooltip>
  {/each}
</div>

<style>
  .taxmate-toggle {
    position: relative;
    display: inline-flex;
    align-items: stretch;
    gap: 0;
  }
  .taxmate-toggle.full-width {
    display: flex;
    width: 100%;
  }
  .taxmate-outline {
    min-height: 1.875rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-field);
    background: var(--bg-elev-2);
    padding: 0.125rem;
  }
  :global([data-theme="dark"]) .taxmate-outline {
    background: var(--bg);
  }
  button {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    border-radius: 3px;
    border: 1px solid transparent;
    padding: 0 0.5rem;
    color: var(--fg-muted);
    background: transparent;
    cursor: pointer;
    transition:
      color 150ms,
      background-color 150ms,
      border-color 150ms,
      box-shadow 150ms;
  }
  button:hover,
  button.pressed {
    color: var(--fg);
  }
  button:focus-visible {
    outline: none;
    border-color: color-mix(in oklch, var(--accent) 60%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 18%, transparent);
  }
  button:disabled {
    pointer-events: none;
    opacity: 0.6;
  }
  .full-width :global(.density-hint),
  .full-width button {
    width: 100%;
    flex: 1;
  }
  .taxmate-ghost button.pressed {
    background: var(--bg-hover);
  }
  .density-icon {
    display: block;
    width: 1rem;
    height: 1rem;
  }
  .indicator {
    pointer-events: none;
    position: absolute;
    inset-block: 0.125rem;
    border-radius: 3px;
    background: var(--bg-elev);
    box-shadow: var(--shadow-ui-sm);
  }
  :global([data-theme="dark"]) .indicator {
    background: var(--bg-elev-2);
  }
  @media screen {
    @supports (corner-shape: squircle) {
      button,
      .indicator {
        border-radius: var(--radius-sm);
      }
    }
  }
  @media (forced-colors: active) {
    button:focus-visible {
      outline: 2px solid Highlight;
    }
  }
</style>

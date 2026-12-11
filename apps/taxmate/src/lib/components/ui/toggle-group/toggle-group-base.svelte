<script lang="ts" generics="T extends string">
  import { Toggle, ToggleGroup } from "@ui-sdk/svelte/toggle";
  import { Icon as SolarIcon } from "../icon/base";
  import type { IconComponent } from "../icon/base";

  import { toggleGroup } from "./toggle-group.styles";

  import { styleAttributes } from "../styles/style-attributes";

  import * as stylex from "@stylexjs/stylex";
  import { createToggleIndicator } from "./toggle-indicator.svelte";
  import { Tooltip } from "../tooltip";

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
    options: Option[];
    onchange: (v: T) => void;
    variant?: "outline" | "ghost";
    ariaLabel: string;
    disabled?: boolean;
    fullWidth?: boolean;
    class?: string;
  };
  let {
    id,
    "aria-describedby": describedBy,
    value,
    options,
    onchange,
    variant = "outline",
    ariaLabel,
    disabled = false,
    fullWidth = false,
    sx,
    class: klass = "",
  }: Props & { sx?: stylex.StyleXStyles } = $props();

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

<ToggleGroup
  value={[value]}
  deselectable={false}
  {disabled}
  onValueChange={([next]) => {
    const option = options.find((option) => option.value === next);
    if (option) handleClick(option.value);
  }}
  {id}
  aria-describedby={describedBy}
  aria-label={ariaLabel}
  {...styleAttributes(
    [
      toggleGroup.root,
      fullWidth ? toggleGroup.fullWidth : toggleGroup.inlineWidth,
      variant === "outline" ? toggleGroup.outline : null,
      sx,
    ],
    [klass].flat(Infinity).filter(Boolean).join(" "),
  )}
>
  {#snippet render({ props, children, state })}
    <div {...props} bind:this={container}>{@render children?.(state)}</div>
  {/snippet}
  {#if variant === "outline"}
    <div
      aria-hidden="true"
      class={[stylex.attrs(toggleGroup.indicator).class]}
      style:left="{indicator.left}px"
      style:width="{indicator.width}px"
      style:opacity={indicator.measured && indicator.width > 0 ? 1 : 0}
      style:transition={indicator.transition}
    ></div>
  {/if}
  {#each options as opt, i (opt.value)}
    {@const pressed = value === opt.value}
    {#snippet segment()}
      <Toggle
        value={opt.value}
        aria-label={opt.label}
        aria-describedby={describedBy}
        class={[
          stylex.attrs(
            toggleGroup.option,
            fullWidth ? toggleGroup.stretchedOption : null,
            variant === "outline"
              ? pressed
                ? toggleGroup.pressedOutline
                : toggleGroup.idleOutline
              : pressed
                ? toggleGroup.pressedDefault
                : toggleGroup.idleDefault,
          ).class,
        ]}
      >
        {#snippet render({ props })}
          <button {...props} bind:this={buttonRefs[i]}>
            {#if opt.icon}
              <span
                data-icon
                class={stylex.attrs(toggleGroup.icon).class}
                aria-hidden="true"
              >
                <SolarIcon icon={opt.icon} />
              </span>
            {:else}
              {opt.label}
            {/if}
          </button>
        {/snippet}
      </Toggle>
    {/snippet}

    <Tooltip
      label={opt.label}
      sx={fullWidth ? toggleGroup.stretchedTooltip : toggleGroup.inlineWidth}
    >
      {@render segment()}
    </Tooltip>
  {/each}
</ToggleGroup>

<script lang="ts">
  import { Tooltip } from "../tooltip";
  import { Icon as SolarIcon } from "../icon/base";
  import type { IconComponent } from "../icon/base";

  import { bulkAction } from "./action.styles";
  import { button } from "../button/button.styles";

  import * as stylex from "@stylexjs/stylex";
  type Props = {
    icon: IconComponent;
    label: string;
    variant?: "default" | "danger" | "destructive-soft";
    onclick: () => void;
    disabled?: boolean;
    pending?: boolean;
    pendingLabel?: string;
  };
  let {
    icon,
    label,
    variant = "default",
    onclick,
    disabled = false,
    pending = false,
    pendingLabel,
  }: Props = $props();
</script>

{#if !disabled || pending}
  {@const actionLabel = pending ? (pendingLabel ?? label) : label}
  <Tooltip label={actionLabel}>
    <button
      type="button"
      aria-label={actionLabel}
      disabled={disabled || pending}
      {onclick}
      class={[
        stylex.attrs(
          bulkAction.root,
          pending ? bulkAction.pending : bulkAction.idle,
          variant === "default" ? bulkAction.neutral : button.destructiveSoft,
        ).class,
      ]}
    >
      {#if pending}
        <span
          class={[
            stylex.attrs(
              bulkAction.spinner,
              variant !== "default"
                ? bulkAction.dangerSpinner
                : bulkAction.neutralSpinner,
            ).class,
          ]}
          aria-hidden="true"
        ></span>
        <span class={[stylex.attrs(bulkAction.label).class]}
          >{actionLabel}</span
        >
      {:else}
        <span
          data-icon
          class={[stylex.attrs(bulkAction.icon).class]}
          aria-hidden="true"><SolarIcon {icon} /></span
        >
        <span class={[stylex.attrs(bulkAction.label).class]}>{label}</span>
      {/if}
    </button>
  </Tooltip>
{/if}

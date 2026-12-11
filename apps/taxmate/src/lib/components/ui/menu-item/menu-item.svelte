<script lang="ts">
  import { hasContext, type ComponentProps } from "svelte";
  import { menu, type MenuActionDetails } from "@ui-sdk/core/menu";
  import { MenuItem as SdkMenuItem } from "@ui-sdk/svelte/menu";
  import Button from "../button/compat-button.svelte";
  type Props = Omit<
    ComponentProps<typeof Button>,
    "type" | "role" | "onclick"
  > & {
    onSelect: (event: Event, details?: MenuActionDetails) => void;
  };
  let { onSelect, disabled = false, children, ...rest }: Props = $props();
  const insideMenu = hasContext(menu);

  function select(event: Event, details?: MenuActionDetails) {
    if (!disabled) onSelect(event, details);
  }
</script>

{#if insideMenu}
  <SdkMenuItem {disabled} onSelect={select}>
    {#snippet render({ props })}
      <Button {...rest} {...props} href={disabled ? undefined : rest.href} type="button">
        {@render children?.()}
      </Button>
    {/snippet}
  </SdkMenuItem>
{:else}
  <Button {...rest} type="button" role="menuitem" {disabled} onclick={select}>
    {@render children?.()}
  </Button>
{/if}

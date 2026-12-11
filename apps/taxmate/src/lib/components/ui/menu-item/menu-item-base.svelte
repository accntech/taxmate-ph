<script lang="ts">
  import { hasContext, type ComponentProps } from "svelte";
  import { menu } from "@ui-sdk/core/menu";
  import { MenuItem as SdkMenuItem } from "@ui-sdk/svelte/menu";
  import Button from "../button/button-base.svelte";
  type Props = Omit<
    ComponentProps<typeof Button>,
    "type" | "role" | "onclick"
  > & {
    onSelect: () => void;
  };
  let { onSelect, href, disabled = false, children, ...rest }: Props = $props();
  const insideMenu = hasContext(menu);

  function select() {
    if (!disabled) onSelect();
  }
</script>

{#if insideMenu}
  <SdkMenuItem disabled={disabled ?? undefined} onSelect={select}>
    {#snippet render({ props })}
      <Button {...rest} {...props} href={disabled ? undefined : href} type="button">
        {@render children?.()}
      </Button>
    {/snippet}
  </SdkMenuItem>
{:else}
  <Button {...rest} href={disabled ? undefined : href} type="button" role="menuitem" {disabled} onclick={select}>
    {@render children?.()}
  </Button>
{/if}

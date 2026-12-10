<script lang="ts" generics="Size extends number = 12 | 24 | 36">
  import { MenuRadioGroup, MenuRadioItem } from "@ui-sdk/svelte/menu";
  import { Icon as SolarIcon } from "../icon/base";

  import { glyphs } from "../glyphs";

  import { pageSizePicker } from "./list-page-size-picker.styles";

  import * as stylex from "@stylexjs/stylex";
  import { Menu } from "../menu/base";

  const OPTIONS = [12, 24, 36] as const;

  type Props = {
    size: number;
    onpick: (size: Size) => void;
    options?: readonly Size[];
  };

  let { size, onpick, options }: Props = $props();

  function pick(value: string) {
    const next = Number(value) as Size;
    if (next !== size) onpick(next);
  }
</script>

<Menu
  label="Rows per page"
  align="left"
  panelClass={pageSizePicker.panel}
  triggerClass={pageSizePicker.trigger}
>
  {#snippet trigger()}
    {size} per page
    <span
      data-icon
      class={[stylex.attrs([pageSizePicker.menuIcon]).class]}
      aria-hidden="true"><SolarIcon icon={glyphs.chevronDown} /></span
    >
  {/snippet}
  {#snippet content()}
    <MenuRadioGroup value={String(size)} onValueChange={pick}>
      {#each options ?? OPTIONS as option (option)}
        <MenuRadioItem value={String(option)} closeOnSelect class={stylex.attrs(
            pageSizePicker.option,
            size === option ? pageSizePicker.selected : pageSizePicker.unselected,
          ).class}>
          {#snippet render({ props })}
            <button {...props} type="button">
              <span>{option} per page</span>
              <span class={stylex.attrs(pageSizePicker.optionLabel).class}>
                {#if size === option}
                  <span data-icon class={stylex.attrs(pageSizePicker.checkIcon).class} aria-hidden="true">
                    <SolarIcon icon={glyphs.checkCircle} />
                  </span>
                {/if}
              </span>
            </button>
          {/snippet}
        </MenuRadioItem>
      {/each}
    </MenuRadioGroup>
  {/snippet}
</Menu>

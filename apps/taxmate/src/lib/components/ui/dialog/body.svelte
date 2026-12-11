<script lang="ts">
  import { dialogBody } from "./body.styles";

  import * as stylex from "@stylexjs/stylex";
  import type { Snippet } from "svelte";
  import { ScrollFade } from "../scroll-fade";

  type Props = {
    children?: Snippet;
    scrollBody: boolean;
    scrollFade: boolean;
  };

  let { children, scrollBody, scrollFade }: Props = $props();
</script>

{#if children}
  {#if scrollBody && scrollFade}
    <ScrollFade
      class={['taxmate-modal-body', stylex.attrs(dialogBody.fadeFrame).class].join(' ')}
      trackClass={dialogBody.scrollable}
    >
      {@render children()}
    </ScrollFade>
  {:else}
    <div
      data-dialog-scroll-region={scrollBody ? "" : undefined}
      class={['taxmate-modal-body', stylex.attrs(scrollBody && dialogBody.scrollable).class]}
    >
      {@render children()}
    </div>
  {/if}
{/if}

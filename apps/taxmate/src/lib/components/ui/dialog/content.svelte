<script lang="ts">
  import { dialogContent } from "./content.styles";

  import { styleAttributes } from "../styles/style-attributes";

  import * as stylex from "@stylexjs/stylex";
  import type { Snippet } from "svelte";
  import DialogBody from "./body.svelte";
  import DialogCloseButton from "./close-button.svelte";
  import DialogFooter from "./footer.svelte";
  import DialogHeader from "./header.svelte";

  type Props = {
    title?: string;
    description?: string;
    titleId: string;
    descId: string;
    showCloseButton: boolean;
    showHeading?: boolean;
    overflowVisible: boolean;
    scrollBody: boolean;
    scrollFade: boolean;
    children?: Snippet;
    footer?: Snippet;
    class?: string;
  };

  let {
    title,
    description,
    titleId,
    descId,
    showCloseButton,
    showHeading = true,
    overflowVisible,
    scrollBody,
    scrollFade,
    children,
    footer,
    sx,
    class: className = "",
  }: Props & { sx?: stylex.StyleXStyles } = $props();

  const hasHeader = $derived(Boolean(title || description));
</script>

<div
  data-overflow-visible={overflowVisible}
  {...styleAttributes(
    [
      dialogContent.root,
      scrollBody
        ? dialogContent.scrollable
        : overflowVisible
          ? dialogContent.overflowVisible
          : dialogContent.overflowClipped,
      sx,
    ],
    ["dialog-panel taxmate-modal-panel", className].flat(Infinity).filter(Boolean).join(" "),
  )}
>
  {#if showCloseButton}
    <DialogCloseButton />
  {/if}
  {#if showHeading && hasHeader}
    <div class="taxmate-modal-heading">
      <DialogHeader {title} {description} {titleId} {descId} />
    </div>
  {/if}
  <DialogBody {children} {scrollBody} {scrollFade} />
  <DialogFooter {footer} />
</div>

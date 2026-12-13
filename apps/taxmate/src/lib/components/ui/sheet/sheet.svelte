<script lang="ts">
  import SdkModal from "../dialog/sdk-modal.svelte";
  import { DialogClose } from "@ui-sdk/svelte/dialog";
  import { Icon as SolarIcon } from "../icon/base";

  import { glyphs } from "../glyphs";

  import { sheet as sheetLayout } from "./sheet.styles";

  import { styleAttributes } from "../styles/style-attributes";

  import * as stylex from "@stylexjs/stylex";
  import type { Snippet } from "svelte";
  import { DIALOG_SIZE_CLASS } from "../utils/dialog-controls.svelte";

  type Side = "right" | "left";
  type Size = "sm" | "md" | "lg" | "xl";

  type Props = {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    side?: Side;
    size?: Size;
    closedByBackdrop?: boolean;
    closedByEscape?: boolean;
    hideCloseButton?: boolean;
    title?: string;
    context?: string;
    contextFirst?: boolean;
    description?: string;
    header?: Snippet;
    children?: Snippet;
    footer?: Snippet;
    class?: string;
  };

  let {
    open = $bindable(false),
    onOpenChange,
    side = "right",
    size = "md",
    closedByBackdrop = true,
    closedByEscape = true,
    hideCloseButton = false,
    title,
    context,
    contextFirst = false,
    description,
    header,
    children,
    footer,
    sx,
    class: className = "",
  }: Props & { sx?: stylex.StyleXStyles } = $props();

  const showCloseButton = $derived(
    !hideCloseButton && (closedByBackdrop || closedByEscape),
  );

  const uid = $props.id();
  const titleId = `${uid}-title`;
  const contextId = `${uid}-context`;
  const descId = `${uid}-desc`;
  const contextLeads = $derived(contextFirst && !!context);
  const describedBy = $derived(
    !header ? [context && contextId, description && descId].filter(Boolean).join(" ") || undefined : undefined,
  );

  const sideClass = $derived(
    side === "right" ? sheetLayout.right : sheetLayout.left,
  );

</script>

<SdkModal
  bind:open
  {onOpenChange}
  {closedByBackdrop}
  {closedByEscape}
  aria-label={header ? title : undefined}
  aria-labelledby={!header && title ? titleId : undefined}
  aria-describedby={describedBy}
  data-side={side}
  data-size={size}
  class={[
    "taxmate-sheet",
    stylex.attrs(sheetLayout.root, sideClass, DIALOG_SIZE_CLASS[size]).class,
  ]}
>
  <div
    {...styleAttributes(
      [sheetLayout.panel, sx],
      ["sheet-panel", "taxmate-drawer-panel", className].flat(Infinity).filter(Boolean).join(" "),
    )}
  >
    {#if header}
      <div
        class={[
          stylex.attrs(
            sheetLayout.header,
            showCloseButton ? sheetLayout.closeButtonSpace : null,
          ).class,
        ]}
      >
        {@render header()}
      </div>
    {:else if title || context || description}
      <div
        class={[
          stylex.attrs(
            sheetLayout.header,
            showCloseButton ? sheetLayout.closeButtonSpace : null,
          ).class,
        ]}
      >
        {#if contextLeads}
          <p id={contextId} class={stylex.attrs(sheetLayout.title).class}>{context}</p>
        {/if}
        {#if title}
          <h2 id={titleId} class={contextLeads
            ? stylex.attrs(sheetLayout.context, sheetLayout.belowTitle).class
            : stylex.attrs(sheetLayout.title).class}>
            {title}
          </h2>
        {/if}
        {#if context && !contextLeads}
          <p
            id={contextId}
            class={stylex.attrs(sheetLayout.context, title ? sheetLayout.belowTitle : null).class}
          >
            {context}
          </p>
        {/if}
        {#if description}
          <p
            id={descId}
            class={[
              stylex.attrs(
                sheetLayout.description,
                title || context ? sheetLayout.belowTitle : null,
              ).class,
            ]}
          >
            {description}
          </p>
        {/if}
      </div>
    {/if}
    {#if showCloseButton}
      <DialogClose
        type="button"
        aria-label="Close"
        class={["taxmate-drawer-close", stylex.attrs(sheetLayout.closeButton).class]}
      >
        <span
          data-icon
          class={[stylex.attrs([sheetLayout.closeIcon]).class]}
          aria-hidden="true"><SolarIcon icon={glyphs.closeSquare} /></span
        >
      </DialogClose>
    {/if}
    {#if children}
      <div class={["taxmate-drawer-body", stylex.attrs(sheetLayout.body).class]}>
        {@render children()}
      </div>
    {/if}
    {#if footer}
      <div class={["taxmate-drawer-footer", stylex.attrs(sheetLayout.footer).class]}>
        {@render footer()}
      </div>
    {/if}
  </div>
</SdkModal>

<style>
  :global(dialog.taxmate-sheet),
  :global(dialog.taxmate-sheet)::backdrop {
    transition-behavior: allow-discrete;
  }

  :global(dialog.taxmate-sheet) {
    position: fixed;
    inset-block: 0;
    margin: 0;
    width: 100vw;
    width: 100dvw;
    max-width: none;
    height: 100vh;
    height: 100dvh;
    max-height: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg);
    opacity: 0;
    transform: translateX(100%);
    transition:
      opacity 220ms var(--ease-drawer),
      transform 220ms var(--ease-drawer),
      overlay 220ms allow-discrete,
      display 220ms allow-discrete;
  }

  :global(dialog.taxmate-sheet:focus),
  :global(dialog.taxmate-sheet:focus-visible) {
    outline: none;
    box-shadow: none;
  }

  :global(dialog.taxmate-sheet[data-side="right"]) {
    inset-inline: auto 0;
  }

  :global(dialog.taxmate-sheet[data-side="left"]) {
    inset-inline: 0 auto;
    transform: translateX(-100%);
  }

  :global(dialog.taxmate-sheet[data-open]:not([data-starting-style])) {
    opacity: 1;
    transform: translateX(0);
    transition-duration: 320ms;
  }

  :global(dialog.taxmate-sheet)::backdrop {
    background: rgb(0 0 0 / 0.45);
    opacity: 0;
    transition:
      opacity 180ms ease-out,
      overlay 180ms allow-discrete,
      display 180ms allow-discrete;
  }

  :global(dialog.taxmate-sheet[data-open]:not([data-starting-style]))::backdrop {
    opacity: 1;
    transition-duration: 240ms;
  }

  @starting-style {
    :global(dialog.taxmate-sheet[data-side="right"][data-open]:not([data-starting-style])) {
      opacity: 0;
      transform: translateX(100%);
    }

    :global(dialog.taxmate-sheet[data-side="left"][data-open]:not([data-starting-style])) {
      opacity: 0;
      transform: translateX(-100%);
    }

    :global(dialog.taxmate-sheet[data-open]:not([data-starting-style]))::backdrop {
      opacity: 0;
    }
  }

  .sheet-panel {
    position: relative;
    display: flex;
    width: 100%;
    height: 100vh;
    height: 100dvh;
    min-height: 0;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--border);
    background: var(--bg-elev);
    box-shadow: 0 24px 64px rgb(0 0 0 / 0.22);
  }

  @media (min-width: 40rem) {
    :global(dialog.taxmate-sheet[data-size="sm"]) {
      max-width: 24rem;
    }

    :global(dialog.taxmate-sheet[data-size="md"]) {
      max-width: 28rem;
    }

    :global(dialog.taxmate-sheet[data-size="lg"]) {
      max-width: 32rem;
    }

    :global(dialog.taxmate-sheet[data-size="xl"]) {
      max-width: 42rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(dialog.taxmate-sheet),
    :global(dialog.taxmate-sheet)::backdrop {
      transition-duration: 0.01ms;
    }
  }
</style>

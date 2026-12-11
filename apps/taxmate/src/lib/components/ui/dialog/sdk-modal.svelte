<script lang="ts">
  import { Dialog, DialogContent, type DialogInitialFocus } from "@ui-sdk/svelte/dialog";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  let {
    open = $bindable(false),
    onOpenChange,
    onOpenChangeComplete,
    closedByBackdrop = true,
    closedByEscape = true,
    initialFocus = "content",
    children,
    ...attrs
  }: Pick<HTMLAttributes<HTMLElement>, "class" | "aria-label" | "aria-labelledby" | "aria-describedby"> & {
    "data-size"?: string;
    "data-backdrop"?: string;
    "data-overflow-visible"?: boolean;
    "data-side"?: string;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onOpenChangeComplete?: (open: boolean) => void;
    closedByBackdrop?: boolean;
    closedByEscape?: boolean;
    initialFocus?: DialogInitialFocus;
    children?: Snippet;
  } = $props();
</script>

<Dialog
  bind:open
  {onOpenChangeComplete}
  presentation="dialog"
  closeOnOutsidePress={closedByBackdrop}
  dismissible={closedByBackdrop || closedByEscape}
  onOpenChange={(next, details) => {
    const target = details.event?.target;
    const nestedPopup = details.reason === "escape-key" &&
      target instanceof Element &&
      target.closest('[popover="manual"]:not(dialog)');
    if (details.reason === "escape-key" && (!closedByEscape || nestedPopup)) {
      details.cancel();
    } else {
      onOpenChange?.(next);
    }
  }}
>
  <DialogContent {...attrs} {initialFocus} keepMounted>
    {#snippet render({ props })}
      <!-- Preserve the dialog element for nested overlays and existing focus targets. -->
      <dialog {...props} open={props.hidden == null || props.hidden === false} data-overlay-surface>
        {@render children?.()}
      </dialog>
    {/snippet}
  </DialogContent>
</Dialog>

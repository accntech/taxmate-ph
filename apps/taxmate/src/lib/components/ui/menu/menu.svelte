<script lang="ts">
  import { Tooltip } from "../tooltip";
  import { getMenuPlacement, PANEL_GAP, PANEL_PAD, type Placement, type Side } from "./menu-placement";
  import type { ChangeDetails } from "@ui-sdk/core";
  import type { PopoverOpenChangeReason } from "@ui-sdk/core/popover";
  import { Menu as SdkMenu, MenuContent, MenuTrigger, createMenuController } from "@ui-sdk/svelte/menu";
  import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/svelte/popover";

  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { quartOut } from "svelte/easing";
  import { fade } from "svelte/transition";
  import { watchTriggerVisibility } from "#lib/components/ui/utils/trigger-visibility.ts";


  type Props = {
    label: string;
    open?: boolean;
    panelRole?: "menu" | "dialog";
    disabled?: boolean;
    align?: Side;
    rootClass?: string;
    triggerClass?: string;
    panelClass?: string;
    mobileSheet?: boolean;
    topLayer?: boolean;
    tooltip?: string;
    onopenchange?: (open: boolean) => void;
    trigger: Snippet<[{ open: boolean }]>;
    content: Snippet<[{ close: () => void }]>;
  };
  let {
    label,
    open = $bindable(false),
    panelRole = "menu",
    disabled = false,
    align = "left",
    rootClass = "",
    triggerClass = "",
    panelClass = "",
    mobileSheet = false,
    topLayer = true,
    tooltip,
    onopenchange,
    trigger,
    content,
  }: Props = $props();

  const menuController = createMenuController();
  const narrow = new MediaQuery("(max-width: 767px)");
  const presentation = $derived(mobileSheet && narrow.current ? "sheet" : "popover");

  let placement = $state<Placement>("bottom");
  let sideOverride = $state<Side | null>(null);
  let sideState = $derived(sideOverride ?? align);

  function setOpen(next: boolean) {
    if (next === open || (next && disabled)) return;
    open = next;
    onopenchange?.(next);
  }
  $effect(() => {
    if (disabled && open) setOpen(false);
  });
  let root: HTMLDivElement | null = $state(null);
  let triggerBtn: HTMLButtonElement | null = $state(null);

  function close() {
    if (panelRole === "menu") menuController.close();
    else setOpen(false);
    triggerBtn?.focus({ preventScroll: true });
  }

  function dismissOnEscape(node: HTMLDivElement) {
    function onEscape(event: KeyboardEvent) {
      if (!open || event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (!(event.target instanceof Element) || event.target.closest(".menu-root") !== node) return;

      // Handle Escape here before the SDK's document listener can give it to a tooltip.
      event.preventDefault();
      close();
    }

    node.addEventListener("keydown", onEscape);
    return () => node.removeEventListener("keydown", onEscape);
  }

  function onPopoverChange(next: boolean, details: ChangeDetails<PopoverOpenChangeReason>) {
    if (
      (next && disabled) ||
      details.reason === "back" ||
      details.reason === "swipe" ||
      (details.reason === "outside-press" &&
        details.event?.target instanceof Node &&
        root?.contains(details.event.target))
    ) {
      details.cancel();
      return;
    }
    if (details.reason === "escape-key") close();
    else setOpen(next);
  }

  function isMobileSheetActive(): boolean {
    return mobileSheet && window.matchMedia("(max-width: 767px)").matches;
  }

  function prefersReducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function panelOffset(): number {
    return placement === "top" ? 4 : -4;
  }

  function popIn(_node: Element) {
    if (prefersReducedMotion()) {
      return {
        duration: prefersReducedMotion() ? 80 : 180,
        easing: quartOut,
        css: (t: number) => `opacity: ${t}; transform: scale(1);`,
      };
    }
    if (isMobileSheetActive()) {
      return {
        duration: 220,
        easing: quartOut,
        css: (t: number) =>
          `opacity: ${t}; transform: translateY(${(1 - t) * 16}px);`,
      };
    }
    return {
      duration: prefersReducedMotion() ? 80 : 180,
      easing: quartOut,
      css: (t: number) =>
        `opacity: ${t}; transform: translateY(${(1 - t) * panelOffset()}px) scale(${0.97 + t * 0.03});`,
    };
  }

  function popOut(_node: Element) {
    if (prefersReducedMotion()) {
      return {
        duration: prefersReducedMotion() ? 60 : 120,
        easing: quartOut,
        css: (t: number) =>
          `opacity: ${t}; transform: scale(1); pointer-events: none;`,
      };
    }
    if (isMobileSheetActive()) {
      return {
        duration: 160,
        easing: quartOut,
        css: (t: number) =>
          `opacity: ${t}; transform: translateY(${(1 - t) * 12}px); pointer-events: none;`,
      };
    }
    return {
      duration: prefersReducedMotion() ? 60 : 120,
      easing: quartOut,
      css: (t: number) =>
        `opacity: ${t}; transform: translateY(${(1 - t) * panelOffset()}px) scale(${0.97 + t * 0.03}); pointer-events: none;`,
    };
  }

  function clampPanel(node: HTMLElement) {
    if (topLayer) {
      // Establish viewport coordinates before the popover enters the top layer.
      // An initial absolute frame can otherwise move the document's scroll anchor.
      const rect = triggerBtn?.getBoundingClientRect();
      Object.assign(node.style, {
        position: "fixed",
        inset: "auto",
        margin: "0",
        left: `${rect?.left ?? PANEL_PAD}px`,
        top: `${rect ? rect.bottom + PANEL_GAP : PANEL_PAD}px`,
        translate: "none",
      });
      if (isMobileSheetActive()) {
        Object.assign(node.style, {
          inset: "auto .75rem calc(.75rem + env(safe-area-inset-bottom))",
          left: ".75rem",
          right: ".75rem",
          top: "auto",
        });
      }
      node.showPopover();
    }
    function adjust() {
      if (!open) return;
      node.style.setProperty("--menu-shift-x", "0px");
      if (isMobileSheetActive()) {
        if (topLayer)
          Object.assign(node.style, {
            position: "fixed",
            margin: "0",
            inset: "auto .75rem calc(.75rem + env(safe-area-inset-bottom))",
            left: ".75rem",
            right: ".75rem",
            top: "auto",
            translate: "none",
          });
        return;
      }
      if (!triggerBtn) return;
      const position = getMenuPlacement(triggerBtn.getBoundingClientRect(), node, window, align);
      sideOverride = position.side;
      placement = position.placement;
      node.style.setProperty("--menu-shift-x", `${position.shift}px`);
      if (topLayer) {
        Object.assign(node.style, {
          position: "fixed",
          inset: "auto",
          margin: "0",
          left: `${position.left}px`,
          top: `${position.top}px`,
          translate: "none",
        });
      }
    }
    const stopWatching = triggerBtn
      ? watchTriggerVisibility(
          triggerBtn,
          node,
          () => setOpen(false),
          root?.querySelector<HTMLElement>(".menu-backdrop") ?? undefined,
        )
      : undefined;
    // Measure the visible panel and clamp it before the first painted frame.
    adjust();
    const raf = requestAnimationFrame(adjust);
    const ro = new ResizeObserver(adjust);
    ro.observe(node);
    ro.observe(document.documentElement);
    window.addEventListener("resize", adjust, { passive: true });
    window.addEventListener("scroll", adjust, { passive: true, capture: true });
    return {
      destroy() {
        stopWatching?.();
        if (topLayer && node.matches(":popover-open")) node.hidePopover();
        cancelAnimationFrame(raf);
        ro.disconnect();
        window.removeEventListener("resize", adjust);
        window.removeEventListener("scroll", adjust, { capture: true });
      },
    };
  }

  function attachPanel(node: HTMLElement) {
    const action = clampPanel(node);
    return () => action.destroy();
  }
  $effect(() => {
    if (!open || panelRole !== "menu" || presentation === "sheet" || !triggerBtn || !menuPanel) return;
    return watchTriggerVisibility(triggerBtn, menuPanel, () => {
      menuController.close({ reason: "focus-out" });
    });
  });
  let menuPanel: HTMLDivElement | null = $state(null);
</script>

{#if panelRole === "menu"}
  <SdkMenu bind:open controller={menuController} {presentation} modal={presentation === "sheet"} onOpenChange={(next) => onopenchange?.(next)}>
    <div bind:this={root} {@attach dismissOnEscape} class={["menu-root", rootClass]}>
      <Tooltip label={tooltip} disabled={open} placement="top" floating>
        <MenuTrigger {disabled} aria-label={label} class={["menu-trigger", triggerClass]}>
          {#snippet render({ props })}
            <button {...props} bind:this={triggerBtn}>
              {@render trigger({ open })}
            </button>
          {/snippet}
        </MenuTrigger>
      </Tooltip>
      <MenuContent aria-label={label} align={align === "left" ? "start" : "end"} sideOffset={PANEL_GAP}
        collisionPadding={PANEL_PAD} class={["menu-panel", "sdk-menu-panel", panelClass]}>
        {#snippet render({ props })}
          <div {...props} bind:this={menuPanel} inert={disabled || !open}>
            {@render content({ close })}
          </div>
        {/snippet}
      </MenuContent>
    </div>
  </SdkMenu>
{:else}
  <Popover bind:open onOpenChange={onPopoverChange} presentation="popover">
    <div bind:this={root} {@attach dismissOnEscape} class={["menu-root", rootClass]}>
      <Tooltip label={tooltip} disabled={open} placement="top" floating>
        <PopoverTrigger
          {disabled}
          aria-label={label}
        >
          {#snippet render({ props })}
            <button {...props} aria-haspopup={panelRole} bind:this={triggerBtn} class={["menu-trigger", triggerClass]}>
              {@render trigger({ open })}
            </button>
          {/snippet}
        </PopoverTrigger>
      </Tooltip>
      {#if open && mobileSheet}
        <button
          type="button"
          class="menu-backdrop"
          aria-label="Close menu"
          onclick={close}
          transition:fade={{ duration: 150, easing: quartOut }}
        ></button>
      {/if}
      {#if open}
        <PopoverContent inline initialFocus="first" finalFocus="none" aria-label={label}>
          {#snippet render({ props })}
            <div
              {...props}
              popover={topLayer ? "manual" : undefined}
              role={panelRole}
              aria-label={label}
              aria-hidden={disabled || !open}
              inert={disabled || !open}
              {@attach attachPanel}
              style="translate: var(--menu-shift-x, 0px) 0;"
              data-placement={placement}
              data-align={sideState}
              data-mobile-sheet={mobileSheet ? "true" : undefined}
              data-top-layer={topLayer ? "true" : undefined}
              in:popIn
              out:popOut
              class={["menu-panel", panelClass]}
            >
              {@render content({ close })}
            </div>
          {/snippet}
        </PopoverContent>
      {/if}
    </div>
  </Popover>
{/if}

<style>
  .menu-root {
    position: relative;
    display: inline-flex;
    flex: none;
  }
  .menu-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    min-height: 1.875rem;
    white-space: nowrap;
    border: 1px solid var(--border);
    border-radius: var(--radius-field);
    background: var(--bg-elev);
    font-weight: 500;
    color: var(--fg);
    cursor: pointer;
    transition:
      transform 160ms,
      background-color 160ms,
      border-color 160ms,
      color 160ms,
      box-shadow 160ms,
      opacity 160ms;
  }
  .menu-trigger:hover {
    background: var(--bg-hover);
  }
  .menu-trigger:active {
    scale: 0.97;
  }
  .menu-trigger:disabled {
    opacity: 0.6;
    pointer-events: none;
  }
  .menu-trigger:focus-visible {
    outline: none;
    border-color: color-mix(in oklch, var(--accent) 60%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 18%, transparent);
  }
  .menu-trigger :global([data-icon]),
  .menu-panel :global([data-icon]) {
    display: block;
    flex: none;
  }
  .menu-panel {
    --menu-panel-radius: var(--radius-menu, var(--radius-panel));
    --menu-panel-padding: 0.25rem;
    --menu-row-edge-radius: max(0.25rem, calc(var(--menu-panel-radius) - var(--menu-panel-padding) - 1px));
    position: absolute;
    z-index: 50;
    display: block;
    border: 1px solid var(--border);
    border-radius: var(--menu-panel-radius);
    padding: var(--menu-panel-padding);
    background: var(--bg-elev);
    color: var(--fg);
    box-shadow: 0 18px 48px rgba(20, 22, 30, 0.1);
    max-width: calc(100vw - 16px);
  }
  .menu-panel :global([data-menu-heading]) {
    padding: 0.375rem 0.625rem 0.125rem;
    font-size: 10.5px;
    font-weight: 500;
    color: var(--fg-subtle);
  }
  .menu-panel :global(:is([role^="menuitem"], [data-menu-row])) {
    border-radius: 0.25rem;
  }
  /* A radio or action group can occupy the whole panel. */
  .menu-panel > :global(:is([role^="menuitem"], [data-menu-row]):first-child),
  .menu-panel > :global(:only-child > :is([role^="menuitem"], [data-menu-row]):first-child) {
    border-start-start-radius: var(--menu-row-edge-radius);
    border-start-end-radius: var(--menu-row-edge-radius);
  }
  .menu-panel > :global(:is([role^="menuitem"], [data-menu-row]):last-child),
  .menu-panel > :global(:only-child > :is([role^="menuitem"], [data-menu-row]):last-child) {
    border-end-start-radius: var(--menu-row-edge-radius);
    border-end-end-radius: var(--menu-row-edge-radius);
  }
  .menu-panel :global(:is([role="menuitemcheckbox"], [role="menuitemradio"], [role="menuitem"][data-button-variant="ghost"], [data-menu-row]):not(:disabled, [aria-disabled="true"]):is(:hover, :focus-visible)) {
    background-color: var(--bg-elev-2);
  }
  .menu-panel :global([role="menuitem"][data-button-variant="destructive-soft"]) {
    background-color: transparent;
  }
  .menu-panel :global([role="menuitem"][data-button-variant="destructive-soft"]:is(:hover, :focus-visible)) {
    background-color: var(--destructive-button-hover-bg);
  }
  .sdk-menu-panel {
    opacity: 1;
    scale: 1;
    transform-origin: var(--transform-origin);
    transition: opacity 160ms var(--ease-ui), scale 160ms var(--ease-ui);
  }
  .sdk-menu-panel:is([data-starting-style], [data-ending-style]) {
    opacity: 0;
    scale: 0.97;
  }
  :global([data-theme="dark"]) .menu-panel {
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
  }
  .menu-panel[data-placement="bottom"] {
    top: calc(100% + 0.25rem);
    transform-origin: 0 0;
  }
  .menu-panel[data-placement="top"] {
    bottom: calc(100% + 0.25rem);
    transform-origin: 0 100%;
  }
  .menu-panel[data-align="left"] {
    left: 0;
    right: auto;
  }
  .menu-panel[data-align="right"] {
    right: 0;
    left: auto;
    transform-origin: 100% 0;
  }
  .menu-panel[data-align="right"][data-placement="top"] {
    transform-origin: 100% 100%;
  }
  .menu-backdrop {
    display: none;
  }
  @media (max-width: 767px) {
    .menu-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 70;
      background: rgb(0 0 0 / 0.4);
    }
    .menu-panel[data-mobile-sheet="true"] {
      --menu-panel-radius: var(--radius-menu, var(--radius-xl));
      position: fixed;
      inset-inline: 0.75rem;
      top: auto;
      bottom: calc(0.75rem + env(safe-area-inset-bottom));
      width: auto;
      max-width: none;
      z-index: 80;
      max-height: 60vh;
      overflow-y: auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .menu-trigger,
    .sdk-menu-panel {
      transition: none;
    }
  }
  @media (forced-colors: active) {
    .menu-trigger:focus-visible {
      outline: 2px solid Highlight;
    }
  }
</style>

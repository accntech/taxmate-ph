<script lang="ts">
  import { getMenuPlacement, type Placement, type Side } from "./menu-placement";
  import type { ChangeDetails } from "@ui-sdk/core";
  import type { PopoverOpenChangeReason } from "@ui-sdk/core/popover";
  import { Menu as SdkMenu, MenuContent, MenuTrigger, createMenuController } from "@ui-sdk/svelte/menu";
  import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/svelte/popover";
  import { menu as menuLayout } from "./menu.styles";

  import * as stylex from "@stylexjs/stylex";
  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { quartOut } from "svelte/easing";
  import { fade } from "svelte/transition";
  import { Tooltip } from "../tooltip";


  type Props = {
    label: string;
    panelRole?: "menu" | "dialog";
    disabled?: boolean;
    align?: Side;
    rootClass?: stylex.StyleXStyles;
    triggerClass?: stylex.StyleXStyles;
    panelClass?: stylex.StyleXStyles;
    mobileSheet?: boolean;
    topLayer?: boolean;
    tooltip?: string;
    onopenchange?: (open: boolean) => void;
    trigger: Snippet<[{ open: boolean }]>;
    content: Snippet<[{ close: () => void }]>;
  };
  let {
    label,
    panelRole = "menu",
    disabled = false,
    align = "left",
    rootClass = null,
    triggerClass = null,
    panelClass = null,
    mobileSheet = false,
    topLayer = false,
    tooltip,
    onopenchange,
    trigger,
    content,
  }: Props = $props();

  const controller = createMenuController();
  const narrow = new MediaQuery("(max-width: 767px)");
  const presentation = $derived(mobileSheet && narrow.current ? "sheet" : "popover");

  let placement = $state<Placement>("bottom");
  let sideOverride = $state<Side | null>(null);
  let sideState = $derived(sideOverride ?? align);

  function getVerticalPositionClass(): stylex.StyleXStyles {
    if (mobileSheet) {
      return placement === "top"
        ? menuLayout.mobileAbove
        : menuLayout.mobileBelow;
    }
    return placement === "top" ? menuLayout.above : menuLayout.below;
  }

  function getHorizontalPositionClass(): stylex.StyleXStyles {
    if (mobileSheet)
      return sideState === "right"
        ? menuLayout.mobileRight
        : menuLayout.mobileLeft;
    return sideState === "right" ? menuLayout.right : menuLayout.left;
  }

  let positionClasses = $derived.by(() => {
    if (mobileSheet) {
      return [
        menuLayout.mobilePosition,
        getVerticalPositionClass(),
        getHorizontalPositionClass(),
      ];
    }
    return [
      menuLayout.desktopPosition,
      getVerticalPositionClass(),
      getHorizontalPositionClass(),
    ];
  });
  let originClass = $derived(
    placement === "top"
      ? sideState === "right"
        ? menuLayout.aboveRightOrigin
        : menuLayout.aboveLeftOrigin
      : sideState === "right"
        ? menuLayout.belowRightOrigin
        : menuLayout.belowLeftOrigin,
  );

  let open = $state(false);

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
    if (panelRole === "menu") controller.close();
    else setOpen(false);
    triggerBtn?.focus();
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
    if (topLayer) node.showPopover();
    function adjust() {
      node.style.setProperty("--menu-shift-x", "0px");
      if (isMobileSheetActive() || !triggerBtn) return;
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
    const raf = requestAnimationFrame(adjust);
    const ro = new ResizeObserver(adjust);
    ro.observe(node);
    ro.observe(document.documentElement);
    window.addEventListener("resize", adjust, { passive: true });
    window.addEventListener("scroll", adjust, { passive: true, capture: true });
    return {
      destroy() {
        if (topLayer && node.matches(":popover-open")) node.hidePopover();
        cancelAnimationFrame(raf);
        ro.disconnect();
        window.removeEventListener("resize", adjust);
        window.removeEventListener("scroll", adjust, { capture: true });
      },
    };
  }
</script>

{#snippet triggerButton()}
  <PopoverTrigger
    {disabled}
    aria-label={label}
    class={[stylex.attrs(menuLayout.trigger, triggerClass).class, "menu-trigger"]}
  >
    {#snippet render({ props })}
      <button {...props} aria-haspopup={panelRole} bind:this={triggerBtn}>
        {@render trigger({ open })}
      </button>
    {/snippet}
  </PopoverTrigger>
{/snippet}

{#if panelRole === "menu"}
  <SdkMenu bind:open {controller} {presentation} modal={presentation === "sheet"} onOpenChange={(next) => onopenchange?.(next)}>
    <div class={[stylex.attrs(menuLayout.root, rootClass).class, "menu-root"]}>
      {#snippet sdkTrigger()}
        <MenuTrigger {disabled} aria-label={label} class={[stylex.attrs(menuLayout.trigger, triggerClass).class, "menu-trigger"]}>
          {#snippet render({ props })}
            <button {...props} bind:this={triggerBtn}>
              {@render trigger({ open })}
            </button>
          {/snippet}
        </MenuTrigger>
      {/snippet}
      {#if tooltip}
        <Tooltip label={tooltip}>
          {@render sdkTrigger()}
        </Tooltip>
      {:else}
        {@render sdkTrigger()}
      {/if}
      <MenuContent aria-label={label} align={align === "left" ? "start" : "end"} sideOffset={4} collisionPadding={8}
        class={[stylex.attrs(menuLayout.panel, panelClass).class, "menu-panel", "sdk-menu-panel"]}>
        {#snippet render({ props })}
          <div {...props} inert={disabled || !open}>
            {@render content({ close })}
          </div>
        {/snippet}
      </MenuContent>
    </div>
  </SdkMenu>
{:else}
  <Popover bind:open onOpenChange={onPopoverChange} presentation="popover">
    <div
      bind:this={root}
      class={[stylex.attrs(menuLayout.root, rootClass).class, "menu-root"]}
    >
      {#if tooltip}
        <Tooltip label={tooltip}>
          {@render triggerButton()}
        </Tooltip>
      {:else}
        {@render triggerButton()}
      {/if}
      {#if open && mobileSheet}
        <button
          type="button"
          class={[stylex.attrs(menuLayout.backdrop).class]}
          aria-label="Close menu"
          onclick={close}
          transition:fade={{ duration: 150, easing: quartOut }}
        ></button>
      {/if}
      {#if open}
        <PopoverContent inline initialFocus="first" finalFocus="none" aria-label={panelRole === "dialog" ? label : undefined}>
          {#snippet render({ props })}
            <div
              {...props}
              popover={topLayer ? "manual" : undefined}
              role={panelRole === "dialog" ? "dialog" : "menu"}
              aria-label={panelRole === "dialog" ? label : undefined}
              aria-hidden={disabled || !open}
              inert={disabled || !open}
              use:clampPanel
              style="translate: var(--menu-shift-x, 0px) 0;"
              data-placement={placement}
              data-align={sideState}
              data-mobile-sheet={mobileSheet ? "true" : undefined}
              in:popIn
              out:popOut
              class={[
                stylex.attrs(menuLayout.panel, originClass, positionClasses, panelClass)
                  .class,
                "menu-panel",
              ]}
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
  @media (prefers-reduced-motion: reduce) {
    .sdk-menu-panel {
      transition: none;
    }
  }

  .menu-root {
    position: relative;
    display: inline-flex;
    flex: none;
  }

  .menu-trigger :global([data-icon]) {
    display: block;
    flex: none;
  }

  .menu-panel {
    position: absolute;
    z-index: 50;
    display: block;
    border-width: 1px;
    border-style: solid;
    border-radius: 0.5rem;
    padding: 0.25rem;
    background: var(--bg-elev);
  }

  .menu-panel[data-placement="bottom"] {
    top: calc(100% + 0.25rem);
  }

  .menu-panel[data-placement="top"] {
    bottom: calc(100% + 0.25rem);
  }

  .menu-panel[data-align="left"] {
    left: 0;
    right: auto;
  }

  .menu-panel[data-align="right"] {
    right: 0;
    left: auto;
  }

  .menu-panel :global([data-icon]) {
    display: block;
    flex: none;
  }

  @media (max-width: 767px) {
    .menu-panel[data-mobile-sheet="true"] {
      position: fixed;
      inset-inline: 0.75rem;
      width: auto;
      top: auto;
      right: 0.75rem;
      bottom: calc(0.75rem + env(safe-area-inset-bottom));
      left: 0.75rem;
      z-index: 80;
      max-height: 60vh;
      overflow-y: auto;
      border-radius: 0.75rem;
    }
  }
</style>

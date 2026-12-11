export type Side = "left" | "right";
export type Placement = "bottom" | "top";

export const PANEL_PAD = 8;
export const PANEL_GAP = 4;

export function getMenuPlacement(
  trigger: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
  panel: Pick<HTMLElement, "offsetWidth" | "offsetHeight">,
  viewport: Pick<Window, "innerWidth" | "innerHeight">,
  align: Side,
) {
  const { offsetWidth: width, offsetHeight: height } = panel;
  const { innerWidth, innerHeight } = viewport;
  const fits = {
    left: trigger.left + width <= innerWidth - PANEL_PAD,
    right: trigger.right - width >= PANEL_PAD,
  };
  const fallback = align === "left" ? "right" : "left";
  const side = fits[align] || !fits[fallback] ? align : fallback;
  const left = side === "right" ? trigger.right - width : trigger.left;
  const overflowingRight = left + width - (innerWidth - PANEL_PAD);
  const shift = overflowingRight > 0 ? -overflowingRight : Math.max(0, PANEL_PAD - left);

  const spaceBelow = innerHeight - trigger.bottom - PANEL_GAP - PANEL_PAD;
  const spaceAbove = trigger.top - PANEL_GAP - PANEL_PAD;
  const placement: Placement =
    spaceBelow < height && spaceAbove > spaceBelow ? "top" : "bottom";
  const top = placement === "top" ? trigger.top - PANEL_GAP - height : trigger.bottom + PANEL_GAP;
  return { side, placement, shift, left: left + shift, top: Math.max(PANEL_PAD, top) };
}

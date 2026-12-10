import * as Option from "effect/Option";
import { onMount } from "svelte";

export function createToggleIndicator(
  getContainer: () => HTMLElement | undefined,
  getButton: (index: number) => HTMLButtonElement | undefined,
  getSelectedIndex: () => number,
) {
  const STRETCH_MS = 120;
  const SNAP_MS = 220;
  const STRETCH_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
  const SNAP_EASING = "cubic-bezier(0.34, 1.56, 0.64, 1)";

  const indicator = $state({ left: 0, width: 0, measured: false, transition: "none" });
  let reduceMotion = false;
  let snapTimer: ReturnType<typeof setTimeout> | undefined;
  let snapFrame: number | undefined;
  let settleFrame: number | undefined;

  function cancelMotion() {
    clearTimeout(snapTimer);
    snapTimer = undefined;
    if (snapFrame !== undefined) cancelAnimationFrame(snapFrame);
    snapFrame = undefined;
    if (settleFrame !== undefined) cancelAnimationFrame(settleFrame);
    settleFrame = undefined;
  }

  // fallow-ignore-next-line complexity
  function rectFor(index: number): Option.Option<{ left: number; width: number }> {
    const container = getContainer();
    const btn = getButton(index);
    if (!btn || !container) return Option.none();
    let left = 0;
    let node: HTMLElement | null = btn;
    while (node && node !== container) {
      left += node.offsetLeft;
      node = node.offsetParent as HTMLElement | null;
    }
    return Option.some({ left, width: btn.offsetWidth });
  }

  function setPill(left: number, width: number) {
    indicator.left = left;
    indicator.width = width;
  }

  function jumpToSelected() {
    const rect = Option.getOrElse(rectFor(getSelectedIndex()), () => ({ left: 0, width: 0 }));
    indicator.transition = "none";
    setPill(rect.left, rect.width);
  }

  function animateTo(index: number) {
    cancelMotion();
    const measurement = rectFor(index);
    if (Option.isNone(measurement)) return;
    const next = measurement.value;

    const hasPrev = indicator.width > 0;
    if (reduceMotion || !hasPrev) {
      indicator.transition = "none";
      setPill(next.left, next.width);
      return;
    }

    const prevLeft = indicator.left;
    const prevRight = indicator.left + indicator.width;
    const stretchLeft = Math.min(prevLeft, next.left);
    const stretchWidth =
      Math.max(prevRight, next.left + next.width) - stretchLeft;

    indicator.transition = `left ${STRETCH_MS}ms ${STRETCH_EASING}, width ${STRETCH_MS}ms ${STRETCH_EASING}`;
    setPill(stretchLeft, stretchWidth);

    snapTimer = setTimeout(() => {
      snapTimer = undefined;
      if (reduceMotion) return;
      snapFrame = requestAnimationFrame(() => {
        snapFrame = undefined;
        if (reduceMotion) return;
        indicator.transition = `left ${SNAP_MS}ms ${SNAP_EASING}, width ${SNAP_MS}ms ${SNAP_EASING}`;
        setPill(next.left, next.width);
      });
    }, STRETCH_MS);
  }

  onMount(() => {
    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    reduceMotion = motionPreference.matches;

    function updateMotionPreference(event: MediaQueryListEvent) {
      reduceMotion = event.matches;
      if (!reduceMotion) return;
      cancelMotion();
      jumpToSelected();
    }

    motionPreference.addEventListener("change", updateMotionPreference);

    jumpToSelected();
    indicator.measured = true;

    const ro = new ResizeObserver(jumpToSelected);
    const container = getContainer();
    if (container) ro.observe(container);

    const start = performance.now();
    const settle = () => {
      jumpToSelected();
      if (!reduceMotion && performance.now() - start < 500) {
        settleFrame = requestAnimationFrame(settle);
      } else settleFrame = undefined;
    };
    if (!reduceMotion) settleFrame = requestAnimationFrame(settle);

    return () => {
      ro.disconnect();
      motionPreference.removeEventListener("change", updateMotionPreference);
      cancelMotion();
    };
  });

  return { indicator, animateTo };
}

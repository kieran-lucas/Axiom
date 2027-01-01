import { useEffect } from "react";
import { markScrollingActive } from "@/lib/aaaFx";

/**
 * Critically-damped 2nd-order spring smooth-wheel driver for discrete Windows mouse wheels.
 * - Zero abrupt velocity jump on notch start, natural rhythmic momentum, silky settling tail.
 * - Instantaneous 0ms direction reversal and native passthrough for Precision Touchpads & scrollbars.
 * - Zero forced layout reads during scroll; signals aaaFx to suppress pointer spotlight mid-scroll.
 */
export function useSmoothWheel(
  ref: React.RefObject<HTMLElement | null>,
  onScrollTop?: (scrollTop: number) => void
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let active = false;
    let targetY = el.scrollTop;
    let currentY = el.scrollTop;
    let velocity = 0;
    let lastWritten = Math.round(el.scrollTop);
    let lastTs = 0;
    let programmatic = false;
    let maxScrollCached = Math.max(0, el.scrollHeight - el.clientHeight);

    const refreshBounds = () => {
      maxScrollCached = Math.max(0, el.scrollHeight - el.clientHeight);
    };
    const ro = new ResizeObserver(refreshBounds);
    ro.observe(el);

    const clamp = (y: number) => Math.max(0, Math.min(maxScrollCached, y));

    // Critically damped spring (omega = 17.5 rad/s -> crisp, rhythmic, zero bounce/overshoot!)
    const OMEGA = 17.5;

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const x = currentY - targetY;
      const expTerm = Math.exp(-OMEGA * dt);
      const nextX = (x + (velocity + OMEGA * x) * dt) * expTerm;
      velocity = (velocity - OMEGA * (velocity + OMEGA * x) * dt) * expTerm;
      currentY = targetY + nextX;

      if (currentY <= 0) {
        currentY = 0;
        velocity = 0;
        targetY = 0;
      } else if (currentY >= maxScrollCached) {
        currentY = maxScrollCached;
        velocity = 0;
        targetY = maxScrollCached;
      }

      if (Math.abs(targetY - currentY) < 0.35 && Math.abs(velocity) < 6) {
        currentY = targetY;
        velocity = 0;
        programmatic = true;
        el.scrollTop = currentY;
        programmatic = false;
        lastWritten = Math.round(currentY);
        onScrollTop?.(currentY);
        active = false;
        rafId = 0;
        return;
      }

      const rounded = Math.round(currentY);
      if (rounded !== lastWritten) {
        programmatic = true;
        el.scrollTop = currentY;
        programmatic = false;
        lastWritten = rounded;
        onScrollTop?.(currentY);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      if (reducedMotion || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      // Pass through inside nested scrollable containers (check scrollHeight BEFORE getComputedStyle!)
      let node = e.target as HTMLElement | null;
      while (node && node !== el) {
        if (node.scrollHeight > node.clientHeight + 2) {
          const overflowY = window.getComputedStyle(node).overflowY;
          if (overflowY === "auto" || overflowY === "scroll") {
            const atTop = node.scrollTop <= 0 && e.deltaY < 0;
            const atBottom =
              node.scrollTop + node.clientHeight >= node.scrollHeight - 1 && e.deltaY > 0;
            if (!atTop && !atBottom) return;
          }
        }
        node = node.parentElement;
      }

      let deltaPx = e.deltaY;
      if (e.deltaMode === 1) deltaPx *= 34;
      else if (e.deltaMode === 2) deltaPx *= el.clientHeight * 0.85;

      // Let high-precision touchpads (continuous sub-36px deltas) glide natively at full hardware Hz
      if (e.deltaMode === 0 && Math.abs(deltaPx) < 36) {
        if (active) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
          active = false;
          velocity = 0;
        }
        markScrollingActive();
        return;
      }

      refreshBounds();
      if (maxScrollCached <= 0) return;

      e.preventDefault();
      markScrollingActive();

      if (!active) {
        currentY = el.scrollTop;
        targetY = currentY;
        velocity = 0;
        lastWritten = Math.round(currentY);
      }

      // Instantaneous reversal: arrest opposite momentum immediately when user flips direction
      if ((deltaPx > 0 && targetY < currentY) || (deltaPx < 0 && targetY > currentY)) {
        targetY = currentY;
        velocity *= 0.15;
      }

      targetY = clamp(targetY + deltaPx * 1.04);

      if (!active) {
        active = true;
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onNativeScroll = () => {
      if (programmatic) return;
      markScrollingActive();
      if (active) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        active = false;
        velocity = 0;
      }
      currentY = el.scrollTop;
      targetY = currentY;
      lastWritten = Math.round(currentY);
      onScrollTop?.(currentY);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scroll", onNativeScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", onNativeScroll);
    };
  }, [ref, onScrollTop]);
}

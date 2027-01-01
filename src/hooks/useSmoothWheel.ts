import { useEffect } from "react";

/**
 * Silky 120Hz critically-damped smooth wheel driver for discrete Windows mouse wheels.
 * - Precision touchpads / small smooth deltas (< 36px) & pinch-zoom pass natively untouched.
 * - Instantaneously interruptible on direction reversal, scrollbar drag, or programmatic scroll.
 * - Zero React re-renders; respects prefers-reduced-motion.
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
    let lastTs = 0;
    let programmatic = false;

    const clamp = (y: number) => {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      return Math.max(0, Math.min(maxScroll, y));
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      // Critically smooth exponential approach (~16.5/s -> snappy, zero sluggish lag, silky tail)
      const alpha = 1 - Math.exp(-dt * 16.5);
      currentY += (targetY - currentY) * alpha;

      if (Math.abs(targetY - currentY) < 0.45) {
        currentY = targetY;
        programmatic = true;
        el.scrollTop = currentY;
        programmatic = false;
        onScrollTop?.(currentY);
        active = false;
        rafId = 0;
        return;
      }

      programmatic = true;
      el.scrollTop = currentY;
      programmatic = false;
      onScrollTop?.(currentY);
      rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      if (reducedMotion || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      // Do not hijack scroll inside nested scrollable panels (check height BEFORE getComputedStyle!)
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

      // Normalize delta to pixels
      let deltaPx = e.deltaY;
      if (e.deltaMode === 1) deltaPx *= 32;
      else if (e.deltaMode === 2) deltaPx *= el.clientHeight * 0.85;

      // Let high-precision touchpads (small continuous sub-36px deltas) glide natively at 120Hz
      if (e.deltaMode === 0 && Math.abs(deltaPx) < 36) {
        if (active) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
          active = false;
        }
        return;
      }

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= 0) return;

      e.preventDefault();

      if (!active) {
        currentY = el.scrollTop;
        targetY = currentY;
      }

      // Instant reversal responsiveness: snap target to current position when user flips direction
      if ((deltaPx > 0 && targetY < currentY) || (deltaPx < 0 && targetY > currentY)) {
        targetY = currentY;
      }

      targetY = clamp(targetY + deltaPx * 0.92);

      if (!active) {
        active = true;
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onNativeScroll = () => {
      if (programmatic) return;
      // Sync immediately if user drags scrollbar thumb or uses keyboard / touchpad
      if (active) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        active = false;
      }
      currentY = el.scrollTop;
      targetY = currentY;
      onScrollTop?.(currentY);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scroll", onNativeScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", onNativeScroll);
    };
  }, [ref, onScrollTop]);
}

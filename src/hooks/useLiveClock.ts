import { useEffect, useRef, useState } from "react";
import type { TimerSnapshot } from "@/types/axiom";

export interface LiveTimerValues {
  sessionStudyMs: number;
  todayStudyMs: number;
  todayRestMs: number;
  /** Anchor info for pure-GPU 120Hz sub-second sweep without causing React re-renders */
  sweepAnchorMs: number;
  sweepAnchorPerf: number;
}

/**
 * Zero-hitch monotonic live clock anchored to Rust's `TimerSnapshot` via `performance.now()`.
 * - React state updates ONLY once per whole second boundary (1Hz instead of 30Hz -> 30x less CPU/GC!).
 * - Sub-second 120Hz Spring-Drive filament motion is driven directly on GPU via DOM refs in `ChronoDigits`.
 */
export function useLiveClock(snapshot: TimerSnapshot | null): LiveTimerValues {
  const anchorPerfRef = useRef<number>(performance.now());
  const snapshotRef = useRef<TimerSnapshot | null>(snapshot);

  const computeAt = (s: TimerSnapshot | null, perfNow: number): LiveTimerValues => {
    if (!s) {
      return {
        sessionStudyMs: 0,
        todayStudyMs: 0,
        todayRestMs: 0,
        sweepAnchorMs: 0,
        sweepAnchorPerf: perfNow,
      };
    }
    const elapsed = s.status === "idle" ? 0 : Math.max(0, perfNow - anchorPerfRef.current);
    const sessionStudyMs = Math.floor(
      s.status === "running" ? s.liveSessionStudyMs + elapsed : s.liveSessionStudyMs
    );
    const todayStudyMs = Math.floor(
      s.status === "running" ? s.liveTodayStudyMs + elapsed : s.liveTodayStudyMs
    );
    const todayRestMs = Math.floor(
      s.status === "paused" ? s.liveTodayRestMs + elapsed : s.liveTodayRestMs
    );
    return {
      sessionStudyMs,
      todayStudyMs,
      todayRestMs,
      sweepAnchorMs: s.liveSessionStudyMs,
      sweepAnchorPerf: anchorPerfRef.current,
    };
  };

  const [values, setValues] = useState<LiveTimerValues>(() =>
    computeAt(snapshot, performance.now())
  );

  useEffect(() => {
    snapshotRef.current = snapshot;
    anchorPerfRef.current = performance.now();
    const initial = computeAt(snapshot, anchorPerfRef.current);
    setValues(initial);

    if (!snapshot || snapshot.status === "idle") {
      return;
    }

    // Align cleanly to exact second boundaries — ZERO wasted intermediate React renders!
    let timerId = 0;
    let cancelled = false;

    const scheduleNextSecond = () => {
      if (cancelled) return;
      const s = snapshotRef.current;
      if (!s || s.status === "idle") return;
      const perf = performance.now();
      const nextVals = computeAt(s, perf);
      const refMs = s.status === "running" ? nextVals.sessionStudyMs : nextVals.todayRestMs;
      const msToNextSec = 1000 - (refMs % 1000) + 12;

      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (document.visibilityState === "visible") {
          setValues(computeAt(snapshotRef.current, performance.now()));
        }
        scheduleNextSecond();
      }, Math.max(50, Math.min(1020, msToNextSec)));
    };

    scheduleNextSecond();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setValues(computeAt(snapshotRef.current, performance.now()));
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [snapshot]);

  return values;
}

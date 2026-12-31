import { useEffect, useRef, useState } from "react";
import type { TimerSnapshot } from "@/types/axiom";

export interface LiveTimerValues {
  sessionStudyMs: number;
  todayStudyMs: number;
  todayRestMs: number;
  /** 0..1 silky continuous sweep across the current 60-second minute (60fps when visible & running) */
  minuteSweep: number;
}

/**
 * Monotonic live clock anchored to Rust's `TimerSnapshot` using `performance.now()`.
 * - Uses 60fps `requestAnimationFrame` ONLY when actively studying AND window is visible
 *   so the Spring-Drive seconds filament glides seamlessly with 0% CPU when idle or hidden.
 */
export function useLiveClock(
  snapshot: TimerSnapshot | null,
  enableSmoothSweep = true
): LiveTimerValues {
  const anchorPerfRef = useRef<number>(performance.now());
  const snapshotRef = useRef<TimerSnapshot | null>(snapshot);

  const computeAt = (s: TimerSnapshot | null, perfNow: number): LiveTimerValues => {
    if (!s) {
      return { sessionStudyMs: 0, todayStudyMs: 0, todayRestMs: 0, minuteSweep: 0 };
    }
    const elapsed = s.status === "idle" ? 0 : Math.max(0, perfNow - anchorPerfRef.current);
    const sessionStudyMs =
      s.status === "running" ? s.liveSessionStudyMs + elapsed : s.liveSessionStudyMs;
    const todayStudyMs =
      s.status === "running" ? s.liveTodayStudyMs + elapsed : s.liveTodayStudyMs;
    const todayRestMs =
      s.status === "paused" ? s.liveTodayRestMs + elapsed : s.liveTodayRestMs;
    const minuteSweep = ((sessionStudyMs % 60_000) / 60_000);
    return {
      sessionStudyMs: Math.floor(sessionStudyMs),
      todayStudyMs: Math.floor(todayStudyMs),
      todayRestMs: Math.floor(todayRestMs),
      minuteSweep,
    };
  };

  const [values, setValues] = useState<LiveTimerValues>(() =>
    computeAt(snapshot, performance.now())
  );

  useEffect(() => {
    snapshotRef.current = snapshot;
    anchorPerfRef.current = performance.now();
    setValues(computeAt(snapshot, anchorPerfRef.current));

    if (!snapshot || snapshot.status === "idle") {
      return;
    }

    if (snapshot.status === "running" && enableSmoothSweep) {
      let rafId = 0;
      let lastCommit = 0;
      const tick = (now: number) => {
        if (document.visibilityState === "visible") {
          // 30-60fps silky sweep; only trigger React state when visible
          if (now - lastCommit >= 33) {
            lastCommit = now;
            setValues(computeAt(snapshotRef.current, performance.now()));
          }
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }

    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setValues(computeAt(snapshotRef.current, performance.now()));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [snapshot, enableSmoothSweep]);

  return values;
}

import { useEffect, useRef, useState } from "react";
import type { TimerSnapshot } from "@/types/axiom";

export interface LiveTimerValues {
  sessionStudyMs: number;
  todayStudyMs: number;
  todayRestMs: number;
}

/**
 * Smoothly interpolates live study/rest milliseconds between Rust backend snapshots
 * using monotonic `performance.now()` (never drifts from JS setInterval or system clock jumps).
 */
export function useLiveClock(snapshot: TimerSnapshot | null): LiveTimerValues {
  const anchorPerfRef = useRef<number>(performance.now());
  const snapshotRef = useRef<TimerSnapshot | null>(snapshot);

  const [values, setValues] = useState<LiveTimerValues>(() => ({
    sessionStudyMs: snapshot?.liveSessionStudyMs ?? 0,
    todayStudyMs: snapshot?.liveTodayStudyMs ?? 0,
    todayRestMs: snapshot?.liveTodayRestMs ?? 0,
  }));

  useEffect(() => {
    snapshotRef.current = snapshot;
    anchorPerfRef.current = performance.now();
    if (!snapshot) {
      setValues({ sessionStudyMs: 0, todayStudyMs: 0, todayRestMs: 0 });
      return;
    }
    setValues({
      sessionStudyMs: snapshot.liveSessionStudyMs,
      todayStudyMs: snapshot.liveTodayStudyMs,
      todayRestMs: snapshot.liveTodayRestMs,
    });

    if (snapshot.status === "idle") {
      return;
    }

    const id = window.setInterval(() => {
      const s = snapshotRef.current;
      if (!s || s.status === "idle") return;
      const elapsed = Math.max(0, Math.floor(performance.now() - anchorPerfRef.current));
      if (s.status === "running") {
        setValues({
          sessionStudyMs: s.liveSessionStudyMs + elapsed,
          todayStudyMs: s.liveTodayStudyMs + elapsed,
          todayRestMs: s.liveTodayRestMs,
        });
      } else if (s.status === "paused") {
        setValues({
          sessionStudyMs: s.liveSessionStudyMs,
          todayStudyMs: s.liveTodayStudyMs,
          todayRestMs: s.liveTodayRestMs + elapsed,
        });
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [snapshot]);

  return values;
}

import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Play, Pause, Square, Maximize2, X } from "lucide-react";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/tokens.css";

import { api } from "@/lib/api";
import { useLiveClock } from "@/hooks/useLiveClock";
import { formatClockHMS } from "@/lib/format";
import type { DashboardBundle, Subject, TimerSnapshot } from "@/types/axiom";

const MiniHudApp: React.FC = () => {
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const live = useLiveClock(timer);

  const load = useCallback(async () => {
    try {
      const [b, subjs, cfg] = await Promise.all([
        api.getDashboardBundle(),
        api.listSubjects(true),
        api.getSettings(),
      ]);
      setBundle(b);
      setTimer(b.timer);
      setSubjects(subjs);
      const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const resolved = cfg.theme === "system" ? (sysDark ? "dark" : "light") : cfg.theme;
      setTheme(resolved);
      document.documentElement.setAttribute("data-theme", resolved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
    let unTimer: (() => void) | null = null;
    let unData: (() => void) | null = null;
    (async () => {
      unTimer = await listen<TimerSnapshot>("axiom://timer-updated", (ev) => {
        setTimer(ev.payload);
      });
      unData = await listen<number>("axiom://data-changed", () => {
        load();
      });
    })();
    return () => {
      unTimer?.();
      unData?.();
    };
  }, [load]);

  const isRunning = timer?.status === "running";
  const isPaused = timer?.status === "paused";
  const isIdle = !timer || timer.status === "idle";
  const subject = subjects.find((s) => s.id === timer?.subjectId);
  const displayMs = isIdle ? live.todayStudyMs : live.sessionStudyMs;
  const clock = formatClockHMS(displayMs);

  const maxMin = bundle?.todayEval.tiers[bundle.todayEval.tiers.length - 1]?.minMinutes ?? 480;
  const progressPct = Math.min(100, (live.todayStudyMs / Math.max(1, maxMin * 60_000)) * 100);
  const tierColor = bundle?.todayEval.currentTierColor ?? "var(--accent)";

  return (
    <div className="w-full h-full p-1.5 flex items-center justify-center">
      <div
        className="relative w-full h-full rounded-xl overflow-hidden flex items-center justify-between px-3 gap-2 select-none"
        style={{
          background:
            theme === "dark" ? "rgba(30, 34, 43, 0.96)" : "rgba(255, 254, 250, 0.97)",
          border: `1px solid ${isRunning ? "var(--accent-border)" : "var(--border-subtle)"}`,
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
        }}
      >
        {/* Drag handle region */}
        <div
          data-tauri-drag-region
          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-grab active:cursor-grabbing"
        >
          <span
            data-tauri-drag-region
            className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? "animate-axiom-breathe" : ""}`}
            style={{
              background: isRunning
                ? "var(--accent)"
                : isPaused
                  ? "var(--text-secondary)"
                  : "var(--text-tertiary)",
            }}
          />
          <div data-tauri-drag-region className="min-w-0">
            <div
              data-tauri-drag-region
              className="font-clock text-[19px] font-medium leading-none tracking-[-0.02em]"
              style={{ color: "var(--text-primary)" }}
            >
              {clock.full}
            </div>
            <div
              data-tauri-drag-region
              className="text-[10.5px] truncate mt-1 flex items-center gap-1"
              style={{ color: "var(--text-tertiary)" }}
            >
              {subject && (
                <span
                  data-tauri-drag-region
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: subject.color }}
                />
              )}
              <span data-tauri-drag-region className="truncate">
                {subject
                  ? subject.name
                  : isIdle
                    ? "Hôm nay · Sẵn sàng"
                    : isRunning
                      ? "Đang học"
                      : "Tạm dừng"}
              </span>
            </div>
          </div>
        </div>

        {/* Tactile Mini Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => api.timerToggle().catch(() => {})}
            className="w-7 h-7 rounded-lg ax-btn-primary flex items-center justify-center cursor-pointer"
            title={isRunning ? "Tạm dừng" : "Bắt đầu / Tiếp tục"}
          >
            {isRunning ? <Pause size={12.5} fill="currentColor" /> : <Play size={12.5} fill="currentColor" />}
          </button>

          {!isIdle && (
            <button
              type="button"
              onClick={() => api.timerStop().catch(() => {})}
              className="w-7 h-7 rounded-lg ax-btn-subtle flex items-center justify-center cursor-pointer"
              title="Kết thúc & lưu phiên"
            >
              <Square size={11} fill="currentColor" />
            </button>
          )}

          <button
            type="button"
            onClick={() => api.showMainWindow().catch(() => {})}
            className="w-6 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
            title="Mở cửa sổ chính Axiom"
          >
            <Maximize2 size={12} />
          </button>
          <button
            type="button"
            onClick={() => getCurrentWindow().hide().catch(() => {})}
            className="w-6 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
            title="Ẩn cửa sổ Mini"
          >
            <X size={13} />
          </button>
        </div>

        {/* Subtle 2px bottom daily tier progress filament */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[2px]"
          style={{ background: "var(--border-hairline)" }}
        >
          <div
            className="h-full transition-[width] duration-300"
            style={{ width: `${progressPct}%`, background: tierColor }}
          />
        </div>
      </div>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MiniHudApp />
  </React.StrictMode>
);

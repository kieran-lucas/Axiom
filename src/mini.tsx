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
import { installAaaInteractions, playUiSound, setUiSoundEnabled } from "@/lib/aaaFx";
import { formatClockHMS } from "@/lib/format";
import type { DashboardBundle, Subject, TimerSnapshot } from "@/types/axiom";

const MiniHudApp: React.FC = () => {
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [showToday, setShowToday] = useState(false);
  const live = useLiveClock(timer);

  useEffect(() => {
    installAaaInteractions();
  }, []);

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
      setUiSoundEnabled(cfg.soundEffectsEnabled ?? true);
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
  const displayMs = isIdle || showToday ? live.todayStudyMs : live.sessionStudyMs;
  const clock = formatClockHMS(displayMs);

  const maxMin = bundle?.todayEval.tiers[bundle.todayEval.tiers.length - 1]?.minMinutes ?? 480;
  const progressPct = Math.min(100, (live.todayStudyMs / Math.max(1, maxMin * 60_000)) * 100);
  const tierColor = bundle?.todayEval.currentTierColor ?? "var(--accent)";

  return (
    <div className="w-full h-full p-1.5 flex items-center justify-center">
      <div
        className="relative w-full h-full rounded-2xl overflow-hidden flex items-center justify-between px-3.5 gap-2 select-none transition-all duration-200"
        style={{
          background:
            theme === "dark"
              ? "linear-gradient(180deg, rgba(25, 38, 56, 0.96) 0%, rgba(15, 23, 34, 0.97) 100%)"
              : "linear-gradient(180deg, rgba(255, 255, 255, 0.97) 0%, rgba(236, 246, 254, 0.98) 100%)",
          border: `1px solid ${isRunning ? "var(--accent-border)" : "var(--border-subtle)"}`,
          boxShadow: isRunning
            ? "inset 0 1px 0 rgba(186,230,253,0.22), 0 10px 28px rgba(4, 20, 42, 0.4), 0 0 18px var(--accent-glow)"
            : "inset 0 1px 0 rgba(186,230,253,0.14), 0 8px 24px rgba(4, 20, 42, 0.28)",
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
            <button
              type="button"
              onClick={() => !isIdle && setShowToday((v) => !v)}
              onDoubleClick={() => api.showMainWindow().catch(() => {})}
              className="font-clock text-[19.5px] font-semibold leading-none tracking-[-0.02em] bg-transparent border-0 p-0 text-left cursor-pointer"
              style={{ color: "var(--text-primary)" }}
              title={!isIdle ? "Nhấp để đổi Phiên này / Tổng hôm nay · Nhấp đúp mở Axiom" : "Nhấp đúp để mở Axiom"}
            >
              {clock.full}
            </button>
            <div
              data-tauri-drag-region
              className="text-[10.5px] truncate mt-1 flex items-center gap-1"
              style={{ color: "var(--text-secondary)" }}
            >
              {subject && (
                <span
                  data-tauri-drag-region
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: subject.color }}
                />
              )}
              <span data-tauri-drag-region className="truncate">
                {showToday && !isIdle
                  ? "Tổng hôm nay"
                  : subject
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
            data-sound-custom="true"
            onClick={() => {
              playUiSound(isRunning ? "pause" : "start");
              api.timerToggle().catch(() => {});
            }}
            className="w-7.5 h-7.5 rounded-full ax-btn-primary flex items-center justify-center cursor-pointer"
            title={isRunning ? "Tạm dừng" : "Bắt đầu / Tiếp tục"}
          >
            {isRunning ? (
              <Pause size={12.5} fill="currentColor" />
            ) : (
              <Play size={12.5} fill="currentColor" />
            )}
          </button>

          {!isIdle && (
            <button
              type="button"
              data-sound-custom="true"
              onClick={() => {
                playUiSound("stop");
                api.timerStop().catch(() => {});
              }}
              className="w-7.5 h-7.5 rounded-full ax-btn-subtle flex items-center justify-center cursor-pointer"
              title="Kết thúc & lưu phiên"
            >
              <Square size={10.5} fill="currentColor" />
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

        {/* 2.5px glowing bottom daily tier progress filament (GPU scaleX only) */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[2.5px] overflow-hidden"
          style={{ background: "var(--border-hairline)" }}
        >
          <div
            className="w-full h-full origin-left transition-transform duration-300"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100)).toFixed(4)})`,
              background: tierColor,
              boxShadow: progressPct > 0 ? `0 0 8px ${tierColor}` : "none",
            }}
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

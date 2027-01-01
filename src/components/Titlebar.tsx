import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Minus,
  Square,
  Copy,
  X,
  Search,
  PictureInPicture2,
  Sun,
  Moon,
  Maximize,
  Minimize,
  Sparkles,
  Shuffle,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { useLiveClock } from "@/hooks/useLiveClock";
import { DRAGON_SKILLS, summonAzureDragon, type DragonSkillId } from "@/components/AzureDragonPet";
import { formatClockHMS } from "@/lib/format";
import type { TimerSnapshot } from "@/types/axiom";

export const AxiomMark: React.FC<{ size?: number; active?: boolean }> = React.memo(
  ({ size = 18, active = false }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9.2"
        stroke="var(--accent)"
        strokeWidth={active ? "1.85" : "1.6"}
        strokeDasharray="51 7"
        strokeDashoffset="-15"
        strokeLinecap="round"
      />
      <path
        d="M12 6.6L8.3 16.4M12 6.6L15.7 16.4M9.8 13.4H14.2"
        stroke="var(--text-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="17.2" r="1.3" fill="var(--accent)" />
    </svg>
  )
);

/** Isolated 1Hz pill in Titlebar when studying on a non-Dashboard tab (zero Titlebar re-render!) */
const TitlebarLivePill: React.FC<{ timer: TimerSnapshot; onReturn: () => void }> = React.memo(
  ({ timer, onReturn }) => {
    const live = useLiveClock(timer);
    const isRunning = timer.status === "running";
    return (
      <button
        type="button"
        onClick={onReturn}
        className="h-[24px] px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-mono-num cursor-pointer transition-all hover:brightness-110 active:scale-95"
        style={{
          background: isRunning ? "var(--accent-soft)" : "var(--bg-hover)",
          border: `1px solid ${isRunning ? "var(--accent-border)" : "var(--border-hairline)"}`,
          color: isRunning ? "var(--accent)" : "var(--text-secondary)",
        }}
        title="Quay lại bộ đếm thời gian trên Hôm nay"
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${isRunning ? "animate-axiom-breathe" : ""}`}
          style={{ background: isRunning ? "var(--accent)" : "var(--text-tertiary)" }}
        />
        <span>{formatClockHMS(live.sessionStudyMs).full}</span>
      </button>
    );
  }
);

export const Titlebar: React.FC = React.memo(() => {
  const { dashboard, settings, resolvedTheme, updateSettings } = useAppData();
  const { timer } = useTimer();
  const { activeTab, setActiveTab, setCommandOpen, fullscreen, toggleFullscreen } = useUiShell();
  const [maximized, setMaximized] = useState(true);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const skillMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!skillMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (skillMenuRef.current && !skillMenuRef.current.contains(e.target as Node)) {
        setSkillMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSkillMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [skillMenuOpen]);

  const castSkill = (skill: DragonSkillId | "random") => {
    setSkillMenuOpen(false);
    summonAzureDragon({ skill, energized: true, withSound: true });
  };

  useEffect(() => {
    const win = getCurrentWindow();
    win.isMaximized().then(setMaximized).catch(() => {});
    const unlistenPromise = win.onResized(async () => {
      try {
        setMaximized(await win.isMaximized());
      } catch {
        // ignore
      }
    });
    return () => {
      unlistenPromise.then((u) => u()).catch(() => {});
    };
  }, []);

  const appWin = getCurrentWindow();
  const isRunning = timer?.status === "running";
  const isStudying = timer && timer.status !== "idle";

  return (
    <header
      data-tauri-drag-region
      className="h-[40px] shrink-0 grid grid-cols-[1fr_auto_1fr] items-center px-3 select-none border-b"
      style={{
        background: "var(--bg-sidebar)",
        borderColor: "var(--border-hairline)",
        boxShadow: "var(--bevel-top)",
      }}
    >
      {/* Left: Brand, Active Phase Whisper & Off-Tab Live Pill */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
        <div data-tauri-drag-region className="flex items-center gap-2 pl-1">
          <AxiomMark size={17.5} active={isRunning} />
          <span
            data-tauri-drag-region
            className="text-[12.5px] font-semibold tracking-[0.06em] uppercase"
            style={{ color: "var(--text-primary)" }}
          >
            Axiom
          </span>
        </div>
        {dashboard?.activeStandard && (
          <span
            data-tauri-drag-region
            className="hidden sm:inline-flex items-center gap-1.5 text-[11.5px] pl-2.5 border-l truncate max-w-[220px]"
            style={{
              color: "var(--text-secondary)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${isRunning ? "animate-axiom-breathe" : ""}`}
              style={{
                background: isRunning ? "var(--accent)" : dashboard.todayEval.currentTierColor,
              }}
            />
            <span className="truncate">{dashboard.activeStandard.name}</span>
          </span>
        )}
        {isStudying && activeTab !== "dashboard" && (
          <TitlebarLivePill timer={timer} onReturn={() => setActiveTab("dashboard")} />
        )}
      </div>

      {/* Center: Recessed Raycast-style Quick Command Trigger */}
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="h-[26px] px-3 rounded-lg flex items-center gap-2 text-[11.5px] transition-all cursor-pointer hover:border-[var(--border-subtle)] active:scale-[0.985]"
        style={{
          background: "var(--bg-input)",
          color: "var(--text-tertiary)",
          border: "1px solid var(--border-hairline)",
          boxShadow: "inset 0 1px 2px rgba(10, 40, 80, 0.1)",
        }}
        title="Mở bảng lệnh nhanh (Ctrl+K)"
      >
        <Search size={12} />
        <span className="hidden md:inline">Lệnh nhanh, chuyển mục, thêm việc…</span>
        <span className="ax-kbd ml-2">Ctrl K</span>
      </button>

      {/* Right: Dragon Skills + Theme + Mini HUD + Fullscreen (F11) + Native Window Controls */}
      <div className="flex items-center justify-end gap-0.5">
        {(settings.dragonCompanionEnabled ?? true) && (
          <div className="relative" ref={skillMenuRef}>
            <button
              type="button"
              aria-expanded={skillMenuOpen}
              onClick={() => setSkillMenuOpen((o) => !o)}
              className="h-[27px] px-2 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] cursor-pointer"
              style={
                skillMenuOpen
                  ? { color: "var(--accent)", background: "var(--accent-soft)" }
                  : undefined
              }
              title="Chọn chiêu thức Song Long Đại Chiến"
            >
              <Sparkles size={13} style={{ color: "var(--accent)" }} />
              <span className="hidden xl:inline">Song Long</span>
            </button>

            {skillMenuOpen && (
              <div className="ax-popover absolute right-0 mt-2 w-[548px] max-w-[92vw] rounded-xl p-2 z-50 animate-axiom-in">
                <div
                  className="px-2 py-1.5 flex items-center justify-between border-b mb-1.5"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                      style={{ color: "var(--accent)" }}
                    >
                      Thập Đại Long Kỹ
                    </span>
                    <span
                      className="text-[10.5px] font-mono-num px-1.5 py-0.5 rounded"
                      style={{
                        background: "var(--bg-hover)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      {DRAGON_SKILLS.length} chiêu
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => castSkill("random")}
                    className="ax-btn-ghost h-6 px-2 rounded-md text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Shuffle size={11} /> Đổi chiêu ngẫu nhiên
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1">
                  {DRAGON_SKILLS.map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => castSkill(sk.id)}
                      className="w-full px-2.5 py-2 rounded-lg ax-btn-ghost text-left flex items-start gap-2 cursor-pointer"
                    >
                      <span
                        className="mt-0.5 text-[9.5px] font-mono-num font-semibold px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          background: `${sk.accent}22`,
                          color: "var(--accent)",
                          border: `1px solid ${sk.accent}44`,
                        }}
                      >
                        {sk.numeral}
                      </span>
                      <span className="min-w-0">
                        <span
                          className="block text-[12px] font-medium leading-tight truncate"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {sk.name}
                        </span>
                        <span
                          className="block text-[10.5px] mt-0.5 leading-snug line-clamp-2"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {sk.subtitle}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() =>
            updateSettings({
              ...settings,
              theme: resolvedTheme === "dark" ? "light" : "dark",
            })
          }
          className="h-[27px] px-2 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] cursor-pointer"
          title={
            resolvedTheme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"
          }
        >
          {resolvedTheme === "dark" ? <Sun size={13.5} /> : <Moon size={13.5} />}
          <span className="hidden lg:inline">{resolvedTheme === "dark" ? "Sáng" : "Tối"}</span>
        </button>

        <button
          type="button"
          onClick={() => api.toggleMiniWindow().catch(() => {})}
          className="h-[27px] px-2 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] cursor-pointer"
          title="Bật/tắt cửa sổ Mini nổi (Ctrl+Alt+M)"
        >
          <PictureInPicture2 size={13.5} />
          <span className="hidden lg:inline">Mini</span>
        </button>

        <button
          type="button"
          aria-pressed={fullscreen}
          onClick={() => void toggleFullscreen()}
          className="w-7.5 h-[27px] rounded-md ax-btn-ghost flex items-center justify-center mr-1 cursor-pointer"
          style={fullscreen ? { color: "var(--accent)", background: "var(--accent-soft)" } : undefined}
          aria-label={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
          title={fullscreen ? "Thoát toàn màn hình (F11)" : "Chế độ toàn màn hình (F11)"}
        >
          {fullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
        </button>

        <button
          type="button"
          onClick={() => appWin.minimize()}
          className="w-8 h-[28px] rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          aria-label="Thu nhỏ"
          title="Thu nhỏ"
        >
          <Minus size={13.5} />
        </button>
        {!fullscreen && (
          <button
            type="button"
            onClick={() => appWin.toggleMaximize()}
            className="w-8 h-[28px] rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
            aria-label={maximized ? "Khôi phục kích thước" : "Phóng to"}
            title={maximized ? "Khôi phục" : "Phóng to"}
          >
            {maximized ? <Copy size={12} /> : <Square size={11.5} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => appWin.close()}
          className="w-8 h-[28px] rounded-md flex items-center justify-center transition-colors cursor-pointer hover:bg-[#e11d48] hover:text-white"
          style={{ color: "var(--text-secondary)" }}
          aria-label="Đóng xuống khay hệ thống"
          title="Đóng (ẩn xuống khay hệ thống)"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
});

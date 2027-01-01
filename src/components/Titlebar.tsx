import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Minus,
  Square,
  Copy,
  X,
  Target,
  PictureInPicture2,
  Sun,
  Moon,
  Maximize,
  Minimize,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";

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

export const Titlebar: React.FC = React.memo(() => {
  const { dashboard, settings, resolvedTheme, updateSettings } = useAppData();
  const { timer } = useTimer();
  const { milestonesOpen, setMilestonesOpen, fullscreen, toggleFullscreen } = useUiShell();
  const [maximized, setMaximized] = useState(true);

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

  return (
    <header
      data-tauri-drag-region
      className="h-[40px] shrink-0 flex items-center justify-between px-3 select-none border-b relative z-20"
      style={{
        background: "var(--bg-titlebar)",
        backdropFilter: "blur(14px) saturate(135%)",
        WebkitBackdropFilter: "blur(14px) saturate(135%)",
        borderColor: "var(--border-hairline)",
        boxShadow: "var(--bevel-top)",
      }}
    >
      {/* Left: Brand & Active Goal Standard Pill */}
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
          <button
            type="button"
            onClick={() => setMilestonesOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 text-[11.5px] pl-2.5 pr-2 py-1 rounded-md border-l truncate max-w-[240px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              color: "var(--text-secondary)",
              borderColor: "var(--border-hairline)",
            }}
            title="Chỉnh sửa hoặc đổi các mốc mục tiêu"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                background: isRunning ? "var(--accent)" : dashboard.todayEval.currentTierColor,
                boxShadow: isRunning ? "0 0 6px var(--accent)" : "none",
              }}
            />
            <span className="truncate">{dashboard.activeStandard.name}</span>
          </button>
        )}
      </div>

      {/* Right: Milestones + Theme + Mini HUD + Fullscreen + Window Controls */}
      <div className="flex items-center justify-end gap-0.5">
        <button
          type="button"
          onClick={() => setMilestonesOpen(true)}
          className="h-[27px] px-2.5 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] cursor-pointer"
          style={
            milestonesOpen
              ? { color: "var(--accent)", background: "var(--accent-soft)" }
              : undefined
          }
          title="Quản lý các mốc mục tiêu học tập"
        >
          <Target size={13} style={{ color: "var(--accent)" }} />
          <span className="hidden md:inline">Mốc mục tiêu</span>
        </button>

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

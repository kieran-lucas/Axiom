import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X, Search, PictureInPicture2, Sun, Moon } from "lucide-react";
import { api } from "@/lib/api";
import { useAxiom } from "@/context/AxiomContext";

export const AxiomMark: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle
      cx="12"
      cy="12"
      r="9.2"
      stroke="var(--accent)"
      strokeWidth="1.6"
      strokeDasharray="51 7"
      strokeDashoffset="-15"
      strokeLinecap="round"
    />
    <path
      d="M12 6.6L8.3 16.4M12 6.6L15.7 16.4M9.8 13.4H14.2"
      stroke="var(--text-primary)"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="17.2" r="1.25" fill="var(--accent)" />
  </svg>
);

export const Titlebar: React.FC = () => {
  const { dashboard, setCommandOpen, settings, resolvedTheme, updateSettings } = useAxiom();
  const [maximized, setMaximized] = useState(false);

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

  return (
    <header
      data-tauri-drag-region
      className="h-[38px] shrink-0 flex items-center justify-between px-3 select-none border-b"
      style={{
        background: "var(--bg-sidebar)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Left: Brand & Active Phase Whisper */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
        <div data-tauri-drag-region className="flex items-center gap-2 pl-1">
          <AxiomMark size={17} />
          <span
            data-tauri-drag-region
            className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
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
              color: "var(--text-tertiary)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: dashboard.todayEval.currentTierColor }}
            />
            <span className="truncate">{dashboard.activeStandard.name}</span>
          </span>
        )}
      </div>

      {/* Center: Quick Command Bar Trigger */}
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="h-[25px] px-2.5 rounded-md flex items-center gap-2 text-[11.5px] transition-colors cursor-pointer"
        style={{
          background: "var(--bg-hover)",
          color: "var(--text-tertiary)",
          border: "1px solid var(--border-hairline)",
        }}
        title="Mở bảng lệnh nhanh (Ctrl+K)"
      >
        <Search size={12} />
        <span className="hidden md:inline">Tìm nhanh hoặc thực thi lệnh…</span>
        <span className="ax-kbd ml-2">Ctrl K</span>
      </button>

      {/* Right: Theme + Mini HUD + Window Controls */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() =>
            updateSettings({
              ...settings,
              theme: resolvedTheme === "dark" ? "light" : "dark",
            })
          }
          className="h-[26px] px-2 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] cursor-pointer"
          title={resolvedTheme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
        >
          {resolvedTheme === "dark" ? <Sun size={13.5} /> : <Moon size={13.5} />}
          <span className="hidden lg:inline">{resolvedTheme === "dark" ? "Sáng" : "Tối"}</span>
        </button>

        <button
          type="button"
          onClick={() => api.toggleMiniWindow().catch(() => {})}
          className="h-[26px] px-2 rounded-md ax-btn-ghost flex items-center gap-1.5 text-[11.5px] mr-1 cursor-pointer"
          title="Bật/tắt cửa sổ Mini nổi (Ctrl+Alt+M)"
        >
          <PictureInPicture2 size={13.5} />
          <span className="hidden lg:inline">Mini</span>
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
        <button
          type="button"
          onClick={() => appWin.toggleMaximize()}
          className="w-8 h-[28px] rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          aria-label={maximized ? "Khôi phục kích thước" : "Phóng to"}
          title={maximized ? "Khôi phục" : "Phóng to"}
        >
          {maximized ? <Copy size={12} /> : <Square size={11.5} />}
        </button>
        <button
          type="button"
          onClick={() => appWin.close()}
          className="w-8 h-[28px] rounded-md flex items-center justify-center transition-colors cursor-pointer hover:bg-[#c8473e] hover:text-white"
          style={{ color: "var(--text-secondary)" }}
          aria-label="Đóng xuống khay hệ thống"
          title="Đóng (ẩn xuống khay hệ thống)"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
};

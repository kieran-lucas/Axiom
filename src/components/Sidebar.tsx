import React, { useMemo, useState } from "react";
import {
  Clock,
  CalendarRange,
  BarChart3,
  SlidersHorizontal,
  Settings,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  FolderKanban,
} from "lucide-react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { useLiveClock } from "@/hooks/useLiveClock";
import { playUiSound } from "@/lib/aaaFx";
import { formatClockHMS } from "@/lib/format";
import type { NavTab, Subject, TimerSnapshot } from "@/types/axiom";

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortcut: string;
  icon: React.FC<{ size?: number; strokeWidth?: number }>;
}> = [
  { id: "dashboard", label: "Hôm nay", shortcut: "Alt 1", icon: Clock },
  { id: "planner", label: "Kế hoạch", shortcut: "Alt 2", icon: CalendarRange },
  { id: "analytics", label: "Phân tích", shortcut: "Alt 3", icon: BarChart3 },
  { id: "standards", label: "Tiêu chuẩn", shortcut: "Alt 4", icon: SlidersHorizontal },
];

/**
 * Isolated 1Hz Live Timer Capsule inside Sidebar.
 * Prevents the entire Sidebar (nav items, subjects, theme controls) from re-rendering every second!
 */
const SidebarTimerCapsule: React.FC<{
  timer: TimerSnapshot;
  subject: Subject | undefined;
  collapsed: boolean;
  onOpenDashboard: () => void;
}> = React.memo(({ timer, subject, collapsed, onOpenDashboard }) => {
  const live = useLiveClock(timer);
  const isRunning = timer.status === "running";

  return (
    <button
      type="button"
      onClick={onOpenDashboard}
      className="mb-1 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer active:scale-[0.98]"
      style={{
        background: isRunning ? "var(--accent-soft)" : "var(--bg-surface)",
        border: `1px solid ${isRunning ? "var(--accent-border)" : "var(--border-hairline)"}`,
        boxShadow: "var(--bevel-top)",
      }}
      title="Quay lại bộ đếm thời gian"
    >
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? "animate-axiom-breathe" : ""}`}
          style={{ background: isRunning ? "var(--accent)" : "var(--text-tertiary)" }}
        />
        {!collapsed && (
          <span className="font-mono-num text-[13px] font-semibold">
            {formatClockHMS(live.sessionStudyMs).full}
          </span>
        )}
      </div>
      {!collapsed && subject && (
        <div
          className="text-[11px] truncate mt-0.5 pl-4"
          style={{ color: "var(--text-secondary)" }}
        >
          {subject.name}
        </div>
      )}
    </button>
  );
});

export const Sidebar: React.FC = React.memo(() => {
  const { subjects, settings, resolvedTheme, updateSettings } = useAppData();
  const { timer } = useTimer();
  const { activeTab, setActiveTab, focusMode, setSubjectModalOpen } = useUiShell();
  const [collapsed, setCollapsed] = useState(false);

  const activeNavIndex = NAV_ITEMS.findIndex((n) => n.id === activeTab);
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === timer?.subjectId),
    [subjects, timer?.subjectId]
  );

  const isRunning = timer?.status === "running";
  const isPaused = timer?.status === "paused";

  const toggleTheme = () => {
    playUiSound("tap");
    const next = resolvedTheme === "dark" ? "light" : "dark";
    updateSettings({ ...settings, theme: next });
  };

  return (
    <aside
      className="shrink-0 flex flex-col justify-between select-none overflow-hidden transition-[width,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
      style={{
        width: focusMode ? 0 : collapsed ? 60 : 228,
        opacity: focusMode ? 0 : 1,
        pointerEvents: focusMode ? "none" : "auto",
        background: "var(--bg-sidebar)",
        borderRight: focusMode ? "none" : "1px solid var(--border-hairline)",
      }}
    >
      {/* Top navigation with GPU spring-gliding liquid indicator */}
      <div className="p-2.5 flex flex-col gap-1 min-w-[60px]">
        <div className="relative flex flex-col gap-1">
          {activeNavIndex >= 0 && (
            <div
              className="pointer-events-none absolute left-0 right-0 h-[36px] rounded-lg"
              style={{
                background: "var(--nav-active-bg)",
                boxShadow: "var(--nav-active-shadow)",
                transform: `translate3d(0, ${activeNavIndex * 40}px, 0)`,
                transition: "transform 280ms var(--ease-spring)",
                willChange: "transform",
              }}
            >
              <span
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full"
                style={{
                  background: "var(--accent)",
                  boxShadow: "0 0 10px var(--accent)",
                }}
              />
            </div>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (!active) playUiSound("tap");
                  setActiveTab(item.id);
                }}
                className="ax-nav-item group relative z-10 h-[36px] px-2.5 rounded-lg flex items-center justify-between text-[13px] cursor-pointer"
                style={{
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  fontWeight: active ? 500 : 400,
                }}
                title={collapsed ? `${item.label} (${item.shortcut})` : undefined}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon size={15.5} strokeWidth={active ? 2.1 : 1.7} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && (
                  <span
                    className="text-[10.5px] font-mono-num opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {item.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="my-2.5 border-t" style={{ borderColor: "var(--border-hairline)" }} />

        {!collapsed ? (
          <div className="px-2">
            <div className="flex items-center justify-between mb-1.5">
              <span
                className="text-[10.5px] font-medium uppercase tracking-[0.08em]"
                style={{ color: "var(--text-tertiary)" }}
              >
                Môn học
              </span>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(true)}
                className="text-[11px] ax-btn-ghost px-1.5 py-0.5 rounded cursor-pointer"
              >
                Quản lý
              </button>
            </div>
            <div className="flex flex-col gap-0.5 max-h-[240px] overflow-y-auto pr-0.5">
              {activeSubjects.map((s) => {
                const isStudyingThis = (isRunning || isPaused) && timer?.subjectId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSubjectModalOpen(true)}
                    className="h-[29px] px-2 rounded-md ax-btn-ghost flex items-center justify-between gap-2 text-[12.5px] text-left cursor-pointer"
                    style={
                      isStudyingThis
                        ? { background: "var(--accent-soft)", color: "var(--text-primary)" }
                        : undefined
                    }
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isStudyingThis && isRunning ? "animate-axiom-breathe" : ""
                        }`}
                        style={{
                          background: s.color,
                          boxShadow: isStudyingThis ? `0 0 8px ${s.color}` : "none",
                        }}
                      />
                      <span className="truncate">{s.name}</span>
                    </span>
                    {isStudyingThis && (
                      <span
                        className="text-[10px] font-mono-num shrink-0"
                        style={{ color: "var(--accent)" }}
                      >
                        {isRunning ? "●" : "❚❚"}
                      </span>
                    )}
                  </button>
                );
              })}
              {activeSubjects.length === 0 && (
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(true)}
                  className="text-[12px] text-left px-2 py-1 ax-btn-ghost rounded cursor-pointer"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  + Thêm môn học
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSubjectModalOpen(true)}
            className="h-[34px] px-2.5 rounded-lg ax-btn-ghost flex items-center justify-center cursor-pointer"
            title="Quản lý môn học & dự án"
          >
            <FolderKanban size={15.5} strokeWidth={1.7} />
          </button>
        )}
      </div>

      {/* Bottom: Isolated Live Timer Capsule + Settings + Theme + Collapse */}
      <div className="p-2.5 flex flex-col gap-1.5 min-w-[60px]">
        {timer && (isRunning || isPaused) && activeTab !== "dashboard" && (
          <SidebarTimerCapsule
            timer={timer}
            subject={currentSubject}
            collapsed={collapsed}
            onOpenDashboard={() => setActiveTab("dashboard")}
          />
        )}

        <div
          className="border-t pt-2 flex flex-col gap-1"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <button
            type="button"
            aria-current={activeTab === "settings" ? "page" : undefined}
            onClick={() => {
              if (activeTab !== "settings") playUiSound("tap");
              setActiveTab("settings");
            }}
            className="ax-nav-item h-[34px] px-2.5 rounded-lg flex items-center justify-between text-[12.5px] cursor-pointer"
            style={{
              background: activeTab === "settings" ? "var(--nav-active-bg)" : "transparent",
              color: activeTab === "settings" ? "var(--text-primary)" : "var(--text-secondary)",
              boxShadow: activeTab === "settings" ? "var(--nav-active-shadow)" : "none",
              fontWeight: activeTab === "settings" ? 500 : 400,
            }}
            title="Cài đặt (Alt+,)"
          >
            <span className="flex items-center gap-2.5">
              <Settings size={15} strokeWidth={activeTab === "settings" ? 2.1 : 1.7} />
              {!collapsed && <span>Cài đặt</span>}
            </span>
          </button>

          <div
            className={`flex items-center ${collapsed ? "flex-col gap-1" : "justify-between px-1"}`}
          >
            <button
              type="button"
              onClick={toggleTheme}
              className="h-[30px] px-2 rounded-lg ax-btn-ghost flex items-center gap-2 text-[12px] cursor-pointer"
              title={
                resolvedTheme === "dark"
                  ? "Chuyển sang giao diện Sáng"
                  : "Chuyển sang giao diện Tối"
              }
            >
              {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              {!collapsed && <span>{resolvedTheme === "dark" ? "Sáng" : "Tối"}</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                playUiSound("tap");
                setCollapsed((c) => !c);
              }}
              className="h-[30px] w-[30px] rounded-lg ax-btn-ghost flex items-center justify-center cursor-pointer"
              title={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
            >
              {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
});

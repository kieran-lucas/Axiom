import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Search,
  Clock,
  CalendarRange,
  BarChart3,
  SlidersHorizontal,
  Settings,
  Sun,
  Moon,
  PictureInPicture2,
  FolderKanban,
  Plus,
  Shield,
  Maximize2,
  Keyboard,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAxiom } from "@/context/AxiomContext";
import { todayISO } from "@/lib/format";

interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: React.ReactNode;
  run: () => void | Promise<void>;
}

export const CommandPalette: React.FC = () => {
  const {
    commandOpen,
    setCommandOpen,
    setActiveTab,
    focusMode,
    setFocusMode,
    setShortcutsOpen,
    timer,
    subjects,
    settings,
    resolvedTheme,
    updateSettings,
    setSubjectModalOpen,
    refreshAll,
    notify,
  } = useAxiom();

  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery("");
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [commandOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const trimmed = query.trim();

    // Instant quick-add task from command bar when typing anything or starting with '+'
    if (trimmed.length > 1) {
      const taskTitle = trimmed.startsWith("+") ? trimmed.slice(1).trim() : trimmed;
      if (taskTitle) {
        list.push({
          id: "quick-create-task",
          label: `Tạo nhiệm vụ hôm nay: "${taskTitle}"`,
          hint: "Enter",
          group: "Thao tác nhanh",
          icon: <Plus size={14} style={{ color: "var(--accent)" }} />,
          run: async () => {
            await api.saveTask({ title: taskTitle, scheduledDate: todayISO(), priority: 2 });
            await refreshAll();
            notify(`Đã thêm nhiệm vụ "${taskTitle}"`, "accent");
          },
        });
      }
    }

    // Timer commands
    if (timer?.status === "running") {
      list.push({
        id: "timer-pause",
        label: "Tạm dừng phiên học",
        hint: "Space",
        group: "Bộ đếm thời gian",
        icon: <Pause size={14} style={{ color: "var(--accent)" }} />,
        run: () => api.timerPause().then(() => {}),
      });
      list.push({
        id: "timer-stop",
        label: "Kết thúc & lưu phiên học",
        hint: settings.hotkeyStop,
        group: "Bộ đếm thời gian",
        icon: <Square size={13} />,
        run: () => api.timerStop().then(() => notify("Đã lưu phiên học", "accent")),
      });
    } else if (timer?.status === "paused") {
      list.push({
        id: "timer-resume",
        label: "Tiếp tục phiên học",
        hint: "Space",
        group: "Bộ đếm thời gian",
        icon: <Play size={14} style={{ color: "var(--accent)" }} />,
        run: () => api.timerResume().then(() => {}),
      });
      list.push({
        id: "timer-stop",
        label: "Kết thúc & lưu phiên học",
        group: "Bộ đếm thời gian",
        icon: <Square size={13} />,
        run: () => api.timerStop().then(() => notify("Đã lưu phiên học", "accent")),
      });
    } else {
      list.push({
        id: "timer-start",
        label: "Bắt đầu phiên học ngay",
        hint: "Space",
        group: "Bộ đếm thời gian",
        icon: <Play size={14} style={{ color: "var(--accent)" }} />,
        run: () => api.timerStart(settings.defaultSubjectId, null).then(() => {}),
      });
    }

    // Quick start with specific subject
    subjects
      .filter((s) => !s.archived)
      .forEach((s) => {
        list.push({
          id: `subj-${s.id}`,
          label:
            timer?.status === "idle"
              ? `Bắt đầu học: ${s.name}`
              : `Chuyển môn đang học sang: ${s.name}`,
          group: "Môn học",
          icon: (
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ background: s.color }}
            />
          ),
          run: async () => {
            if (timer?.status === "idle") {
              await api.timerStart(s.id, null);
            } else {
              await api.timerUpdateContext(s.id, null);
            }
          },
        });
      });

    // Navigation
    list.push(
      {
        id: "nav-dashboard",
        label: "Đi tới Hôm nay (Dashboard)",
        hint: "Alt 1",
        group: "Điều hướng",
        icon: <Clock size={14} />,
        run: () => setActiveTab("dashboard"),
      },
      {
        id: "nav-planner",
        label: "Đi tới Kế hoạch (Planner & Time Blocking)",
        hint: "Alt 2",
        group: "Điều hướng",
        icon: <CalendarRange size={14} />,
        run: () => setActiveTab("planner"),
      },
      {
        id: "nav-analytics",
        label: "Đi tới Phân tích (Analytics & Heatmap)",
        hint: "Alt 3",
        group: "Điều hướng",
        icon: <BarChart3 size={14} />,
        run: () => setActiveTab("analytics"),
      },
      {
        id: "nav-standards",
        label: "Đi tới Tiêu chuẩn theo giai đoạn",
        hint: "Alt 4",
        group: "Điều hướng",
        icon: <SlidersHorizontal size={14} />,
        run: () => setActiveTab("standards"),
      },
      {
        id: "nav-settings",
        label: "Mở Cài đặt hệ thống",
        hint: "Alt ,",
        group: "Điều hướng",
        icon: <Settings size={14} />,
        run: () => setActiveTab("settings"),
      }
    );

    // Utilities
    list.push(
      {
        id: "util-zen",
        label: focusMode
          ? "Thoát chế độ tập trung tối giản (Zen)"
          : "Bật chế độ tập trung tối giản (Zen Focus)",
        hint: "Z",
        group: "Hệ thống",
        icon: <Maximize2 size={14} style={{ color: "var(--accent)" }} />,
        run: () => {
          setActiveTab("dashboard");
          setFocusMode((f) => !f);
        },
      },
      {
        id: "util-mini",
        label: "Bật / Tắt cửa sổ Mini nổi",
        hint: settings.hotkeyMini,
        group: "Hệ thống",
        icon: <PictureInPicture2 size={14} />,
        run: () => api.toggleMiniWindow().then(() => {}),
      },
      {
        id: "util-theme",
        label:
          resolvedTheme === "dark"
            ? "Chuyển sang giao diện Sáng (Light)"
            : "Chuyển sang giao diện Tối (Dark)",
        group: "Hệ thống",
        icon: resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />,
        run: () =>
          updateSettings({
            ...settings,
            theme: resolvedTheme === "dark" ? "light" : "dark",
          }).then(() => {}),
      },
      {
        id: "util-subjects",
        label: "Quản lý Môn học & Dự án",
        group: "Hệ thống",
        icon: <FolderKanban size={14} />,
        run: () => setSubjectModalOpen(true),
      },
      {
        id: "util-sound",
        label:
          (settings.soundEffectsEnabled ?? true)
            ? "Tắt âm thanh phản hồi tương tác"
            : "Bật âm thanh phản hồi tương tác",
        group: "Hệ thống",
        icon:
          (settings.soundEffectsEnabled ?? true) ? <VolumeX size={14} /> : <Volume2 size={14} />,
        run: () =>
          updateSettings({
            ...settings,
            soundEffectsEnabled: !(settings.soundEffectsEnabled ?? true),
          }).then(() => {}),
      },
      {
        id: "util-shortcuts",
        label: "Xem bảng phím tắt & cú pháp nhập nhanh",
        hint: "?",
        group: "Hệ thống",
        icon: <Keyboard size={14} />,
        run: () => setShortcutsOpen(true),
      },
      {
        id: "util-backup",
        label: "Tạo bản sao lưu nhanh ngay bây giờ",
        group: "Hệ thống",
        icon: <Shield size={14} />,
        run: async () => {
          await api.createQuickBackup();
          notify("Đã tạo bản sao lưu cục bộ", "accent");
        },
      }
    );

    if (!trimmed) return list;
    const q = trimmed.toLowerCase();
    return list.filter(
      (item) =>
        item.id === "quick-create-task" ||
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [
    query,
    timer?.status,
    subjects,
    settings,
    resolvedTheme,
    setActiveTab,
    focusMode,
    setFocusMode,
    setShortcutsOpen,
    updateSettings,
    setSubjectModalOpen,
    refreshAll,
    notify,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!commandOpen) return null;

  const execute = async (item: CommandItem) => {
    setCommandOpen(false);
    try {
      await item.run();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setCommandOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[activeIdx]) {
      e.preventDefault();
      execute(items[activeIdx]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[13vh] px-4"
      style={{ background: "rgba(0,0,0,0.52)", backdropFilter: "blur(4px)" }}
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="w-full max-w-[556px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div
          className="px-4 h-12 border-b flex items-center gap-3"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <Search size={15} style={{ color: "var(--text-tertiary)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập lệnh, chuyển trang hoặc gõ tên nhiệm vụ mới…"
            className="flex-1 bg-transparent border-0 outline-none text-[13.5px]"
            style={{ color: "var(--text-primary)" }}
          />
          <span className="ax-kbd">ESC</span>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-8 text-center text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
              Không tìm thấy lệnh phù hợp.
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => execute(item)}
                className="w-full h-9 px-3 rounded-lg flex items-center justify-between gap-3 text-left text-[13px] transition-colors cursor-pointer"
                style={{
                  background: idx === activeIdx ? "var(--bg-active)" : "transparent",
                  color: idx === activeIdx ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: idx === activeIdx ? "var(--bevel-top)" : "none",
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0 flex items-center justify-center w-4">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    {item.group}
                  </span>
                  {item.hint && <span className="ax-kbd">{item.hint}</span>}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

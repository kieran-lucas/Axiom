import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "@/lib/api";
import { installAaaInteractions, setUiSoundEnabled } from "@/lib/aaaFx";
import type {
  AppSettings,
  DashboardBundle,
  EvaluationStandard,
  NavTab,
  Subject,
  TimerSnapshot,
} from "@/types/axiom";

interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: "neutral" | "accent" | "error";
  action?: ToastAction;
}

interface AxiomContextValue {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  focusMode: boolean;
  setFocusMode: React.Dispatch<React.SetStateAction<boolean>>;
  dashboard: DashboardBundle | null;
  setDashboard: React.Dispatch<React.SetStateAction<DashboardBundle | null>>;
  timer: TimerSnapshot | null;
  subjects: Subject[];
  standards: EvaluationStandard[];
  settings: AppSettings;
  resolvedTheme: "dark" | "light";
  dataVersion: number;
  loading: boolean;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  subjectModalOpen: boolean;
  setSubjectModalOpen: (open: boolean) => void;
  quickAddFocusTrigger: number;
  triggerQuickAddTask: () => void;
  refreshAll: () => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<string[]>;
  notify: (text: string, tone?: "neutral" | "accent" | "error", action?: ToastAction) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  heroClockMode: "today",
  minimizeToTray: true,
  autostartEnabled: false,
  autostartMinimized: false,
  idleDetectionEnabled: false,
  idleThresholdMinutes: 20,
  openMiniOnStart: false,
  soundEffectsEnabled: true,
  hotkeyToggle: "Ctrl+Alt+Space",
  hotkeyStop: "Ctrl+Alt+S",
  hotkeyMini: "Ctrl+Alt+M",
  hotkeyShow: "Ctrl+Alt+A",
  defaultSubjectId: null,
};

const AxiomContext = createContext<AxiomContextValue | null>(null);

export const AxiomProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabState] = useState<NavTab>("dashboard");
  const [focusMode, setFocusMode] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardBundle | null>(null);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [standards, setStandards] = useState<EvaluationStandard[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [quickAddFocusTrigger, setQuickAddFocusTrigger] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );

  const setActiveTab = useCallback((tab: NavTab) => {
    setActiveTabState(tab);
    if (tab !== "dashboard") {
      setFocusMode(false);
    }
  }, []);

  const notify = useCallback(
    (text: string, tone: "neutral" | "accent" | "error" = "neutral", action?: ToastAction) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-2), { id, text, tone, action }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6500 : 3200);
    },
    []
  );

  const refreshAll = useCallback(async () => {
    try {
      const [bundle, subjs, stds, cfg] = await Promise.all([
        api.getDashboardBundle(),
        api.listSubjects(true),
        api.listStandards(),
        api.getSettings(),
      ]);
      setDashboard(bundle);
      setTimer(bundle.timer);
      setSubjects(subjs);
      setStandards(stds);
      setSettings(cfg);
      setDataVersion((v) => v + 1);
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    installAaaInteractions();
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    setUiSoundEnabled(settings.soundEffectsEnabled ?? true);
  }, [settings.soundEffectsEnabled]);

  useEffect(() => {
    let unlistenTimer: (() => void) | null = null;
    let unlistenData: (() => void) | null = null;

    (async () => {
      unlistenTimer = await listen<TimerSnapshot>("axiom://timer-updated", (event) => {
        setTimer(event.payload);
        setDashboard((prev) => (prev ? { ...prev, timer: event.payload } : prev));
      });
      unlistenData = await listen<number>("axiom://data-changed", () => {
        refreshAll();
      });
    })();

    return () => {
      if (unlistenTimer) unlistenTimer();
      if (unlistenData) unlistenData();
    };
  }, [refreshAll]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme: "dark" | "light" =
    settings.theme === "system" ? (systemDark ? "dark" : "light") : settings.theme;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolvedTheme);
  }, [resolvedTheme]);

  const updateSettings = useCallback(
    async (next: AppSettings) => {
      setSettings(next);
      const warnings = await api.saveSettings(next);
      if (warnings.length > 0) {
        notify(warnings[0], "error");
      }
      return warnings;
    },
    [notify]
  );

  const triggerQuickAddTask = useCallback(() => {
    setFocusMode(false);
    if (activeTab !== "dashboard" && activeTab !== "planner") {
      setActiveTabState("dashboard");
    }
    setQuickAddFocusTrigger((c) => c + 1);
  }, [activeTab]);

  // Global in-app keyboard-first workflow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        api.toggleMiniWindow().catch(() => {});
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.shiftKey) {
        if (e.key === "1") {
          e.preventDefault();
          setActiveTab("dashboard");
          return;
        }
        if (e.key === "2") {
          e.preventDefault();
          setActiveTab("planner");
          return;
        }
        if (e.key === "3") {
          e.preventDefault();
          setActiveTab("analytics");
          return;
        }
        if (e.key === "4") {
          e.preventDefault();
          setActiveTab("standards");
          return;
        }
        if (e.key === ",") {
          e.preventDefault();
          setActiveTab("settings");
          return;
        }
      }
      if (e.key === "Escape" && focusMode && !commandOpen && !subjectModalOpen) {
        e.preventDefault();
        setFocusMode(false);
        return;
      }
      if (inEditable || commandOpen || subjectModalOpen) return;

      if (e.code === "Space" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        api.timerToggle().catch((err) => notify(String(err), "error"));
        return;
      }
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        triggerQuickAddTask();
        return;
      }
      if (e.key.toLowerCase() === "z" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setActiveTabState("dashboard");
        setFocusMode((f) => !f);
        return;
      }
      if (e.key === "?" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, subjectModalOpen, focusMode, notify, triggerQuickAddTask, setActiveTab]);

  return (
    <AxiomContext.Provider
      value={{
        activeTab,
        setActiveTab,
        focusMode,
        setFocusMode,
        dashboard,
        setDashboard,
        timer,
        subjects,
        standards,
        settings,
        resolvedTheme,
        dataVersion,
        loading,
        commandOpen,
        setCommandOpen,
        shortcutsOpen,
        setShortcutsOpen,
        subjectModalOpen,
        setSubjectModalOpen,
        quickAddFocusTrigger,
        triggerQuickAddTask,
        refreshAll,
        updateSettings,
        notify,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-5 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="animate-axiom-in ax-popover pointer-events-auto px-3.5 py-2 rounded-xl text-[12.5px] flex items-center gap-2.5"
              style={{
                color: t.tone === "error" ? "var(--danger)" : "var(--text-primary)",
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  background:
                    t.tone === "error"
                      ? "var(--danger)"
                      : t.tone === "accent"
                        ? "var(--accent)"
                        : "var(--success)",
                  boxShadow:
                    t.tone === "accent" ? "0 0 8px var(--accent)" : "none",
                }}
              />
              <span>{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={async () => {
                    setToasts((prev) => prev.filter((item) => item.id !== t.id));
                    await t.action?.onClick();
                  }}
                  className="ml-1.5 px-2 py-0.5 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors"
                  style={{
                    background: "var(--accent-soft)",
                    color: "var(--accent)",
                    border: "1px solid var(--accent-border)",
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </AxiomContext.Provider>
  );
};

export function useAxiom(): AxiomContextValue {
  const ctx = useContext(AxiomContext);
  if (!ctx) throw new Error("useAxiom must be used inside AxiomProvider");
  return ctx;
}

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "@/lib/api";
import { installAaaInteractions, playUiSound, setUiSoundEnabled } from "@/lib/aaaFx";
import type {
  AppSettings,
  DashboardBundle,
  EvaluationStandard,
  NavTab,
  Subject,
  TimerSnapshot,
} from "@/types/axiom";

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: "neutral" | "accent" | "error";
  action?: ToastAction;
}

const TAB_ORDER: Record<NavTab, number> = {
  dashboard: 0,
  planner: 1,
  analytics: 2,
  standards: 3,
  settings: 4,
};

// ============================================================================
// ISOLATED TOAST CHANNEL (Zero provider/view re-renders when toasts appear/fade)
// ============================================================================
type ToastListener = (msg: ToastMessage) => void;
const toastListeners = new Set<ToastListener>();

export function emitToast(
  text: string,
  tone: "neutral" | "accent" | "error" = "neutral",
  action?: ToastAction
) {
  const msg: ToastMessage = {
    id: Date.now() + Math.random(),
    text,
    tone,
    action,
  };
  toastListeners.forEach((fn) => fn(msg));
}

const ToastHost: React.FC = React.memo(() => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const timers = new Map<number, number>();
    const onToast: ToastListener = (msg) => {
      setToasts((prev) => [...prev.slice(-2), msg]);
      const tid = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== msg.id));
        timers.delete(msg.id);
      }, msg.action ? 6500 : 3200);
      timers.set(msg.id, tid);
    };
    toastListeners.add(onToast);
    return () => {
      toastListeners.delete(onToast);
      timers.forEach((tid) => window.clearTimeout(tid));
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-5 z-50 flex flex-col gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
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
              boxShadow: t.tone === "accent" ? "0 0 8px var(--accent)" : "none",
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
              className="ml-1.5 px-2 py-0.5 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors hover:brightness-110 active:scale-95"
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
  );
});

// ============================================================================
// SPLIT MEMOIZED CONTEXT SLICES (Prevents 5s heartbeat / modal / tab cascade)
// ============================================================================

export interface TimerContextValue {
  timer: TimerSnapshot | null;
}

export interface AppDataContextValue {
  dashboard: DashboardBundle | null;
  setDashboard: React.Dispatch<React.SetStateAction<DashboardBundle | null>>;
  subjects: Subject[];
  standards: EvaluationStandard[];
  settings: AppSettings;
  resolvedTheme: "dark" | "light";
  dataVersion: number;
  loading: boolean;
  refreshAll: () => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<string[]>;
}

export interface UiShellContextValue {
  activeTab: NavTab;
  tabDirection: -1 | 0 | 1;
  setActiveTab: (tab: NavTab) => void;
  focusMode: boolean;
  setFocusMode: React.Dispatch<React.SetStateAction<boolean>>;
  fullscreen: boolean;
  toggleFullscreen: () => Promise<void>;
  commandOpen: boolean;
  setCommandOpen: React.Dispatch<React.SetStateAction<boolean>>;
  shortcutsOpen: boolean;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  subjectModalOpen: boolean;
  setSubjectModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  quickAddFocusTrigger: number;
  triggerQuickAddTask: () => void;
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
  dragonCompanionEnabled: true,
  hotkeyToggle: "Ctrl+Alt+Space",
  hotkeyStop: "Ctrl+Alt+S",
  hotkeyMini: "Ctrl+Alt+M",
  hotkeyShow: "Ctrl+Alt+A",
  defaultSubjectId: null,
};

const TimerContext = createContext<TimerContextValue | null>(null);
const AppDataContext = createContext<AppDataContextValue | null>(null);
const UiShellContext = createContext<UiShellContextValue | null>(null);

export const AxiomProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabRaw] = useState<NavTab>("dashboard");
  const [tabDirection, setTabDirection] = useState<-1 | 0 | 1>(0);
  const activeTabRef = useRef<NavTab>("dashboard");

  const [focusMode, setFocusMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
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
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  // Coalescing guard for rapid bursts of `axiom://data-changed` + manual `refreshAll`
  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);

  const notify = useCallback(
    (text: string, tone: "neutral" | "accent" | "error" = "neutral", action?: ToastAction) => {
      emitToast(text, tone, action);
    },
    []
  );

  const setActiveTab = useCallback((nextTab: NavTab) => {
    const prev = activeTabRef.current;
    if (prev === nextTab) return;
    const dir: -1 | 0 | 1 = TAB_ORDER[nextTab] > TAB_ORDER[prev] ? 1 : -1;
    activeTabRef.current = nextTab;
    setTabDirection(dir);
    setActiveTabRaw(nextTab);
    if (nextTab !== "dashboard") {
      setFocusMode(false);
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      const win = getCurrentWindow();
      const cur = await win.isFullscreen();
      const next = !cur;
      await win.setFullscreen(next);
      setFullscreen(next);
      playUiSound("tap");
    } catch {
      // Ignore if platform blocks fullscreen
    }
  }, []);

  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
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
      emitToast(String(err), "error");
    } finally {
      setLoading(false);
      refreshInFlightRef.current = false;
      if (refreshQueuedRef.current) {
        refreshQueuedRef.current = false;
        void refreshAll();
      }
    }
  }, []);

  useEffect(() => {
    installAaaInteractions();
    refreshAll();
    // Sync initial fullscreen state
    getCurrentWindow()
      .isFullscreen()
      .then(setFullscreen)
      .catch(() => {});
  }, [refreshAll]);

  useEffect(() => {
    setUiSoundEnabled(settings.soundEffectsEnabled ?? true);
  }, [settings.soundEffectsEnabled]);

  useEffect(() => {
    let unlistenTimer: (() => void) | null = null;
    let unlistenData: (() => void) | null = null;
    let debounceId: number | null = null;

    (async () => {
      // Timer-only updates NEVER mutate `AppDataContext.dashboard` — zero cascade re-renders!
      unlistenTimer = await listen<TimerSnapshot>("axiom://timer-updated", (event) => {
        setTimer(event.payload);
      });
      // Coalesce bursty `data-changed` broadcasts within a single micro-window
      unlistenData = await listen<number>("axiom://data-changed", () => {
        if (debounceId !== null) window.clearTimeout(debounceId);
        debounceId = window.setTimeout(() => {
          debounceId = null;
          refreshAll();
        }, 32);
      });
    })();

    return () => {
      if (debounceId !== null) window.clearTimeout(debounceId);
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

  const updateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    const warnings = await api.saveSettings(next);
    if (warnings.length > 0) {
      emitToast(warnings[0], "error");
    }
    return warnings;
  }, []);

  const triggerQuickAddTask = useCallback(() => {
    setFocusMode(false);
    if (activeTabRef.current !== "dashboard" && activeTabRef.current !== "planner") {
      setActiveTab("dashboard");
    }
    setQuickAddFocusTrigger((c) => c + 1);
  }, [setActiveTab]);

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

      if (e.key === "F11") {
        e.preventDefault();
        void toggleFullscreen();
        return;
      }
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
          playUiSound("tap");
          setActiveTab("dashboard");
          return;
        }
        if (e.key === "2") {
          e.preventDefault();
          playUiSound("tap");
          setActiveTab("planner");
          return;
        }
        if (e.key === "3") {
          e.preventDefault();
          playUiSound("tap");
          setActiveTab("analytics");
          return;
        }
        if (e.key === "4") {
          e.preventDefault();
          playUiSound("tap");
          setActiveTab("standards");
          return;
        }
        if (e.key === ",") {
          e.preventDefault();
          playUiSound("tap");
          setActiveTab("settings");
          return;
        }
      }
      if (e.key === "Escape") {
        if (commandOpen || shortcutsOpen || subjectModalOpen) return;
        if (focusMode) {
          e.preventDefault();
          setFocusMode(false);
          return;
        }
        if (fullscreen && !inEditable) {
          e.preventDefault();
          void toggleFullscreen();
          return;
        }
      }
      if (inEditable || commandOpen || shortcutsOpen || subjectModalOpen) return;

      if (e.code === "Space" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        api.timerToggle().catch((err) => emitToast(String(err), "error"));
        return;
      }
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        triggerQuickAddTask();
        return;
      }
      if (e.key.toLowerCase() === "z" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setActiveTab("dashboard");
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
  }, [
    commandOpen,
    shortcutsOpen,
    subjectModalOpen,
    focusMode,
    fullscreen,
    toggleFullscreen,
    triggerQuickAddTask,
    setActiveTab,
  ]);

  const timerValue = useMemo<TimerContextValue>(() => ({ timer }), [timer]);

  const appDataValue = useMemo<AppDataContextValue>(
    () => ({
      dashboard,
      setDashboard,
      subjects,
      standards,
      settings,
      resolvedTheme,
      dataVersion,
      loading,
      refreshAll,
      updateSettings,
    }),
    [dashboard, subjects, standards, settings, resolvedTheme, dataVersion, loading, refreshAll, updateSettings]
  );

  const uiShellValue = useMemo<UiShellContextValue>(
    () => ({
      activeTab,
      tabDirection,
      setActiveTab,
      focusMode,
      setFocusMode,
      fullscreen,
      toggleFullscreen,
      commandOpen,
      setCommandOpen,
      shortcutsOpen,
      setShortcutsOpen,
      subjectModalOpen,
      setSubjectModalOpen,
      quickAddFocusTrigger,
      triggerQuickAddTask,
      notify,
    }),
    [
      activeTab,
      tabDirection,
      setActiveTab,
      focusMode,
      fullscreen,
      toggleFullscreen,
      commandOpen,
      shortcutsOpen,
      subjectModalOpen,
      quickAddFocusTrigger,
      triggerQuickAddTask,
      notify,
    ]
  );

  return (
    <AppDataContext.Provider value={appDataValue}>
      <UiShellContext.Provider value={uiShellValue}>
        <TimerContext.Provider value={timerValue}>
          {children}
          <ToastHost />
        </TimerContext.Provider>
      </UiShellContext.Provider>
    </AppDataContext.Provider>
  );
};

export function useTimer(): TimerContextValue {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error("useTimer must be used inside AxiomProvider");
  return ctx;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used inside AxiomProvider");
  return ctx;
}

export function useUiShell(): UiShellContextValue {
  const ctx = useContext(UiShellContext);
  if (!ctx) throw new Error("useUiShell must be used inside AxiomProvider");
  return ctx;
}

/** Backwards-compatible unified hook for components consuming all 3 slices. */
export function useAxiom() {
  const timerSlice = useTimer();
  const dataSlice = useAppData();
  const uiSlice = useUiShell();
  return { ...dataSlice, ...uiSlice, ...timerSlice };
}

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
  TimerSnapshot,
  TimerStatus,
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
// SPLIT MEMOIZED CONTEXT SLICES (Zero 5s heartbeat / modal cascade)
// ============================================================================

export interface TimerContextValue {
  timer: TimerSnapshot | null;
  setTimerOptimistic: (
    nextStatus: TimerStatus,
    liveSessionStudyMs: number,
    liveTodayStudyMs: number
  ) => TimerSnapshot | null;
  reconcileTimer: (snap: TimerSnapshot | null) => void;
}

export interface AppDataContextValue {
  dashboard: DashboardBundle | null;
  standards: EvaluationStandard[];
  settings: AppSettings;
  resolvedTheme: "dark" | "light";
  dataVersion: number;
  loading: boolean;
  initError: string | null;
  refreshAll: () => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<string[]>;
}

export interface UiShellContextValue {
  focusMode: boolean;
  setFocusMode: React.Dispatch<React.SetStateAction<boolean>>;
  fullscreen: boolean;
  toggleFullscreen: () => Promise<void>;
  milestonesOpen: boolean;
  setMilestonesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notify: (text: string, tone?: "neutral" | "accent" | "error", action?: ToastAction) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  heroClockMode: "today",
  minimizeToTray: true,
  autostartEnabled: true,
  autostartMinimized: false,
  idleDetectionEnabled: false,
  idleThresholdMinutes: 20,
  openMiniOnStart: false,
  soundEffectsEnabled: true,
  dragonCompanionEnabled: false,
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
  const [focusMode, setFocusMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [milestonesOpen, setMilestonesOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardBundle | null>(null);
  const [timer, setTimer] = useState<TimerSnapshot | null>(null);
  const [standards, setStandards] = useState<EvaluationStandard[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  const timerRef = useRef<TimerSnapshot | null>(null);
  timerRef.current = timer;
  const dashboardRef = useRef<DashboardBundle | null>(null);
  dashboardRef.current = dashboard;

  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const bootRetriesRef = useRef(0);
  const bootRetryTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (text: string, tone: "neutral" | "accent" | "error" = "neutral", action?: ToastAction) => {
      emitToast(text, tone, action);
    },
    []
  );

  const setTimerOptimistic = useCallback(
    (nextStatus: TimerStatus, liveSessionStudyMs: number, liveTodayStudyMs: number) => {
      const prev = timerRef.current;
      if (!prev) return null;
      const optimistic: TimerSnapshot = {
        ...prev,
        status: nextStatus,
        sessionId: nextStatus === "idle" ? null : prev.sessionId ?? "optimistic",
        liveSessionStudyMs: nextStatus === "idle" ? 0 : liveSessionStudyMs,
        liveTodayStudyMs,
        serverNowMs: Date.now(),
      };
      timerRef.current = optimistic;
      setTimer(optimistic);
      return prev;
    },
    []
  );

  const reconcileTimer = useCallback((snap: TimerSnapshot | null) => {
    if (!snap) return;
    timerRef.current = snap;
    setTimer(snap);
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
      const [bundle, stds, cfg] = await Promise.all([
        api.getDashboardBundle(),
        api.listStandards(),
        api.getSettings(),
      ]);
      bootRetriesRef.current = 0;
      setInitError(null);
      setDashboard(bundle);
      setTimer(bundle.timer);
      setStandards(stds);
      setSettings(cfg);
      setDataVersion((v) => v + 1);
      setLoading(false);
    } catch (err) {
      const errMsg = String(err);
      // Automatic fast retry during cold/warm startup so UI never freezes on transient boot IPC
      if (!dashboardRef.current && bootRetriesRef.current < 6) {
        const attempt = bootRetriesRef.current;
        bootRetriesRef.current += 1;
        const delayMs = [120, 220, 400, 700, 1100, 1600][attempt] ?? 1000;
        if (bootRetryTimerRef.current !== null) {
          window.clearTimeout(bootRetryTimerRef.current);
        }
        bootRetryTimerRef.current = window.setTimeout(() => {
          bootRetryTimerRef.current = null;
          void refreshAll();
        }, delayMs);
      } else {
        if (!dashboardRef.current) setInitError(errMsg);
        emitToast(errMsg, "error");
        setLoading(false);
      }
    } finally {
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
    getCurrentWindow()
      .isFullscreen()
      .then(setFullscreen)
      .catch(() => {});
    return () => {
      if (bootRetryTimerRef.current !== null) {
        window.clearTimeout(bootRetryTimerRef.current);
      }
    };
  }, [refreshAll]);

  useEffect(() => {
    setUiSoundEnabled(settings.soundEffectsEnabled ?? true);
  }, [settings.soundEffectsEnabled]);

  useEffect(() => {
    let unlistenTimer: (() => void) | null = null;
    let unlistenData: (() => void) | null = null;
    let debounceId: number | null = null;

    (async () => {
      unlistenTimer = await listen<TimerSnapshot>("axiom://timer-updated", (event) => {
        setTimer(event.payload);
      });
      unlistenData = await listen<number>("axiom://data-changed", () => {
        if (debounceId !== null) window.clearTimeout(debounceId);
        debounceId = window.setTimeout(() => {
          debounceId = null;
          refreshAll();
        }, 24);
      });
    })();

    return () => {
      if (debounceId !== null) window.clearTimeout(debounceId);
      if (unlistenTimer) unlistenTimer();
      if (unlistenData) unlistenData();
    };
  }, [refreshAll]);

  // Re-sync timer authoritatively from Rust whenever window regains visibility/focus
  // (eliminates any WebView2 performance.now() drift after minimize/sleep)
  useEffect(() => {
    let lastSync = 0;
    const syncNow = () => {
      const now = performance.now();
      if (now - lastSync < 900) return;
      lastSync = now;
      api
        .getTimerSnapshot()
        .then((snap) => reconcileTimer(snap))
        .catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === "visible") syncNow();
    };
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reconcileTimer]);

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

  // Instantaneous 0ms keyboard controls (Space timer with optimistic UI, Z zen, F11 fullscreen)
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
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        api.toggleMiniWindow().catch(() => {});
        return;
      }
      if (e.key === "Escape") {
        if (milestonesOpen) return;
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
      if (inEditable || milestonesOpen) return;

      if (e.code === "Space" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        const cur = timerRef.current;
        if (cur) {
          const nextStatus: TimerStatus = cur.status === "running" ? "paused" : "running";
          playUiSound(nextStatus === "running" ? "start" : "pause");
          const elapsed =
            cur.status === "running"
              ? Math.min(Math.max(0, Date.now() - cur.serverNowMs), 10_000)
              : 0;
          const prev = setTimerOptimistic(
            nextStatus,
            cur.status === "idle" ? 0 : cur.liveSessionStudyMs + elapsed,
            cur.liveTodayStudyMs + elapsed
          );
          api
            .timerToggle()
            .then((snap) => reconcileTimer(snap))
            .catch((err) => {
              reconcileTimer(prev);
              emitToast(String(err), "error");
            });
        } else {
          api.timerToggle().catch((err) => emitToast(String(err), "error"));
        }
        return;
      }
      if (e.key.toLowerCase() === "z" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        playUiSound("tap");
        setFocusMode((f) => !f);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    milestonesOpen,
    focusMode,
    fullscreen,
    toggleFullscreen,
    setTimerOptimistic,
    reconcileTimer,
  ]);

  const timerValue = useMemo<TimerContextValue>(
    () => ({ timer, setTimerOptimistic, reconcileTimer }),
    [timer, setTimerOptimistic, reconcileTimer]
  );

  const appDataValue = useMemo<AppDataContextValue>(
    () => ({
      dashboard,
      standards,
      settings,
      resolvedTheme,
      dataVersion,
      loading,
      initError,
      refreshAll,
      updateSettings,
    }),
    [
      dashboard,
      standards,
      settings,
      resolvedTheme,
      dataVersion,
      loading,
      initError,
      refreshAll,
      updateSettings,
    ]
  );

  const uiShellValue = useMemo<UiShellContextValue>(
    () => ({
      focusMode,
      setFocusMode,
      fullscreen,
      toggleFullscreen,
      milestonesOpen,
      setMilestonesOpen,
      notify,
    }),
    [focusMode, fullscreen, toggleFullscreen, milestonesOpen, notify]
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

import { invoke } from "@tauri-apps/api/core";
import type {
  AnalyticsReport,
  AppSettings,
  Countdown,
  DailyRecord,
  DashboardBundle,
  EvaluationStandard,
  HeatmapDay,
  StorageInfo,
  StudySession,
  Subject,
  Subtask,
  SystemLogEntry,
  Task,
  TimeBlock,
  TimerSnapshot,
  WeeklyReview,
} from "@/types/axiom";

export const api = {
  // Dashboard & Timer
  getDashboardBundle: () => invoke<DashboardBundle>("get_dashboard_bundle"),
  getTimerSnapshot: () => invoke<TimerSnapshot>("get_timer_snapshot"),
  timerStart: (subjectId: string | null, taskId: string | null = null) =>
    invoke<TimerSnapshot>("timer_start", { subjectId, taskId }),
  timerPause: () => invoke<TimerSnapshot>("timer_pause"),
  timerResume: () => invoke<TimerSnapshot>("timer_resume"),
  timerToggle: () => invoke<TimerSnapshot>("timer_toggle"),
  timerStop: (qualityRating: number | null = null, note: string | null = null) =>
    invoke<[StudySession | null, TimerSnapshot]>("timer_stop", { qualityRating, note }),
  timerUpdateContext: (subjectId: string | null, taskId: string | null = null) =>
    invoke<TimerSnapshot>("timer_update_context", { subjectId, taskId }),
  timerUpdateNote: (note: string) => invoke<TimerSnapshot>("timer_update_note", { note }),
  timerResolveIdle: (action: "keep" | "convert_to_pause" | "trim") =>
    invoke<TimerSnapshot>("timer_resolve_idle", { action }),
  timerDismissRecovery: () => invoke<TimerSnapshot>("timer_dismiss_recovery"),

  // Subjects
  listSubjects: (includeArchived = false) =>
    invoke<Subject[]>("list_subjects", { includeArchived }),
  createSubject: (input: { name: string; color: string; weeklyGoalMinutes: number | null }) =>
    invoke<Subject>("create_subject", { input }),
  updateSubject: (input: {
    id: string;
    name: string;
    color: string;
    weeklyGoalMinutes: number | null;
    archived: boolean;
  }) => invoke<Subject>("update_subject", { input }),
  deleteSubject: (id: string) => invoke<void>("delete_subject", { id }),

  // Sessions
  listSessions: (startDate: string, endDate: string, subjectId: string | null = null) =>
    invoke<StudySession[]>("list_sessions", { startDate, endDate, subjectId }),
  saveSession: (input: {
    id: string | null;
    subjectId: string | null;
    taskId: string | null;
    startedAtMs: number;
    endedAtMs: number;
    totalPausedMs: number | null;
    qualityRating: number | null;
    note: string;
  }) => invoke<StudySession>("save_session", { input }),
  deleteSession: (id: string) => invoke<void>("delete_session", { id }),
  patchSessionFeedback: (id: string, qualityRating: number | null, note: string | null) =>
    invoke<void>("patch_session_feedback", { id, qualityRating, note }),
  getDayDetail: (date: string) => invoke<import("@/types/axiom").DayDetailBundle>("get_day_detail", { date }),

  // Standards
  listStandards: () => invoke<EvaluationStandard[]>("list_evaluation_standards"),
  saveStandard: (input: {
    id: string | null;
    name: string;
    description: string;
    startDate: string | null;
    endDate: string | null;
    isDefault: boolean;
    isActiveOverride: boolean;
    dailyRestTargetMinutes: number | null;
    minQualityForTopTier: number | null;
    tiers: Array<{
      id: string | null;
      name: string;
      minMinutes: number;
      color: string;
      isTargetMet: boolean;
    }>;
  }) => invoke<EvaluationStandard>("save_evaluation_standard", { input }),
  setActiveStandard: (id: string) => invoke<void>("set_active_standard", { id }),
  deleteStandard: (id: string) => invoke<void>("delete_evaluation_standard", { id }),

  // Tasks & Subtasks
  listTasks: () => invoke<Task[]>("list_tasks"),
  saveTask: (input: {
    id?: string | null;
    title: string;
    description?: string;
    subjectId?: string | null;
    priority?: number;
    status?: string;
    scheduledDate?: string | null;
    dueDate?: string | null;
    estimatedMinutes?: number | null;
    recurrence?: string;
  }) => invoke<Task>("save_task", { input }),
  toggleTaskComplete: (id: string) => invoke<Task[]>("toggle_task_complete", { id }),
  deleteTask: (id: string) => invoke<void>("delete_task", { id }),
  addSubtask: (taskId: string, title: string) =>
    invoke<Subtask>("add_subtask", { taskId, title }),
  toggleSubtask: (id: string) => invoke<void>("toggle_subtask", { id }),
  deleteSubtask: (id: string) => invoke<void>("delete_subtask", { id }),

  // Time Blocks
  listTimeBlocks: (startDate: string, endDate: string) =>
    invoke<TimeBlock[]>("list_time_blocks", { startDate, endDate }),
  saveTimeBlock: (input: {
    id?: string | null;
    date: string;
    title: string;
    subjectId?: string | null;
    taskId?: string | null;
    startMinute: number;
    endMinute: number;
    note?: string;
  }) => invoke<TimeBlock>("save_time_block", { input }),
  deleteTimeBlock: (id: string) => invoke<void>("delete_time_block", { id }),

  // Countdowns
  listCountdowns: () => invoke<Countdown[]>("list_countdowns"),
  saveCountdown: (input: {
    id?: string | null;
    title: string;
    targetDate: string;
    subjectId?: string | null;
    color: string;
    pinned: boolean;
    note?: string;
  }) => invoke<Countdown>("save_countdown", { input }),
  deleteCountdown: (id: string) => invoke<void>("delete_countdown", { id }),

  // Daily & Weekly Reviews
  getDailyRecord: (date: string) => invoke<DailyRecord>("get_daily_record", { date }),
  saveDailyRecord: (input: {
    date: string;
    qualityRating?: number | null;
    clearQualityRating?: boolean;
    energyLevel?: number | null;
    clearEnergyLevel?: boolean;
    restMinutesManual?: number | null;
    dailyNote?: string;
    wins?: string;
    improvements?: string;
  }) => invoke<DailyRecord>("save_daily_record", { input }),
  getWeeklyReview: (weekStart: string) =>
    invoke<WeeklyReview>("get_weekly_review", { weekStart }),
  saveWeeklyReview: (input: {
    weekStart: string;
    summaryNote: string;
    highlights: string;
    adjustments: string;
    satisfactionRating: number | null;
  }) => invoke<WeeklyReview>("save_weekly_review", { input }),

  // Analytics
  getAnalyticsReport: (startDate: string, endDate: string, subjectId: string | null = null) =>
    invoke<AnalyticsReport>("get_analytics_report", { startDate, endDate, subjectId }),
  getYearHeatmap: (year: number) => invoke<HeatmapDay[]>("get_year_heatmap", { year }),

  // Settings & System
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => invoke<string[]>("save_settings", { settings }),
  toggleMiniWindow: () => invoke<boolean>("toggle_mini_window"),
  showMainWindow: () => invoke<void>("show_main_window"),
  getStorageInfo: () => invoke<StorageInfo>("get_storage_info"),
  listSystemLogs: (limit = 50) => invoke<SystemLogEntry[]>("list_system_logs", { limit }),
  createQuickBackup: () => invoke<string>("create_quick_backup"),
  exportBackupToPath: (path: string) => invoke<void>("export_backup_to_path", { path }),
  restoreBackupFromPath: (path: string) => invoke<void>("restore_backup_from_path", { path }),
  exportSessionsCsvToPath: (path: string) =>
    invoke<void>("export_sessions_csv_to_path", { path }),
};

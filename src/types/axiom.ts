export interface Subject {
  id: string;
  name: string;
  color: string;
  weeklyGoalMinutes: number | null;
  archived: boolean;
  sortOrder: number;
  createdAtMs: number;
}

export interface SessionSegment {
  id: string;
  sessionId: string;
  startMs: number;
  endMs: number;
  kind: "study" | "pause" | "idle_flagged" | string;
}

export interface StudySession {
  id: string;
  subjectId: string | null;
  taskId: string | null;
  startedAtMs: number;
  endedAtMs: number;
  totalActiveMs: number;
  totalPausedMs: number;
  qualityRating: number | null;
  note: string;
  source: "timer" | "manual" | string;
  endReason: "user_stop" | "system_sleep" | "system_shutdown" | "crash_recovered" | "manual" | string;
  createdAtMs: number;
  updatedAtMs: number;
  segments: SessionSegment[];
}

export type TimerStatus = "idle" | "running" | "paused";

export interface IdleWindow {
  idleStartedMs: number;
  detectedAtMs: number;
  durationMs: number;
}

export interface RecoveryEvent {
  sessionId: string;
  recoveredMs: number;
  reason: string;
  endedAtMs: number;
  message: string;
}

export interface TimerSnapshot {
  status: TimerStatus;
  sessionId: string | null;
  subjectId: string | null;
  taskId: string | null;
  sessionStartedAtMs: number | null;
  currentSegmentStartMs: number | null;
  accumulatedStudyMs: number;
  accumulatedPauseMs: number;
  liveSessionStudyMs: number;
  liveTodayStudyMs: number;
  liveTodayRestMs: number;
  todayDate: string;
  serverNowMs: number;
  note: string;
  pendingIdle: IdleWindow | null;
  lastRecovery: RecoveryEvent | null;
}

export interface EvaluationTier {
  id: string;
  standardId: string;
  name: string;
  minMinutes: number;
  color: string;
  sortOrder: number;
  isTargetMet: boolean;
}

export interface EvaluationStandard {
  id: string;
  name: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  isDefault: boolean;
  isActiveOverride: boolean;
  dailyRestTargetMinutes: number | null;
  minQualityForTopTier: number | null;
  tiers: EvaluationTier[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StandardSnapshot {
  standardId: string;
  standardName: string;
  dailyRestTargetMinutes: number | null;
  minQualityForTopTier: number | null;
  tiers: EvaluationTier[];
  lockedAtMs: number;
}

export interface DayEvaluationResult {
  date: string;
  studyMs: number;
  restMs: number;
  standardId: string;
  standardName: string;
  isSnapshotLocked: boolean;
  currentTierName: string;
  currentTierColor: string;
  currentTierIndex: number;
  isTargetMet: boolean;
  nextTierName: string | null;
  nextTierMinMinutes: number | null;
  remainingToNextMs: number | null;
  targetMinMinutes: number | null;
  progressRatio: number;
  qualityRating: number | null;
  energyLevel: number | null;
  qualityConditionBlocked: boolean;
  tiers: EvaluationTier[];
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  sortOrder: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  subjectId: string | null;
  priority: number; // 1..4
  status: "todo" | "in_progress" | "done" | string;
  scheduledDate: string | null;
  dueDate: string | null;
  estimatedMinutes: number | null;
  actualMinutes: number;
  recurrence: "none" | "daily" | "weekdays" | "weekly" | "monthly" | string;
  completedAtMs: number | null;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
  subtasks: Subtask[];
}

export interface TimeBlock {
  id: string;
  date: string;
  title: string;
  subjectId: string | null;
  taskId: string | null;
  startMinute: number;
  endMinute: number;
  note: string;
  createdAtMs: number;
}

export interface Countdown {
  id: string;
  title: string;
  targetDate: string;
  subjectId: string | null;
  color: string;
  pinned: boolean;
  note: string;
  createdAtMs: number;
}

export interface DailyRecord {
  date: string;
  qualityRating: number | null;
  energyLevel: number | null;
  restMinutesManual: number;
  dailyNote: string;
  wins: string;
  improvements: string;
  lockedStandardSnapshot: StandardSnapshot | null;
  updatedAtMs: number;
}

export interface WeeklyReview {
  weekStart: string;
  summaryNote: string;
  highlights: string;
  adjustments: string;
  satisfactionRating: number | null;
  updatedAtMs: number;
}

export interface AppSettings {
  theme: "dark" | "light" | "system";
  heroClockMode: "today" | "session";
  minimizeToTray: boolean;
  autostartEnabled: boolean;
  autostartMinimized: boolean;
  idleDetectionEnabled: boolean;
  idleThresholdMinutes: number;
  openMiniOnStart: boolean;
  soundEffectsEnabled: boolean;
  dragonCompanionEnabled: boolean;
  hotkeyToggle: string;
  hotkeyStop: string;
  hotkeyMini: string;
  hotkeyShow: string;
  defaultSubjectId: string | null;
}

export interface SystemLogEntry {
  id: number;
  tsMs: number;
  kind: string;
  detail: string;
}

export interface DailyAnalyticsPoint {
  date: string;
  studyMs: number;
  restMs: number;
  plannedMinutes: number;
  tierName: string;
  tierColor: string;
  isTargetMet: boolean;
  qualityRating: number | null;
  sessionCount: number;
  standardName: string;
}

export interface SubjectBreakdownItem {
  subjectId: string | null;
  subjectName: string;
  color: string;
  studyMs: number;
  shareRatio: number;
  sessionCount: number;
  weeklyGoalMinutes: number | null;
}

export interface TierDistributionItem {
  tierName: string;
  color: string;
  daysCount: number;
  shareRatio: number;
}

export interface PhaseComparisonItem {
  standardId: string;
  standardName: string;
  dateRangeLabel: string;
  activeDays: number;
  totalStudyMs: number;
  avgDailyMs: number;
  targetHitRate: number;
  avgQuality: number | null;
}

export interface AnalyticsReport {
  rangeStart: string;
  rangeEnd: string;
  totalStudyMs: number;
  totalRestMs: number;
  activeDays: number;
  totalDays: number;
  avgDailyMs: number;
  avgActiveDayMs: number;
  targetMetDays: number;
  targetHitRate: number;
  avgQuality: number | null;
  plannedTotalMinutes: number;
  actualTotalMinutes: number;
  currentStreakDays: number;
  bestDayDate: string | null;
  bestDayMs: number;
  dailyPoints: DailyAnalyticsPoint[];
  subjectBreakdown: SubjectBreakdownItem[];
  tierDistribution: TierDistributionItem[];
  phaseComparisons: PhaseComparisonItem[];
  hourlyDistributionMs: number[];
}

export interface DayDetailBundle {
  date: string;
  eval: DayEvaluationResult;
  sessions: StudySession[];
  dailyRecord: DailyRecord;
  timeBlocks: TimeBlock[];
}

export interface HeatmapDay {
  date: string;
  studyMs: number;
  level: number;
  tierName: string;
  tierColor: string;
  sessionCount: number;
}

export interface StorageInfo {
  dataDir: string;
  dbPath: string;
  dbSizeBytes: number;
  backupCount: number;
  sessionCount: number;
  taskCount: number;
}

export interface DashboardBundle {
  timer: TimerSnapshot;
  todayEval: DayEvaluationResult;
  recent7Days: DailyAnalyticsPoint[];
  todaySessions: StudySession[];
  todayTasks: Task[];
  pinnedCountdowns: Countdown[];
  dailyRecord: DailyRecord;
  activeStandard: EvaluationStandard;
}

export type NavTab = "dashboard" | "planner" | "analytics" | "standards" | "settings";

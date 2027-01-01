use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subject {
    pub id: String,
    pub name: String,
    pub color: String,
    pub weekly_goal_minutes: Option<i64>,
    pub archived: bool,
    pub sort_order: i64,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSegment {
    pub id: String,
    pub session_id: String,
    pub start_ms: i64,
    pub end_ms: i64,
    /// "study" | "pause" | "idle_flagged"
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudySession {
    pub id: String,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub started_at_ms: i64,
    pub ended_at_ms: i64,
    pub total_active_ms: i64,
    pub total_paused_ms: i64,
    pub quality_rating: Option<i32>,
    pub note: String,
    /// "timer" | "manual"
    pub source: String,
    /// "user_stop" | "system_sleep" | "system_shutdown" | "crash_recovered" | "manual"
    pub end_reason: String,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub segments: Vec<SessionSegment>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TimerStatus {
    Idle,
    Running,
    Paused,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdleWindow {
    pub idle_started_ms: i64,
    pub detected_at_ms: i64,
    pub duration_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryEvent {
    pub session_id: String,
    pub recovered_ms: i64,
    pub reason: String,
    pub ended_at_ms: i64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerSnapshot {
    pub status: TimerStatus,
    pub session_id: Option<String>,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub session_started_at_ms: Option<i64>,
    pub current_segment_start_ms: Option<i64>,
    pub accumulated_study_ms: i64,
    pub accumulated_pause_ms: i64,
    pub live_session_study_ms: i64,
    pub live_today_study_ms: i64,
    pub live_today_rest_ms: i64,
    pub today_date: String,
    pub server_now_ms: i64,
    pub note: String,
    pub pending_idle: Option<IdleWindow>,
    pub last_recovery: Option<RecoveryEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaluationTier {
    pub id: String,
    pub standard_id: String,
    pub name: String,
    pub min_minutes: i64,
    pub color: String,
    pub sort_order: i64,
    pub is_target_met: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaluationStandard {
    pub id: String,
    pub name: String,
    pub description: String,
    /// Optional inclusive YYYY-MM-DD
    pub start_date: Option<String>,
    /// Optional inclusive YYYY-MM-DD
    pub end_date: Option<String>,
    pub is_default: bool,
    pub is_active_override: bool,
    pub daily_rest_target_minutes: Option<i64>,
    pub min_quality_for_top_tier: Option<i32>,
    pub tiers: Vec<EvaluationTier>,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StandardSnapshot {
    pub standard_id: String,
    pub standard_name: String,
    pub daily_rest_target_minutes: Option<i64>,
    pub min_quality_for_top_tier: Option<i32>,
    pub tiers: Vec<EvaluationTier>,
    pub locked_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayEvaluationResult {
    pub date: String,
    pub study_ms: i64,
    pub rest_ms: i64,
    pub standard_id: String,
    pub standard_name: String,
    pub is_snapshot_locked: bool,
    pub current_tier_name: String,
    pub current_tier_color: String,
    pub current_tier_index: usize,
    pub is_target_met: bool,
    pub next_tier_name: Option<String>,
    pub next_tier_min_minutes: Option<i64>,
    pub remaining_to_next_ms: Option<i64>,
    pub target_min_minutes: Option<i64>,
    pub progress_ratio: f64,
    pub quality_rating: Option<i32>,
    pub energy_level: Option<i32>,
    pub quality_condition_blocked: bool,
    pub tiers: Vec<EvaluationTier>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subtask {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub completed: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: String,
    pub subject_id: Option<String>,
    /// 1 = low, 2 = medium, 3 = high, 4 = urgent
    pub priority: i32,
    /// "todo" | "in_progress" | "done"
    pub status: String,
    pub scheduled_date: Option<String>,
    pub due_date: Option<String>,
    pub estimated_minutes: Option<i64>,
    pub actual_minutes: i64,
    /// "none" | "daily" | "weekdays" | "weekly" | "monthly"
    pub recurrence: String,
    pub completed_at_ms: Option<i64>,
    pub sort_order: i64,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub subtasks: Vec<Subtask>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeBlock {
    pub id: String,
    pub date: String,
    pub title: String,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    /// Minutes from local midnight (0..1440)
    pub start_minute: i64,
    pub end_minute: i64,
    pub note: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Countdown {
    pub id: String,
    pub title: String,
    pub target_date: String,
    pub subject_id: Option<String>,
    pub color: String,
    pub pinned: bool,
    pub note: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyRecord {
    pub date: String,
    pub quality_rating: Option<i32>,
    pub energy_level: Option<i32>,
    pub rest_minutes_manual: i64,
    pub daily_note: String,
    pub wins: String,
    pub improvements: String,
    pub locked_standard_snapshot: Option<StandardSnapshot>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeeklyReview {
    pub week_start: String, // Monday YYYY-MM-DD
    pub summary_note: String,
    pub highlights: String,
    pub adjustments: String,
    pub satisfaction_rating: Option<i32>,
    pub updated_at_ms: i64,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// "dark" | "light" | "system"
    pub theme: String,
    /// "today" | "session"
    pub hero_clock_mode: String,
    pub minimize_to_tray: bool,
    pub autostart_enabled: bool,
    pub autostart_minimized: bool,
    pub idle_detection_enabled: bool,
    pub idle_threshold_minutes: i64,
    pub open_mini_on_start: bool,
    #[serde(default = "default_true")]
    pub sound_effects_enabled: bool,
    #[serde(default = "default_true")]
    pub dragon_companion_enabled: bool,
    pub hotkey_toggle: String,
    pub hotkey_stop: String,
    pub hotkey_mini: String,
    pub hotkey_show: String,
    pub default_subject_id: Option<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            hero_clock_mode: "today".to_string(),
            minimize_to_tray: true,
            autostart_enabled: true,
            autostart_minimized: false,
            idle_detection_enabled: false,
            idle_threshold_minutes: 20,
            open_mini_on_start: false,
            sound_effects_enabled: true,
            dragon_companion_enabled: false,
            hotkey_toggle: "Ctrl+Alt+Space".to_string(),
            hotkey_stop: "Ctrl+Alt+S".to_string(),
            hotkey_mini: "Ctrl+Alt+M".to_string(),
            hotkey_show: "Ctrl+Alt+A".to_string(),
            default_subject_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemLogEntry {
    pub id: i64,
    pub ts_ms: i64,
    pub kind: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyAnalyticsPoint {
    pub date: String,
    pub study_ms: i64,
    pub rest_ms: i64,
    pub planned_minutes: i64,
    pub tier_name: String,
    pub tier_color: String,
    pub is_target_met: bool,
    pub quality_rating: Option<i32>,
    pub session_count: usize,
    pub standard_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectBreakdownItem {
    pub subject_id: Option<String>,
    pub subject_name: String,
    pub color: String,
    pub study_ms: i64,
    pub share_ratio: f64,
    pub session_count: usize,
    pub weekly_goal_minutes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TierDistributionItem {
    pub tier_name: String,
    pub color: String,
    pub days_count: usize,
    pub share_ratio: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhaseComparisonItem {
    pub standard_id: String,
    pub standard_name: String,
    pub date_range_label: String,
    pub active_days: usize,
    pub total_study_ms: i64,
    pub avg_daily_ms: i64,
    pub target_hit_rate: f64,
    pub avg_quality: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsReport {
    pub range_start: String,
    pub range_end: String,
    pub total_study_ms: i64,
    pub total_rest_ms: i64,
    pub active_days: usize,
    pub total_days: usize,
    pub avg_daily_ms: i64,
    pub avg_active_day_ms: i64,
    pub target_met_days: usize,
    pub target_hit_rate: f64,
    pub avg_quality: Option<f64>,
    pub planned_total_minutes: i64,
    pub actual_total_minutes: i64,
    pub current_streak_days: usize,
    pub best_day_date: Option<String>,
    pub best_day_ms: i64,
    pub daily_points: Vec<DailyAnalyticsPoint>,
    pub subject_breakdown: Vec<SubjectBreakdownItem>,
    pub tier_distribution: Vec<TierDistributionItem>,
    pub phase_comparisons: Vec<PhaseComparisonItem>,
    /// Exact study milliseconds per local clock hour (index 0..23)
    pub hourly_distribution_ms: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayDetailBundle {
    pub date: String,
    pub eval: DayEvaluationResult,
    pub sessions: Vec<StudySession>,
    pub daily_record: DailyRecord,
    pub time_blocks: Vec<TimeBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeatmapDay {
    pub date: String,
    pub study_ms: i64,
    pub level: u8, // 0..4
    pub tier_name: String,
    pub tier_color: String,
    pub session_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
    pub schema_version: i32,
    pub exported_at_ms: i64,
    pub app_version: String,
    pub subjects: Vec<Subject>,
    pub evaluation_standards: Vec<EvaluationStandard>,
    pub study_sessions: Vec<StudySession>,
    pub tasks: Vec<Task>,
    pub time_blocks: Vec<TimeBlock>,
    pub countdowns: Vec<Countdown>,
    pub daily_records: Vec<DailyRecord>,
    pub weekly_reviews: Vec<WeeklyReview>,
    pub settings: AppSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub data_dir: String,
    pub db_path: String,
    pub db_size_bytes: u64,
    pub backup_count: usize,
    pub session_count: usize,
    pub task_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardBundle {
    pub timer: TimerSnapshot,
    pub today_eval: DayEvaluationResult,
    pub recent_7_days: Vec<DailyAnalyticsPoint>,
    pub today_sessions: Vec<StudySession>,
    pub today_tasks: Vec<Task>,
    pub pinned_countdowns: Vec<Countdown>,
    pub daily_record: DailyRecord,
    pub active_standard: EvaluationStandard,
}

// Input DTOs
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSubjectInput {
    pub name: String,
    pub color: String,
    pub weekly_goal_minutes: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSubjectInput {
    pub id: String,
    pub name: String,
    pub color: String,
    pub weekly_goal_minutes: Option<i64>,
    pub archived: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSessionInput {
    pub id: Option<String>,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub started_at_ms: i64,
    pub ended_at_ms: i64,
    pub total_paused_ms: Option<i64>,
    pub quality_rating: Option<i32>,
    pub note: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveStandardInput {
    pub id: Option<String>,
    pub name: String,
    pub description: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub is_default: bool,
    pub is_active_override: bool,
    pub daily_rest_target_minutes: Option<i64>,
    pub min_quality_for_top_tier: Option<i32>,
    pub tiers: Vec<SaveTierInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTierInput {
    pub id: Option<String>,
    pub name: String,
    pub min_minutes: i64,
    pub color: String,
    pub is_target_met: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTaskInput {
    pub id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub subject_id: Option<String>,
    pub priority: Option<i32>,
    pub status: Option<String>,
    pub scheduled_date: Option<String>,
    pub due_date: Option<String>,
    pub estimated_minutes: Option<i64>,
    pub recurrence: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTimeBlockInput {
    pub id: Option<String>,
    pub date: String,
    pub title: String,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub start_minute: i64,
    pub end_minute: i64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCountdownInput {
    pub id: Option<String>,
    pub title: String,
    pub target_date: String,
    pub subject_id: Option<String>,
    pub color: String,
    pub pinned: bool,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDailyRecordInput {
    pub date: String,
    pub quality_rating: Option<i32>,
    pub clear_quality_rating: Option<bool>,
    pub energy_level: Option<i32>,
    pub clear_energy_level: Option<bool>,
    pub rest_minutes_manual: Option<i64>,
    pub daily_note: Option<String>,
    pub wins: Option<String>,
    pub improvements: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveWeeklyReviewInput {
    pub week_start: String,
    pub summary_note: String,
    pub highlights: String,
    pub adjustments: String,
    pub satisfaction_rating: Option<i32>,
}

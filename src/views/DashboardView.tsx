import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Plus,
  Check,
  ChevronDown,
  Clock,
  ArrowUpRight,
  Pencil,
  AlertCircle,
  Coffee,
  Sparkles,
  CalendarClock,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAxiom } from "@/context/AxiomContext";
import { useLiveClock } from "@/hooks/useLiveClock";
import {
  daysUntilISO,
  endReasonLabel,
  formatClockHMS,
  formatDateVietnamese,
  formatDurationCompact,
  formatMinutesCompact,
  formatTimeHM,
  priorityMeta,
  todayISO,
} from "@/lib/format";
import { SessionEditModal } from "@/components/SessionEditModal";
import type { StudySession } from "@/types/axiom";

export const DashboardView: React.FC = () => {
  const {
    dashboard,
    timer,
    subjects,
    settings,
    updateSettings,
    refreshAll,
    notify,
    setActiveTab,
    quickAddFocusTrigger,
  } = useAxiom();

  const live = useLiveClock(timer);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [subjectPickerOpen, setSubjectPickerOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState("");
  const [quickTaskPriority, setQuickTaskPriority] = useState(2);
  const [quickTaskFocused, setQuickTaskFocused] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [hoveredSparkIdx, setHoveredSparkIdx] = useState<number | null>(null);
  const quickTaskInputRef = useRef<HTMLInputElement | null>(null);
  const subjectDropdownRef = useRef<HTMLDivElement | null>(null);

  // Sync subject picker with active timer or default setting
  useEffect(() => {
    if (timer?.status !== "idle" && timer?.subjectId !== undefined) {
      setSelectedSubjectId(timer.subjectId);
    } else if (selectedSubjectId === null && settings.defaultSubjectId) {
      setSelectedSubjectId(settings.defaultSubjectId);
    }
  }, [timer?.status, timer?.subjectId, settings.defaultSubjectId]);

  // Focus quick-add input when user presses 'N'
  useEffect(() => {
    if (quickAddFocusTrigger > 0) {
      quickTaskInputRef.current?.focus();
    }
  }, [quickAddFocusTrigger]);

  // Close subject dropdown on outside click
  useEffect(() => {
    if (!subjectPickerOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(e.target as Node)) {
        setSubjectPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [subjectPickerOpen]);

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // Compute live evaluation dynamically from live.todayStudyMs so tier badge & remaining distance tick live!
  const liveEval = useMemo(() => {
    const base = dashboard?.todayEval;
    if (!base) return null;
    const tiers = base.tiers;
    const minsExact = live.todayStudyMs / 60_000;
    let idx = 0;
    for (let i = 0; i < tiers.length; i++) {
      if (minsExact >= tiers[i].minMinutes) idx = i;
    }
    const minQ = dashboard?.activeStandard.minQualityForTopTier;
    let qualityBlocked = false;
    if (minQ && idx === tiers.length - 1 && tiers.length > 1) {
      if ((base.qualityRating ?? 0) < minQ) {
        idx -= 1;
        qualityBlocked = true;
      }
    }
    const cur = tiers[idx] ?? tiers[0];
    const next = tiers[idx + 1] ?? null;
    const remainingMs = next ? Math.max(0, next.minMinutes * 60_000 - live.todayStudyMs) : null;
    const maxMin = Math.max(tiers[tiers.length - 1]?.minMinutes ?? 480, 60);
    const ratio = Math.min(1, Math.max(0, minsExact / maxMin));
    return {
      ...base,
      currentTierName: cur?.name ?? base.currentTierName,
      currentTierColor: cur?.color ?? base.currentTierColor,
      currentTierIndex: idx,
      isTargetMet: cur?.isTargetMet ?? base.isTargetMet,
      nextTierName: next?.name ?? null,
      nextTierMinMinutes: next?.minMinutes ?? null,
      remainingToNextMs: remainingMs,
      progressRatio: ratio,
      maxMin,
      qualityConditionBlocked: qualityBlocked,
    };
  }, [dashboard, live.todayStudyMs]);

  if (!dashboard || !timer || !liveEval) {
    return (
      <div className="h-full flex items-center justify-center text-[13px]" style={{ color: "var(--text-tertiary)" }}>
        Đang tải dữ liệu học tập…
      </div>
    );
  }

  const isRunning = timer.status === "running";
  const isPaused = timer.status === "paused";
  const isIdle = timer.status === "idle";
  const clockMode = settings.heroClockMode;
  const heroMs = clockMode === "session" && !isIdle ? live.sessionStudyMs : live.todayStudyMs;
  const heroClock = formatClockHMS(heroMs);
  const currentSubj = selectedSubjectId ? subjectMap.get(selectedSubjectId) ?? null : null;
  const activeTask = timer.taskId
    ? dashboard.todayTasks.find((t) => t.id === timer.taskId) ?? null
    : null;

  const handleStart = async () => {
    try {
      await api.timerStart(selectedSubjectId, null);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handlePause = async () => {
    try {
      await api.timerPause();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleResume = async () => {
    try {
      await api.timerResume();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleStop = async () => {
    try {
      const [saved] = await api.timerStop(null, null);
      if (saved) {
        notify(`Đã lưu phiên học · ${formatDurationCompact(saved.totalActiveMs)}`, "accent");
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSelectSubject = async (sid: string | null) => {
    setSelectedSubjectId(sid);
    setSubjectPickerOpen(false);
    if (!isIdle) {
      try {
        await api.timerUpdateContext(sid, null);
      } catch (err) {
        notify(String(err), "error");
      }
    }
  };

  const handleRateQuality = async (q: number) => {
    const clearing = dashboard.dailyRecord.qualityRating === q;
    try {
      await api.saveDailyRecord({
        date: timer.todayDate,
        qualityRating: clearing ? null : q,
        clearQualityRating: clearing,
      });
      await refreshAll();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleQuickAddRest = async (deltaMin: number) => {
    try {
      await api.saveDailyRecord({
        date: timer.todayDate,
        restMinutesManual: (dashboard.dailyRecord.restMinutesManual ?? 0) + deltaMin,
      });
      await refreshAll();
      notify(`Đã ghi +${deltaMin}p nghỉ ngơi`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) return;
    try {
      await api.saveTask({
        title: quickTaskTitle.trim(),
        subjectId: selectedSubjectId,
        priority: quickTaskPriority,
        scheduledDate: todayISO(),
      });
      setQuickTaskTitle("");
      setQuickTaskPriority(2);
      await refreshAll();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleStartForTask = async (taskId: string, subjId: string | null) => {
    try {
      if (!isIdle) {
        await api.timerUpdateContext(subjId ?? selectedSubjectId, taskId);
        notify("Đã gắn nhiệm vụ vào phiên đang chạy", "accent");
      } else {
        await api.timerStart(subjId ?? selectedSubjectId, taskId);
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const toggleHeroClockMode = () => {
    updateSettings({
      ...settings,
      heroClockMode: settings.heroClockMode === "today" ? "session" : "today",
    });
  };

  // Sparkline 7-day data (inject live today into last bar)
  const spark7 = dashboard.recent7Days.map((pt, idx) =>
    idx === dashboard.recent7Days.length - 1
      ? { ...pt, studyMs: live.todayStudyMs, tierColor: liveEval.currentTierColor, tierName: liveEval.currentTierName }
      : pt
  );
  const sparkMaxMs = Math.max(
    ...spark7.map((d) => d.studyMs),
    (liveEval.targetMinMinutes ?? 240) * 60_000,
    3_600_000
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-[1080px] mx-auto px-8 py-6 flex flex-col gap-6">
        {/* Quiet Recovery Banner (only after sleep auto-save or crash recovery) */}
        {timer.lastRecovery && (
          <div
            className="animate-axiom-in px-4 py-2.5 rounded-lg flex items-center justify-between gap-4 text-[12.5px]"
            style={{
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
              <span className="truncate">{timer.lastRecovery.message}</span>
            </div>
            <button
              type="button"
              onClick={() => api.timerDismissRecovery().catch(() => {})}
              className="ax-btn-ghost px-2 py-1 rounded text-[12px] shrink-0 cursor-pointer flex items-center gap-1"
            >
              <X size={13} /> Đóng
            </button>
          </div>
        )}

        {/* Quiet Non-Destructive Idle Window Prompt */}
        {timer.pendingIdle && (
          <div
            className="animate-axiom-in px-4 py-3 rounded-lg flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center gap-2.5">
              <Coffee size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
              <span>
                Không có thao tác chuột/phím trong{" "}
                <strong className="font-mono-num">
                  {formatDurationCompact(timer.pendingIdle.durationMs)}
                </strong>{" "}
                ({formatTimeHM(timer.pendingIdle.idleStartedMs)}–
                {formatTimeHM(timer.pendingIdle.detectedAtMs)}). Bạn vẫn đang học ngoài máy?
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => api.timerResolveIdle("keep").catch(() => {})}
                className="ax-btn-primary h-7 px-3 rounded-md text-[12px] cursor-pointer"
              >
                Giữ nguyên
              </button>
              <button
                type="button"
                onClick={() => api.timerResolveIdle("convert_to_pause").catch(() => {})}
                className="ax-btn-subtle h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
              >
                Chuyển thành nghỉ
              </button>
              <button
                type="button"
                onClick={() => api.timerResolveIdle("trim").catch(() => {})}
                className="ax-btn-ghost h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
              >
                Cắt bỏ
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            HERO STAGE — PRECISION CHRONOGRAPH & TIER RULER
            ================================================================ */}
        <section
          className="relative pt-3 pb-7 border-b"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {/* Restrained warm ambient glow ONLY while actively studying */}
          <div
            className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 w-[560px] h-[250px] rounded-full blur-3xl transition-opacity duration-700"
            style={{
              background: "radial-gradient(circle, var(--accent-glow) 0%, transparent 72%)",
              opacity: isRunning ? 1 : 0,
            }}
          />

          {/* Top context strip */}
          <div className="relative flex items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
              <span>{formatDateVietnamese(timer.todayDate, "full")}</span>
              <span style={{ color: "var(--text-tertiary)" }}>·</span>
              <button
                type="button"
                onClick={() => setActiveTab("standards")}
                className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Xem hoặc chuyển bộ tiêu chuẩn đánh giá"
              >
                <span>{liveEval.standardName}</span>
                <ArrowUpRight size={12.5} style={{ color: "var(--text-tertiary)" }} />
              </button>
            </div>

            {/* Subject inline picker */}
            <div className="relative" ref={subjectDropdownRef}>
              <button
                type="button"
                onClick={() => setSubjectPickerOpen((o) => !o)}
                className="h-8 px-3 rounded-full ax-btn-subtle flex items-center gap-2 text-[12.5px] cursor-pointer"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: currentSubj?.color ?? "var(--text-tertiary)" }}
                />
                <span className="max-w-[190px] truncate">
                  {currentSubj ? currentSubj.name : "Chọn môn học"}
                </span>
                <ChevronDown size={13} style={{ color: "var(--text-tertiary)" }} />
              </button>

              {subjectPickerOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-[230px] rounded-xl p-1.5 z-30 animate-axiom-in"
                  style={{ background: "var(--bg-elevated)", boxShadow: "var(--shadow-popover)" }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSubject(null)}
                    className="w-full h-8 px-2.5 rounded-lg ax-btn-ghost flex items-center justify-between text-[12.5px] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: "var(--text-tertiary)" }}
                      />
                      Không phân môn
                    </span>
                    {selectedSubjectId === null && <Check size={13} style={{ color: "var(--accent)" }} />}
                  </button>
                  {activeSubjects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSubject(s.id)}
                      className="w-full h-8 px-2.5 rounded-lg ax-btn-ghost flex items-center justify-between text-[12.5px] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: s.color }}
                        />
                        <span className="truncate">{s.name}</span>
                      </span>
                      {selectedSubjectId === s.id && (
                        <Check size={13} style={{ color: "var(--accent)" }} />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Centerpiece Chronograph */}
          <div className="relative flex flex-col items-center text-center my-2">
            {/* Live status whisper pill */}
            <div className="flex items-center gap-2 mb-2 text-[12px]">
              <span
                className={`w-2 h-2 rounded-full ${isRunning ? "animate-axiom-breathe" : ""}`}
                style={{
                  background: isRunning
                    ? "var(--accent)"
                    : isPaused
                      ? "var(--text-secondary)"
                      : "var(--text-tertiary)",
                }}
              />
              <span
                className="font-medium tracking-[0.02em]"
                style={{
                  color: isRunning ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {isRunning
                  ? "Đang tập trung"
                  : isPaused
                    ? "Đang tạm dừng"
                    : "Tổng thời gian học hôm nay"}
              </span>
              {!isIdle && (
                <>
                  <span style={{ color: "var(--text-tertiary)" }}>·</span>
                  <button
                    type="button"
                    onClick={toggleHeroClockMode}
                    className="font-mono-num hover:underline cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                    title="Nhấp để đổi hiển thị chính giữa Tổng hôm nay và Phiên hiện tại"
                  >
                    {clockMode === "today"
                      ? `Phiên này ${formatClockHMS(live.sessionStudyMs).full}`
                      : `Tổng hôm nay ${formatClockHMS(live.todayStudyMs).full}`}
                  </button>
                </>
              )}
            </div>

            {/* Giant Architectural Tabular Clock */}
            <button
              type="button"
              onClick={() => !isIdle && toggleHeroClockMode()}
              className="font-clock select-none leading-none tracking-[-0.04em] cursor-pointer bg-transparent border-0 p-0"
              style={{
                fontSize: "clamp(64px, 8.5vw, 96px)",
                fontWeight: 300,
                color: "var(--text-primary)",
              }}
              title={!isIdle ? "Nhấp để hoán đổi Tổng hôm nay / Phiên hiện tại" : undefined}
            >
              <span>{heroClock.h}</span>
              <span
                className="mx-[0.04em] transition-opacity duration-300"
                style={{ color: isRunning ? "var(--accent)" : "var(--text-tertiary)" }}
              >
                :
              </span>
              <span>{heroClock.m}</span>
              <span
                className="mx-[0.04em]"
                style={{ color: "var(--text-tertiary)", opacity: 0.65 }}
              >
                :
              </span>
              <span style={{ color: "var(--text-secondary)", fontWeight: 200 }}>
                {heroClock.s}
              </span>
            </button>

            {activeTask && (
              <div
                className="mt-2.5 text-[12px] flex items-center gap-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                <Sparkles size={12} style={{ color: "var(--accent)" }} />
                <span>Đang làm: {activeTask.title}</span>
              </div>
            )}

            {/* Primary One-Action Controls */}
            <div className="mt-6 flex items-center justify-center gap-2.5">
              {isIdle && (
                <>
                  <button
                    type="button"
                    onClick={handleStart}
                    className="ax-btn-primary h-10 px-6 rounded-full flex items-center gap-2 text-[13.5px] cursor-pointer"
                  >
                    <Play size={14} fill="currentColor" />
                    <span>Bắt đầu học</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSession(null);
                      setSessionModalOpen(true);
                    }}
                    className="ax-btn-subtle h-10 px-4 rounded-full flex items-center gap-1.5 text-[12.5px] cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Ghi thủ công</span>
                  </button>
                </>
              )}

              {isRunning && (
                <>
                  <button
                    type="button"
                    onClick={handlePause}
                    className="ax-btn-primary h-10 px-6 rounded-full flex items-center gap-2 text-[13.5px] cursor-pointer"
                  >
                    <Pause size={14} fill="currentColor" />
                    <span>Tạm dừng</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="ax-btn-subtle h-10 px-5 rounded-full flex items-center gap-2 text-[13px] cursor-pointer"
                  >
                    <Square size={12.5} fill="currentColor" />
                    <span>Kết thúc phiên</span>
                  </button>
                </>
              )}

              {isPaused && (
                <>
                  <button
                    type="button"
                    onClick={handleResume}
                    className="ax-btn-primary h-10 px-6 rounded-full flex items-center gap-2 text-[13.5px] cursor-pointer"
                  >
                    <Play size={14} fill="currentColor" />
                    <span>Tiếp tục</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="ax-btn-subtle h-10 px-5 rounded-full flex items-center gap-2 text-[13px] cursor-pointer"
                  >
                    <Square size={12.5} fill="currentColor" />
                    <span>Kết thúc & lưu</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Precision Architectural Tier Scale */}
          <div className="mt-8 max-w-[780px] mx-auto">
            <div className="flex items-baseline justify-between gap-4 mb-2.5 text-[12.5px]">
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: liveEval.currentTierColor }}
                />
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {liveEval.currentTierName}
                </span>
                {liveEval.qualityConditionBlocked && (
                  <span className="text-[11.5px]" style={{ color: "var(--accent)" }}>
                    (Cần chất lượng ≥ {dashboard.activeStandard.minQualityForTopTier}/5 để đạt mức cao nhất)
                  </span>
                )}
              </div>
              <div className="font-mono-num text-[12px]" style={{ color: "var(--text-secondary)" }}>
                {liveEval.nextTierName && liveEval.remainingToNextMs !== null ? (
                  <>
                    Còn{" "}
                    <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>
                      {formatDurationCompact(liveEval.remainingToNextMs)}
                    </span>{" "}
                    nữa đạt “{liveEval.nextTierName}”
                  </>
                ) : (
                  <span style={{ color: liveEval.currentTierColor }}>
                    Đã chạm ngưỡng cao nhất của giai đoạn
                  </span>
                )}
              </div>
            </div>

            {/* Calibrated hairline scale track */}
            <div className="relative pt-1 pb-5">
              <div
                className="h-[3px] w-full rounded-full overflow-hidden"
                style={{ background: "var(--border-subtle)" }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, liveEval.progressRatio * 100))}%`,
                    background: liveEval.currentTierColor,
                  }}
                />
              </div>

              {/* Threshold ticks */}
              {liveEval.tiers.map((tier) => {
                const pct = Math.min(100, (tier.minMinutes / liveEval.maxMin) * 100);
                const reached = live.todayStudyMs >= tier.minMinutes * 60_000;
                const alignClass =
                  pct <= 2 ? "translate-x-0" : pct >= 96 ? "-translate-x-full" : "-translate-x-1/2";
                return (
                  <div
                    key={tier.id}
                    className={`absolute top-0 flex flex-col items-center ${alignClass}`}
                    style={{ left: `${pct}%` }}
                  >
                    <span
                      className="w-[1px] h-[9px]"
                      style={{
                        background: reached ? tier.color : "var(--border-strong)",
                      }}
                    />
                    <span
                      className="mt-1 text-[10.5px] font-mono-num whitespace-nowrap"
                      style={{
                        color: reached ? "var(--text-secondary)" : "var(--text-tertiary)",
                      }}
                    >
                      {tier.minMinutes === 0 ? "0g" : formatMinutesCompact(tier.minMinutes)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4-Column Borderless Hairline Metrics Ribbon (strictly separating hours, tier, quality, rest, 7d rhythm) */}
          <div
            className="mt-4 pt-5 border-t grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {/* 1. Target Completion */}
            <div className="lg:pr-5">
              <div className="text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--text-tertiary)" }}>
                Mục tiêu ngày
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[16px] font-medium font-mono-num">
                  {liveEval.targetMinMinutes
                    ? `${Math.min(999, Math.round((live.todayStudyMs / (liveEval.targetMinMinutes * 60_000)) * 100))}%`
                    : "—"}
                </span>
                <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  {liveEval.targetMinMinutes
                    ? `ngưỡng ${formatMinutesCompact(liveEval.targetMinMinutes)}`
                    : "chưa đặt ngưỡng"}
                </span>
              </div>
            </div>

            {/* 2. Independent Self-Assessed Focus Quality */}
            <div className="lg:px-5">
              <div className="text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--text-tertiary)" }}>
                Chất lượng tự đánh giá
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((q) => {
                  const active = (dashboard.dailyRecord.qualityRating ?? 0) >= q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleRateQuality(q)}
                      className="w-6 h-6 rounded-md text-[11.5px] font-mono-num flex items-center justify-center transition-colors cursor-pointer"
                      style={{
                        background: active ? "var(--accent-soft)" : "var(--bg-hover)",
                        color: active ? "var(--accent)" : "var(--text-tertiary)",
                        border: `1px solid ${active ? "var(--accent-border)" : "transparent"}`,
                      }}
                      title={`Đánh giá chất lượng tập trung hôm nay: ${q}/5`}
                    >
                      {q}
                    </button>
                  );
                })}
                <span className="ml-1 text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                  /5
                </span>
              </div>
            </div>

            {/* 3. Explicit Rest / Recovery Fund */}
            <div className="lg:px-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--text-tertiary)" }}>
                  Quỹ nghỉ ngơi
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickAddRest(15)}
                  className="text-[11px] ax-btn-ghost px-1.5 py-0.5 rounded font-mono-num cursor-pointer"
                  title="Cộng nhanh 15 phút nghỉ ngơi vào hôm nay"
                >
                  +15p
                </button>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[16px] font-medium font-mono-num">
                  {formatDurationCompact(live.todayRestMs)}
                </span>
                {dashboard.activeStandard.dailyRestTargetMinutes ? (
                  <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                    / {formatMinutesCompact(dashboard.activeStandard.dailyRestTargetMinutes)}
                  </span>
                ) : null}
              </div>
            </div>

            {/* 4. 7-Day Study Rhythm Mini Chart */}
            <div className="lg:pl-5 relative">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-[0.06em]" style={{ color: "var(--text-tertiary)" }}>
                  Nhịp 7 ngày gần nhất
                </span>
                {hoveredSparkIdx !== null && spark7[hoveredSparkIdx] && (
                  <span className="text-[11px] font-mono-num" style={{ color: "var(--text-primary)" }}>
                    {formatDateVietnamese(spark7[hoveredSparkIdx].date, "short")} ·{" "}
                    {formatDurationCompact(spark7[hoveredSparkIdx].studyMs)}
                  </span>
                )}
              </div>
              <div className="mt-2 h-[28px] flex items-end gap-1.5">
                {spark7.map((d, idx) => {
                  const hPct = d.studyMs > 0 ? Math.max(14, (d.studyMs / sparkMaxMs) * 100) : 8;
                  const isToday = idx === spark7.length - 1;
                  return (
                    <div
                      key={d.date}
                      className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer group"
                      onMouseEnter={() => setHoveredSparkIdx(idx)}
                      onMouseLeave={() => setHoveredSparkIdx(null)}
                      onClick={() => setActiveTab("analytics")}
                    >
                      <div
                        className="w-full rounded-[2px] transition-all duration-150"
                        style={{
                          height: `${hPct}%`,
                          background:
                            d.studyMs > 0 ? d.tierColor : "var(--border-subtle)",
                          opacity: hoveredSparkIdx === null || hoveredSparkIdx === idx ? (isToday ? 1 : 0.78) : 0.35,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            LOWER SPLIT — KEY TASKS + TODAY SESSIONS & COUNTDOWNS
            ================================================================ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8">
          {/* Left 7 cols: Today's Important Tasks */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-semibold tracking-[0.01em]">
                Trọng tâm hôm nay
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab("planner")}
                className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer"
              >
                Mở Kế hoạch <ArrowUpRight size={13} />
              </button>
            </div>

            {/* Instant zero-friction inline quick-add */}
            <form
              onSubmit={handleQuickAddTask}
              className="mb-3 rounded-lg transition-colors"
              style={{
                background: quickTaskFocused ? "var(--bg-surface)" : "transparent",
                border: `1px solid ${quickTaskFocused ? "var(--border-subtle)" : "var(--border-hairline)"}`,
              }}
            >
              <div className="flex items-center px-3 h-9 gap-2">
                <Plus size={14} style={{ color: "var(--text-tertiary)" }} />
                <input
                  ref={quickTaskInputRef}
                  type="text"
                  value={quickTaskTitle}
                  onFocus={() => setQuickTaskFocused(true)}
                  onBlur={() => !quickTaskTitle && setQuickTaskFocused(false)}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder="Thêm nhiệm vụ mới cho hôm nay… (phím N)"
                  className="flex-1 bg-transparent border-0 outline-none text-[13px]"
                  style={{ color: "var(--text-primary)" }}
                />
                {quickTaskTitle.trim() && (
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4].map((p) => {
                      const pm = priorityMeta(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setQuickTaskPriority(p)}
                          className="w-5 h-5 rounded text-[10.5px] font-mono-num flex items-center justify-center cursor-pointer"
                          style={{
                            background: quickTaskPriority === p ? `${pm.color}28` : "transparent",
                            color: quickTaskPriority === p ? pm.color : "var(--text-tertiary)",
                          }}
                          title={`Ưu tiên: ${pm.label}`}
                        >
                          P{p}
                        </button>
                      );
                    })}
                    <button
                      type="submit"
                      className="ax-btn-primary h-6 px-2.5 rounded text-[11.5px] ml-1 cursor-pointer"
                    >
                      Lưu
                    </button>
                  </div>
                )}
              </div>
            </form>

            {/* Task rows */}
            <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              {dashboard.todayTasks.length === 0 ? (
                <div className="py-8 text-center text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Chưa có nhiệm vụ nào cho hôm nay. Gõ ở trên để thêm trong vài giây.
                </div>
              ) : (
                dashboard.todayTasks.slice(0, 8).map((task) => {
                  const subj = task.subjectId ? subjectMap.get(task.subjectId) : null;
                  const done = task.status === "done";
                  const pm = priorityMeta(task.priority);
                  const isActiveTask = timer.taskId === task.id && !isIdle;
                  return (
                    <div
                      key={task.id}
                      className="group py-2.5 px-1.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] rounded-md transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => api.toggleTaskComplete(task.id).catch(() => {})}
                          className="w-[17px] h-[17px] rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                          style={{
                            borderColor: done ? "var(--success)" : pm.color,
                            background: done ? "var(--success)" : "transparent",
                            color: "#fff",
                          }}
                          aria-label="Đánh dấu hoàn thành"
                        >
                          {done && <Check size={11} strokeWidth={2.6} />}
                        </button>

                        <div className="min-w-0">
                          <div
                            className="text-[13px] truncate"
                            style={{
                              textDecoration: done ? "line-through" : "none",
                              color: done ? "var(--text-tertiary)" : "var(--text-primary)",
                            }}
                          >
                            {task.title}
                          </div>
                          <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                            {subj && (
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ background: subj.color }}
                                />
                                {subj.name}
                              </span>
                            )}
                            {task.estimatedMinutes && (
                              <span className="font-mono-num">
                                {task.actualMinutes > 0
                                  ? `${formatMinutesCompact(task.actualMinutes)} / ${formatMinutesCompact(task.estimatedMinutes)}`
                                  : `~${formatMinutesCompact(task.estimatedMinutes)}`}
                              </span>
                            )}
                            {task.subtasks.length > 0 && (
                              <span className="font-mono-num">
                                {task.subtasks.filter((st) => st.completed).length}/{task.subtasks.length} mục con
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {!done && (
                        <button
                          type="button"
                          onClick={() => handleStartForTask(task.id, task.subjectId)}
                          className={`h-7 px-2 rounded-md text-[11.5px] flex items-center gap-1 shrink-0 transition-opacity cursor-pointer ${
                            isActiveTask
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 ax-btn-ghost"
                          }`}
                          style={
                            isActiveTask
                              ? { background: "var(--accent-soft)", color: "var(--accent)" }
                              : undefined
                          }
                          title="Bắt đầu tập trung vào nhiệm vụ này"
                        >
                          <Play size={11} fill="currentColor" />
                          <span>{isActiveTask ? "Đang học" : "Học"}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right 5 cols: Today's Recorded Sessions + Pinned Countdowns */}
          <div
            className="lg:col-span-5 lg:pl-7 lg:border-l flex flex-col gap-6"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {/* Today's Sessions */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13px] font-semibold tracking-[0.01em] flex items-center gap-2">
                  <span>Phiên học hôm nay</span>
                  <span
                    className="font-mono-num text-[11.5px] font-normal"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {dashboard.todaySessions.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSession(null);
                    setSessionModalOpen(true);
                  }}
                  className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={13} /> Bổ sung
                </button>
              </div>

              {dashboard.todaySessions.length === 0 ? (
                <div className="py-6 text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Chưa có phiên học nào kết thúc trong hôm nay.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                  {dashboard.todaySessions.map((sess) => {
                    const subj = sess.subjectId ? subjectMap.get(sess.subjectId) : null;
                    const [ty, tm, td] = timer.todayDate.split("-").map(Number);
                    const dayStartMs = new Date(ty, tm - 1, td, 0, 0, 0, 0).getTime();
                    const dayEndMs = new Date(ty, tm - 1, td + 1, 0, 0, 0, 0).getTime();
                    const clippedMs =
                      sess.segments.length > 0
                        ? sess.segments
                            .filter((sg) => sg.kind === "study")
                            .reduce(
                              (sum, sg) =>
                                sum + Math.max(0, Math.min(sg.endMs, dayEndMs) - Math.max(sg.startMs, dayStartMs)),
                              0
                            )
                        : sess.totalActiveMs;
                    const displayStart = Math.max(sess.startedAtMs, dayStartMs);
                    const displayEnd = Math.min(sess.endedAtMs, dayEndMs);
                    return (
                      <div
                        key={sess.id}
                        className="group py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: subj?.color ?? "var(--text-tertiary)" }}
                            />
                            <span className="text-[13px] truncate">
                              {subj?.name ?? "Không phân môn"}
                            </span>
                            {sess.endReason !== "user_stop" && (
                              <span
                                className="text-[10.5px] px-1.5 py-0.5 rounded"
                                style={{
                                  background: "var(--bg-hover)",
                                  color: "var(--text-tertiary)",
                                }}
                              >
                                {endReasonLabel(sess.endReason)}
                              </span>
                            )}
                          </div>
                          <div
                            className="text-[11.5px] font-mono-num mt-0.5 pl-4"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {formatTimeHM(displayStart)} – {formatTimeHM(displayEnd)}
                            {sess.startedAtMs < dayStartMs ? " (qua nửa đêm)" : ""}
                            {sess.totalPausedMs >= 60_000 &&
                              ` · nghỉ ${formatDurationCompact(sess.totalPausedMs)}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono-num text-[12.5px] font-medium">
                            {formatDurationCompact(clippedMs)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSession(sess);
                              setSessionModalOpen(true);
                            }}
                            className="w-6 h-6 rounded ax-btn-ghost flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            title="Chỉnh sửa phiên học"
                          >
                            <Pencil size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pinned Countdowns */}
            {dashboard.pinnedCountdowns.length > 0 && (
              <div className="pt-5 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="text-[12.5px] font-semibold flex items-center gap-1.5">
                    <CalendarClock size={13.5} style={{ color: "var(--text-tertiary)" }} />
                    <span>Cột mốc sắp tới</span>
                  </h2>
                </div>
                <div className="flex flex-col gap-2">
                  {dashboard.pinnedCountdowns.map((c) => {
                    const daysLeft = daysUntilISO(c.targetDate, timer.todayDate);
                    return (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 py-1"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-1.5 h-4 rounded-full shrink-0"
                            style={{ background: c.color }}
                          />
                          <span className="text-[13px] truncate">{c.title}</span>
                        </div>
                        <span
                          className="font-mono-num text-[12px] font-medium shrink-0"
                          style={{
                            color: daysLeft <= 7 ? "var(--accent)" : "var(--text-secondary)",
                          }}
                        >
                          {daysLeft === 0 ? "Hôm nay" : `Còn ${daysLeft} ngày`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick keyboard hint whisper */}
            <div
              className="mt-auto pt-4 border-t flex items-center justify-between text-[11px]"
              style={{ borderColor: "var(--border-hairline)", color: "var(--text-tertiary)" }}
            >
              <span className="flex items-center gap-1.5">
                <Clock size={12} /> Chạy nền ổn định kể cả khi đóng cửa sổ
              </span>
              <span className="ax-kbd">Space</span>
            </div>
          </div>
        </section>
      </div>

      <SessionEditModal
        open={sessionModalOpen}
        session={editingSession}
        defaultDate={timer.todayDate}
        onClose={() => setSessionModalOpen(false)}
      />
    </div>
  );
};

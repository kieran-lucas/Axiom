import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Plus,
  Check,
  ChevronDown,
  ArrowUpRight,
  Pencil,
  AlertCircle,
  Coffee,
  Sparkles,
  CalendarClock,
  X,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { useLiveClock } from "@/hooks/useLiveClock";
import { playUiSound } from "@/lib/aaaFx";
import {
  daysUntilISO,
  endReasonLabel,
  formatClockHMS,
  formatDateVietnamese,
  formatDurationCompact,
  formatMinutesCompact,
  formatTimeHM,
  priorityMeta,
  recurrenceLabel,
  todayISO,
} from "@/lib/format";
import { parseSmartTaskInput } from "@/lib/smartParse";
import { ChronoDigits } from "@/components/ChronoDigits";
import { SessionEditModal } from "@/components/SessionEditModal";
import { SessionToastCapsule } from "@/components/SessionToastCapsule";
import { summonAzureDragon } from "@/components/AzureDragonPet";
import type { Countdown, StudySession, Subject, Task } from "@/types/axiom";

// ============================================================================
// ISOLATED LOWER WORKSPACE (Zero 1Hz re-renders while the hero clock ticks!)
// ============================================================================
interface DashboardLowerWorkspaceProps {
  todayDate: string;
  todayTasks: Task[];
  todaySessions: StudySession[];
  pinnedCountdowns: Countdown[];
  activeTaskId: string | null;
  isIdle: boolean;
  selectedSubjectId: string | null;
  subjects: Subject[];
  subjectMap: Map<string, Subject>;
  quickAddFocusTrigger: number;
  onOpenPlanner: () => void;
  onQuickAddTask: (
    title: string,
    subjectId: string | null,
    priority: number,
    scheduledDate: string,
    estimatedMinutes: number | null,
    recurrence: string
  ) => Promise<void>;
  onToggleTask: (taskId: string) => void;
  onStartForTask: (taskId: string, subjId: string | null) => void;
  onOpenSessionModal: (sess: StudySession | null) => void;
}

const DashboardLowerWorkspace: React.FC<DashboardLowerWorkspaceProps> = React.memo(
  ({
    todayDate,
    todayTasks,
    todaySessions,
    pinnedCountdowns,
    activeTaskId,
    isIdle,
    selectedSubjectId,
    subjects,
    subjectMap,
    quickAddFocusTrigger,
    onOpenPlanner,
    onQuickAddTask,
    onToggleTask,
    onStartForTask,
    onOpenSessionModal,
  }) => {
    const [quickTaskTitle, setQuickTaskTitle] = useState("");
    const [quickTaskPriority, setQuickTaskPriority] = useState(2);
    const [quickTaskFocused, setQuickTaskFocused] = useState(false);
    const [justCheckedId, setJustCheckedId] = useState<string | null>(null);
    const quickTaskInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (quickAddFocusTrigger > 0) {
        quickTaskInputRef.current?.focus();
      }
    }, [quickAddFocusTrigger]);

    const parsedQuickTask = useMemo(
      () => parseSmartTaskInput(quickTaskTitle, subjects),
      [quickTaskTitle, subjects]
    );

    const { dayStartMs, dayEndMs } = useMemo(() => {
      const [ty, tm, td] = todayDate.split("-").map(Number);
      return {
        dayStartMs: new Date(ty, tm - 1, td, 0, 0, 0, 0).getTime(),
        dayEndMs: new Date(ty, tm - 1, td + 1, 0, 0, 0, 0).getTime(),
      };
    }, [todayDate]);

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const title = parsedQuickTask.title || quickTaskTitle.trim();
      if (!title) return;
      await onQuickAddTask(
        title,
        parsedQuickTask.subjectId ?? selectedSubjectId,
        parsedQuickTask.priority ?? quickTaskPriority,
        parsedQuickTask.scheduledDate ?? todayISO(),
        parsedQuickTask.estimatedMinutes,
        parsedQuickTask.recurrence ?? "none"
      );
      setQuickTaskTitle("");
      setQuickTaskPriority(2);
    };

    const handleCheck = (taskId: string) => {
      setJustCheckedId(taskId);
      onToggleTask(taskId);
      window.setTimeout(() => setJustCheckedId((id) => (id === taskId ? null : id)), 280);
    };

    return (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 pb-8">
        {/* Left 7 cols: Today's Key Tasks */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-semibold tracking-[0.01em]">Trọng tâm hôm nay</h2>
            <button
              type="button"
              onClick={onOpenPlanner}
              className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer"
            >
              Mở Kế hoạch <ArrowUpRight size={13} />
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mb-3 rounded-xl transition-all duration-150"
            style={{
              background: quickTaskFocused ? "var(--bg-surface)" : "var(--bg-input)",
              border: `1px solid ${
                quickTaskFocused ? "var(--accent-border)" : "var(--border-hairline)"
              }`,
              boxShadow: quickTaskFocused
                ? "0 0 0 3px var(--accent-soft)"
                : "inset 0 1px 2px rgba(0,0,0,0.12)",
            }}
          >
            <div className="flex items-center px-3.5 h-10 gap-2.5">
              <Plus size={14.5} style={{ color: "var(--text-tertiary)" }} />
              <input
                ref={quickTaskInputRef}
                type="text"
                value={quickTaskTitle}
                onFocus={() => setQuickTaskFocused(true)}
                onBlur={() => !quickTaskTitle && setQuickTaskFocused(false)}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="Thêm nhanh… VD: Ôn tích phân #Toán !cao ~90p @mai"
                className="flex-1 bg-transparent border-0 outline-none text-[13.5px]"
                style={{ color: "var(--text-primary)" }}
              />
              {quickTaskTitle.trim() && (
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4].map((p) => {
                    const pm = priorityMeta(p);
                    const effectiveP = parsedQuickTask.priority ?? quickTaskPriority;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setQuickTaskPriority(p)}
                        className="w-5.5 h-5.5 rounded text-[10.5px] font-mono-num flex items-center justify-center cursor-pointer transition-colors"
                        style={{
                          background: effectiveP === p ? `${pm.color}2e` : "transparent",
                          color: effectiveP === p ? pm.color : "var(--text-tertiary)",
                        }}
                        title={`Ưu tiên: ${pm.label}`}
                      >
                        P{p}
                      </button>
                    );
                  })}
                  <button
                    type="submit"
                    className="ax-btn-primary h-7 px-3 rounded-md text-[12px] ml-1 cursor-pointer"
                  >
                    Lưu
                  </button>
                </div>
              )}
            </div>
            {quickTaskTitle.trim() &&
              (parsedQuickTask.subjectName ||
                parsedQuickTask.priority ||
                parsedQuickTask.estimatedMinutes ||
                parsedQuickTask.scheduledDate ||
                parsedQuickTask.recurrence) && (
                <div
                  className="px-3.5 pb-2.5 pt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {parsedQuickTask.subjectName && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                      style={{
                        background: `${parsedQuickTask.subjectColor ?? "#38BDF8"}20`,
                        color: "var(--text-primary)",
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: parsedQuickTask.subjectColor ?? "#38BDF8" }}
                      />
                      {parsedQuickTask.subjectName}
                    </span>
                  )}
                  {parsedQuickTask.priority && (
                    <span
                      className="px-2 py-0.5 rounded-full font-medium"
                      style={{
                        background: `${priorityMeta(parsedQuickTask.priority).color}22`,
                        color: priorityMeta(parsedQuickTask.priority).color,
                      }}
                    >
                      {priorityMeta(parsedQuickTask.priority).label}
                    </span>
                  )}
                  {parsedQuickTask.estimatedMinutes && (
                    <span
                      className="px-2 py-0.5 rounded-full font-mono-num"
                      style={{ background: "var(--bg-hover)" }}
                    >
                      ~{formatMinutesCompact(parsedQuickTask.estimatedMinutes)}
                    </span>
                  )}
                  {parsedQuickTask.scheduledDate && (
                    <span
                      className="px-2 py-0.5 rounded-full font-mono-num"
                      style={{ background: "var(--bg-hover)" }}
                    >
                      {formatDateVietnamese(parsedQuickTask.scheduledDate, "short")}
                    </span>
                  )}
                  {parsedQuickTask.recurrence && (
                    <span
                      className="px-2 py-0.5 rounded-full"
                      style={{ background: "var(--bg-hover)" }}
                    >
                      {recurrenceLabel(parsedQuickTask.recurrence)}
                    </span>
                  )}
                </div>
              )}
          </form>

          <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            {todayTasks.length === 0 ? (
              <div
                className="py-9 text-center text-[13px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                Trống và gọn gàng. Nhấn <span className="ax-kbd mx-1">N</span> để thêm việc cần hoàn thành hôm nay.
              </div>
            ) : (
              todayTasks.slice(0, 8).map((task) => {
                const subj = task.subjectId ? subjectMap.get(task.subjectId) : null;
                const done = task.status === "done";
                const pm = priorityMeta(task.priority);
                const isActiveTask = activeTaskId === task.id && !isIdle;
                return (
                  <div
                    key={task.id}
                    className="group py-2.5 px-2 -mx-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleCheck(task.id)}
                        className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-90 ${
                          justCheckedId === task.id ? "ax-check-pop" : ""
                        }`}
                        style={{
                          borderColor: done ? "var(--success)" : pm.color,
                          background: done ? "var(--success)" : "transparent",
                          color: "#fff",
                        }}
                        aria-label="Đánh dấu hoàn thành"
                      >
                        {done && <Check size={11} strokeWidth={2.8} />}
                      </button>

                      <div className="min-w-0">
                        <div
                          className="text-[13.5px] truncate transition-colors"
                          style={{
                            textDecoration: done ? "line-through" : "none",
                            color: done ? "var(--text-tertiary)" : "var(--text-primary)",
                          }}
                        >
                          {task.title}
                        </div>
                        <div
                          className="flex items-center gap-2 text-[11.5px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {subj && (
                            <span className="inline-flex items-center gap-1.5">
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
                              {task.subtasks.filter((st) => st.completed).length}/
                              {task.subtasks.length} mục con
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!done && (
                      <button
                        type="button"
                        onClick={() => onStartForTask(task.id, task.subjectId)}
                        className={`h-7 px-2.5 rounded-md text-[11.5px] flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                          isActiveTask
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ax-btn-subtle"
                        }`}
                        style={
                          isActiveTask
                            ? {
                                background: "var(--accent-soft)",
                                color: "var(--accent)",
                                border: "1px solid var(--accent-border)",
                              }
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

        {/* Right 5 cols: Today's Recorded Sessions & Pinned Countdowns */}
        <div
          className="lg:col-span-5 lg:pl-8 lg:border-l flex flex-col gap-6"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-semibold tracking-[0.01em] flex items-center gap-2">
                <span>Phiên học hôm nay</span>
                <span
                  className="font-mono-num text-[11.5px] font-normal px-1.5 py-0.5 rounded-md"
                  style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}
                >
                  {todaySessions.length}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenSessionModal(null)}
                className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Bổ sung
              </button>
            </div>

            {todaySessions.length === 0 ? (
              <div className="py-7 text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
                Chưa có phiên học nào kết thúc trong hôm nay.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                {todaySessions.map((sess) => {
                  const subj = sess.subjectId ? subjectMap.get(sess.subjectId) : null;
                  const clippedMs =
                    sess.segments.length > 0
                      ? sess.segments
                          .filter((sg) => sg.kind === "study")
                          .reduce(
                            (sum, sg) =>
                              sum +
                              Math.max(
                                0,
                                Math.min(sg.endMs, dayEndMs) - Math.max(sg.startMs, dayStartMs)
                              ),
                            0
                          )
                      : sess.totalActiveMs;
                  const displayStart = Math.max(sess.startedAtMs, dayStartMs);
                  const displayEnd = Math.min(sess.endedAtMs, dayEndMs);
                  return (
                    <div
                      key={sess.id}
                      onClick={() => onOpenSessionModal(sess)}
                      className="group py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: subj?.color ?? "var(--text-tertiary)" }}
                          />
                          <span className="text-[13px] font-medium truncate">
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
                        <span className="font-mono-num text-[13px] font-medium">
                          {formatDurationCompact(clippedMs)}
                        </span>
                        <Pencil
                          size={12}
                          className="opacity-0 group-hover:opacity-100 transition-opacity"
                          style={{ color: "var(--text-tertiary)" }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {pinnedCountdowns.length > 0 && (
            <div className="pt-5 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              <h2 className="text-[12.5px] font-semibold flex items-center gap-1.5 mb-2.5">
                <CalendarClock size={13.5} style={{ color: "var(--text-tertiary)" }} />
                <span>Cột mốc sắp tới</span>
              </h2>
              <div className="flex flex-col gap-2">
                {pinnedCountdowns.map((c) => {
                  const daysLeft = daysUntilISO(c.targetDate, todayDate);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-2 py-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-1.5 h-4 rounded-full shrink-0"
                          style={{
                            background: c.color,
                            boxShadow: `0 0 8px ${c.color}66`,
                          }}
                        />
                        <span className="text-[13px] truncate">{c.title}</span>
                      </div>
                      <span
                        className="font-mono-num text-[12px] font-semibold shrink-0"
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
        </div>
      </section>
    );
  }
);

// ============================================================================
// MAIN DASHBOARD VIEW
// ============================================================================
export const DashboardView: React.FC = React.memo(() => {
  const { dashboard, setDashboard, subjects, settings, updateSettings, refreshAll } = useAppData();
  const { timer } = useTimer();
  const { focusMode, setFocusMode, notify, setActiveTab, quickAddFocusTrigger } = useUiShell();

  const live = useLiveClock(timer);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [subjectPickerOpen, setSubjectPickerOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [lastSavedSession, setLastSavedSession] = useState<StudySession | null>(null);
  const [liveNote, setLiveNote] = useState("");
  const [hoveredSparkIdx, setHoveredSparkIdx] = useState<number | null>(null);
  const [timerBusy, setTimerBusy] = useState(false);

  const subjectDropdownRef = useRef<HTMLDivElement | null>(null);
  const noteDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (timer?.status !== "idle" && timer?.subjectId !== undefined) {
      setSelectedSubjectId(timer.subjectId);
    } else if (selectedSubjectId === null && settings.defaultSubjectId) {
      setSelectedSubjectId(settings.defaultSubjectId);
    }
  }, [timer?.status, timer?.subjectId, settings.defaultSubjectId, selectedSubjectId]);

  useEffect(() => {
    if (timer?.status === "idle") {
      setLiveNote("");
    } else if (timer?.note !== undefined && document.activeElement?.id !== "axiom-live-note") {
      setLiveNote(timer.note);
    }
  }, [timer?.status, timer?.sessionId, timer?.note]);

  const handleLiveNoteChange = (val: string) => {
    setLiveNote(val);
    if (noteDebounceRef.current) window.clearTimeout(noteDebounceRef.current);
    noteDebounceRef.current = window.setTimeout(() => {
      api.timerUpdateNote(val).catch(() => {});
    }, 350);
  };

  useEffect(() => {
    if (!subjectPickerOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(e.target as Node)) {
        setSubjectPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSubjectPickerOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [subjectPickerOpen]);

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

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

  // Subtle architectural vernier graduations (MUST stay above any early return per Rules of Hooks!)
  const maxMinForVernier = liveEval?.maxMin ?? 480;
  const vernierTicks = useMemo(() => {
    const maxHrs = Math.min(24, Math.max(4, Math.round(maxMinForVernier / 60)));
    const count = maxHrs <= 12 ? maxHrs * 2 : maxHrs;
    return Array.from({ length: count + 1 }, (_, i) => (i / count) * 100);
  }, [maxMinForVernier]);

  const handleOpenPlanner = useCallback(() => setActiveTab("planner"), [setActiveTab]);

  const handleQuickAddTask = useCallback(
    async (
      title: string,
      subjectId: string | null,
      priority: number,
      scheduledDate: string,
      estimatedMinutes: number | null,
      recurrence: string
    ) => {
      try {
        await api.saveTask({
          title,
          subjectId,
          priority,
          scheduledDate,
          estimatedMinutes,
          recurrence,
        });
      } catch (err) {
        notify(String(err), "error");
      }
    },
    [notify]
  );

  const handleToggleTask = useCallback(
    async (taskId: string) => {
      playUiSound("check");
      let completing = false;
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              todayTasks: prev.todayTasks.map((t) => {
                if (t.id !== taskId) return t;
                if (t.status !== "done") completing = true;
                return { ...t, status: t.status === "done" ? "todo" : "done" };
              }),
            }
          : prev
      );
      if (completing) {
        summonAzureDragon({
          skill: Math.random() < 0.5 ? "dimension_slash" : "thunder_judgment",
          energized: true,
          withSound: false,
        });
      }
      try {
        await api.toggleTaskComplete(taskId);
      } catch (err) {
        await refreshAll();
        notify(String(err), "error");
      }
    },
    [setDashboard, refreshAll, notify]
  );

  const isIdle = !timer || timer.status === "idle";

  const handleStartForTask = useCallback(
    async (taskId: string, subjId: string | null) => {
      try {
        if (!isIdle) {
          await api.timerUpdateContext(subjId ?? selectedSubjectId, taskId);
          notify("Đã gắn nhiệm vụ vào phiên đang chạy", "accent");
        } else {
          playUiSound("start");
          await api.timerStart(subjId ?? selectedSubjectId, taskId);
        }
      } catch (err) {
        notify(String(err), "error");
      }
    },
    [isIdle, selectedSubjectId, notify]
  );

  const handleOpenSessionModal = useCallback((sess: StudySession | null) => {
    setEditingSession(sess);
    setSessionModalOpen(true);
  }, []);

  if (!dashboard || !timer || !liveEval) {
    return (
      <div
        className="h-full flex items-center justify-center text-[13px]"
        style={{ color: "var(--text-tertiary)" }}
      >
        Đang khởi tạo không gian tập trung…
      </div>
    );
  }

  const isRunning = timer.status === "running";
  const isPaused = timer.status === "paused";
  const clockMode = settings.heroClockMode;
  const heroMs = clockMode === "session" && !isIdle ? live.sessionStudyMs : live.todayStudyMs;
  const currentSubj = selectedSubjectId ? subjectMap.get(selectedSubjectId) ?? null : null;
  const activeTask = timer.taskId
    ? dashboard.todayTasks.find((t) => t.id === timer.taskId) ?? null
    : null;

  const runTimerAction = async (sound: "start" | "pause" | "stop", fn: () => Promise<void>) => {
    if (timerBusy) return;
    setTimerBusy(true);
    playUiSound(sound);
    try {
      await fn();
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setTimerBusy(false);
    }
  };

  const handleStart = () =>
    runTimerAction("start", async () => {
      await api.timerStart(selectedSubjectId, null);
    });

  const handlePause = () =>
    runTimerAction("pause", async () => {
      await api.timerPause();
    });

  const handleResume = () =>
    runTimerAction("start", async () => {
      await api.timerResume();
    });

  const handleStop = () =>
    runTimerAction("stop", async () => {
      const [saved] = await api.timerStop(null, null);
      if (saved) {
        setLastSavedSession(saved);
        if (saved.totalActiveMs >= 60_000) {
          summonAzureDragon({ skill: "pearl_convergence", energized: true, withSound: false });
        }
      }
    });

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

  // Instant 0ms optimistic focus quality rating
  const handleRateQuality = async (q: number) => {
    playUiSound("tap");
    const clearing = dashboard.dailyRecord.qualityRating === q;
    const nextRating = clearing ? null : q;
    setDashboard((prev) =>
      prev
        ? {
            ...prev,
            dailyRecord: { ...prev.dailyRecord, qualityRating: nextRating },
            todayEval: { ...prev.todayEval, qualityRating: nextRating },
          }
        : prev
    );
    try {
      await api.saveDailyRecord({
        date: timer.todayDate,
        qualityRating: nextRating,
        clearQualityRating: clearing,
      });
    } catch (err) {
      await refreshAll();
      notify(String(err), "error");
    }
  };

  const handleQuickAddRest = async (deltaMin: number) => {
    playUiSound("tap");
    try {
      await api.saveDailyRecord({
        date: timer.todayDate,
        restMinutesManual: (dashboard.dailyRecord.restMinutesManual ?? 0) + deltaMin,
      });
      notify(`+${deltaMin}p nghỉ ngơi`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const toggleHeroClockMode = () => {
    playUiSound("tap");
    updateSettings({
      ...settings,
      heroClockMode: settings.heroClockMode === "today" ? "session" : "today",
    });
  };

  const spark7 = dashboard.recent7Days.map((pt, idx) =>
    idx === dashboard.recent7Days.length - 1
      ? {
          ...pt,
          studyMs: live.todayStudyMs,
          tierColor: liveEval.currentTierColor,
          tierName: liveEval.currentTierName,
        }
      : pt
  );
  const sparkMaxMs = Math.max(
    ...spark7.map((d) => d.studyMs),
    (liveEval.targetMinMinutes ?? 240) * 60_000,
    3_600_000
  );

  return (
    <div
      className="h-full overflow-y-auto"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      <div
        className={`max-w-[1320px] mx-auto px-8 xl:px-10 transition-all duration-300 flex flex-col ${
          focusMode ? "min-h-full justify-center py-10" : "py-6 gap-7"
        }`}
      >
        {/* Quiet Recovery Banner */}
        {timer.lastRecovery && (
          <div
            className="animate-axiom-in px-4 py-2.5 rounded-xl flex items-center justify-between gap-4 text-[12.5px]"
            style={{
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              boxShadow: "var(--bevel-top)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
              <span className="truncate">{timer.lastRecovery.message}</span>
            </div>
            <button
              type="button"
              onClick={() => api.timerDismissRecovery().catch(() => {})}
              className="ax-btn-ghost px-2 py-1 rounded-md text-[12px] shrink-0 cursor-pointer flex items-center gap-1"
            >
              <X size={13} /> Đóng
            </button>
          </div>
        )}

        {/* Quiet Non-Destructive Idle Window Prompt */}
        {timer.pendingIdle && (
          <div className="animate-axiom-in ax-surface px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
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
            HERO CHRONOGRAPH STAGE
            ================================================================ */}
        <section
          className={`relative ${focusMode ? "py-4" : "pt-2 pb-7 border-b"}`}
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {/* Ambient water-light wash ONLY while studying */}
          <div
            className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-[680px] h-[310px] rounded-full blur-3xl transition-opacity duration-700"
            style={{
              background:
                "radial-gradient(ellipse at 50% 45%, var(--accent-glow) 0%, transparent 72%)",
              opacity: isRunning ? 1 : 0,
            }}
          />

          {/* Minimal Top Context Bar */}
          <div className="relative flex items-center justify-between gap-4 mb-6">
            <div
              className="flex items-center gap-2.5 text-[12.5px]"
              style={{ color: "var(--text-secondary)" }}
            >
              <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                {formatDateVietnamese(timer.todayDate, "full")}
              </span>
              <span style={{ color: "var(--text-tertiary)" }}>·</span>
              <button
                type="button"
                onClick={() => setActiveTab("standards")}
                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Đổi bộ tiêu chuẩn giai đoạn"
              >
                <span>{liveEval.standardName}</span>
                <ArrowUpRight size={12.5} style={{ color: "var(--text-tertiary)" }} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative" ref={subjectDropdownRef}>
                <button
                  type="button"
                  aria-expanded={subjectPickerOpen}
                  onClick={() => setSubjectPickerOpen((o) => !o)}
                  className="h-8 px-3 rounded-full ax-btn-subtle flex items-center gap-2 text-[12.5px] cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: currentSubj?.color ?? "var(--text-tertiary)",
                      boxShadow: currentSubj ? `0 0 8px ${currentSubj.color}88` : "none",
                    }}
                  />
                  <span className="max-w-[200px] truncate">
                    {currentSubj ? currentSubj.name : "Chọn môn học"}
                  </span>
                  <ChevronDown size={13} style={{ color: "var(--text-tertiary)" }} />
                </button>

                {subjectPickerOpen && (
                  <div className="ax-popover absolute right-0 mt-2 w-[240px] rounded-xl p-1.5 z-30 animate-axiom-in">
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
                      {selectedSubjectId === null && (
                        <Check size={13} style={{ color: "var(--accent)" }} />
                      )}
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

              <button
                type="button"
                aria-pressed={focusMode}
                onClick={() => setFocusMode((f) => !f)}
                className="h-8 w-8 rounded-full ax-btn-subtle flex items-center justify-center cursor-pointer"
                title={
                  focusMode
                    ? "Thoát chế độ tập trung tối giản (Z / Esc)"
                    : "Chế độ tập trung tối giản (Z)"
                }
              >
                {focusMode ? <Minimize2 size={13.5} /> : <Maximize2 size={13.5} />}
              </button>
            </div>
          </div>

          {/* Centerpiece Rolling Horological Chronograph */}
          <div className="relative flex flex-col items-center text-center my-3">
            <div className="flex items-center gap-2 mb-3 text-[12.5px]">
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
                    title="Nhấp để hoán đổi Tổng hôm nay và Phiên hiện tại"
                  >
                    {clockMode === "today"
                      ? `Phiên này ${formatClockHMS(live.sessionStudyMs).full}`
                      : `Hôm nay ${formatClockHMS(live.todayStudyMs).full}`}
                  </button>
                </>
              )}
            </div>

            <ChronoDigits
              ms={heroMs}
              running={isRunning}
              sweepAnchorMs={live.sweepAnchorMs}
              sweepAnchorPerf={live.sweepAnchorPerf}
              size={focusMode ? "zen" : "hero"}
              onClick={!isIdle ? toggleHeroClockMode : undefined}
              title={!isIdle ? "Nhấp để hoán đổi Tổng hôm nay / Phiên hiện tại" : undefined}
            />

            {activeTask && (
              <div
                className="mt-3 px-3 py-1 rounded-full text-[12px] inline-flex items-center gap-1.5"
                style={{
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
              >
                <Sparkles size={11.5} style={{ color: "var(--accent)" }} />
                <span className="truncate max-w-[380px]">{activeTask.title}</span>
              </div>
            )}

            {!isIdle && (
              <input
                id="axiom-live-note"
                type="text"
                value={liveNote}
                onChange={(e) => handleLiveNoteChange(e.target.value)}
                onBlur={() => api.timerUpdateNote(liveNote).catch(() => {})}
                placeholder="Ghi mục tiêu hoặc ý chính phiên này…"
                className="mt-3 w-full max-w-[380px] text-center bg-transparent border-0 border-b border-transparent focus:border-[var(--accent-border)] outline-none text-[12.5px] py-1 transition-colors"
                style={{
                  color: liveNote ? "var(--text-secondary)" : "var(--text-tertiary)",
                }}
              />
            )}

            {/* Weighted Machined Primary Actuator Bar */}
            <div className="mt-6 flex items-center justify-center gap-3">
              {isIdle && (
                <>
                  <button
                    type="button"
                    disabled={timerBusy}
                    data-sound-custom="true"
                    onClick={handleStart}
                    className="ax-btn-primary h-11 px-7 rounded-full flex items-center gap-2.5 text-[14px] cursor-pointer"
                  >
                    <Play size={14.5} fill="currentColor" />
                    <span>Bắt đầu học</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenSessionModal(null)}
                    className="ax-btn-subtle h-11 px-4 rounded-full flex items-center gap-1.5 text-[13px] cursor-pointer"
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
                    disabled={timerBusy}
                    data-sound-custom="true"
                    onClick={handlePause}
                    className="ax-btn-primary h-11 px-7 rounded-full flex items-center gap-2.5 text-[14px] cursor-pointer"
                  >
                    <Pause size={14.5} fill="currentColor" />
                    <span>Tạm dừng</span>
                  </button>
                  <button
                    type="button"
                    disabled={timerBusy}
                    data-sound-custom="true"
                    onClick={handleStop}
                    className="ax-btn-subtle h-11 px-5 rounded-full flex items-center gap-2 text-[13px] cursor-pointer"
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
                    disabled={timerBusy}
                    data-sound-custom="true"
                    onClick={handleResume}
                    className="ax-btn-primary h-11 px-7 rounded-full flex items-center gap-2.5 text-[14px] cursor-pointer"
                  >
                    <Play size={14.5} fill="currentColor" />
                    <span>Tiếp tục</span>
                  </button>
                  <button
                    type="button"
                    disabled={timerBusy}
                    data-sound-custom="true"
                    onClick={handleStop}
                    className="ax-btn-subtle h-11 px-5 rounded-full flex items-center gap-2 text-[13px] cursor-pointer"
                  >
                    <Square size={12.5} fill="currentColor" />
                    <span>Kết thúc & lưu</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Calibrated Vernier Tier Gauge */}
          <div className="mt-8 max-w-[880px] mx-auto">
            <div className="flex items-baseline justify-between gap-4 mb-3 text-[12.5px]">
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium"
                  style={{
                    background: `${liveEval.currentTierColor}20`,
                    border: `1px solid ${liveEval.currentTierColor}55`,
                    color: "var(--text-primary)",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: liveEval.currentTierColor,
                      boxShadow: `0 0 8px ${liveEval.currentTierColor}`,
                    }}
                  />
                  {liveEval.currentTierName}
                </span>
                {liveEval.qualityConditionBlocked && (
                  <span className="text-[11.5px]" style={{ color: "var(--accent)" }}>
                    Cần chất lượng ≥ {dashboard.activeStandard.minQualityForTopTier}/5
                  </span>
                )}
              </div>
              <div
                className="font-mono-num text-[12px]"
                style={{ color: "var(--text-secondary)" }}
              >
                {liveEval.nextTierName && liveEval.remainingToNextMs !== null ? (
                  <>
                    Còn{" "}
                    <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {formatDurationCompact(liveEval.remainingToNextMs)}
                    </span>{" "}
                    đạt “{liveEval.nextTierName}”
                    {isRunning &&
                      liveEval.remainingToNextMs > 60_000 &&
                      liveEval.remainingToNextMs < 18 * 3_600_000 && (
                        <span style={{ color: "var(--text-tertiary)" }}>
                          {" "}
                          · dự kiến {formatTimeHM(Date.now() + liveEval.remainingToNextMs)}
                        </span>
                      )}
                  </>
                ) : (
                  <span style={{ color: liveEval.currentTierColor, fontWeight: 500 }}>
                    Đã đạt mức cao nhất giai đoạn
                  </span>
                )}
              </div>
            </div>

            <div className="relative pt-1.5 pb-6">
              <div
                className="relative h-[4px] w-full rounded-full overflow-visible"
                style={{
                  background: "var(--bg-hover)",
                  boxShadow: "inset 0 1px 2px rgba(0,0,0,0.28)",
                }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300 relative"
                  style={{
                    width: `${Math.min(100, Math.max(0, liveEval.progressRatio * 100))}%`,
                    background: `linear-gradient(90deg, ${liveEval.currentTierColor}99 0%, ${liveEval.currentTierColor} 100%)`,
                    boxShadow:
                      liveEval.progressRatio > 0
                        ? `0 0 14px ${liveEval.currentTierColor}66`
                        : "none",
                  }}
                >
                  {liveEval.progressRatio > 0.005 && (
                    <span
                      className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full"
                      style={{
                        background: liveEval.currentTierColor,
                        boxShadow: `0 0 0 2px var(--bg-canvas), 0 0 10px ${liveEval.currentTierColor}`,
                      }}
                    />
                  )}
                </div>
              </div>

              {vernierTicks.map((pct, i) => (
                <span
                  key={i}
                  className="pointer-events-none absolute top-[12px] w-[1px] h-[4px]"
                  style={{
                    left: `${pct}%`,
                    background: "var(--border-hairline)",
                  }}
                />
              ))}

              {liveEval.tiers.map((tier) => {
                const pct = Math.min(100, (tier.minMinutes / liveEval.maxMin) * 100);
                const reached = live.todayStudyMs >= tier.minMinutes * 60_000;
                const alignClass =
                  pct <= 2 ? "translate-x-0" : pct >= 96 ? "-translate-x-full" : "-translate-x-1/2";
                return (
                  <div
                    key={tier.id}
                    className={`absolute top-[10px] flex flex-col items-center ${alignClass}`}
                    style={{ left: `${pct}%` }}
                  >
                    <span
                      className="w-[1.5px] h-[8px] rounded-full"
                      style={{
                        background: reached ? tier.color : "var(--border-strong)",
                      }}
                    />
                    <span
                      className="mt-1 text-[10.5px] font-mono-num whitespace-nowrap"
                      style={{
                        color: reached ? "var(--text-primary)" : "var(--text-tertiary)",
                        fontWeight: reached ? 500 : 400,
                      }}
                    >
                      {tier.minMinutes === 0 ? "0g" : formatMinutesCompact(tier.minMinutes)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4-Column Borderless Hairline Metrics Ribbon */}
          {!focusMode && (
            <div
              className="mt-4 pt-5 border-t grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div className="lg:pr-6">
                <div
                  className="text-[11px] uppercase tracking-[0.07em] font-medium"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Hoàn thành mục tiêu
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-[19px] font-semibold font-mono-num">
                    {liveEval.targetMinMinutes
                      ? `${Math.min(
                          999,
                          Math.round(
                            (live.todayStudyMs / (liveEval.targetMinMinutes * 60_000)) * 100
                          )
                        )}%`
                      : "—"}
                  </span>
                  <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {liveEval.targetMinMinutes
                      ? `ngưỡng ${formatMinutesCompact(liveEval.targetMinMinutes)}`
                      : "chưa đặt ngưỡng"}
                  </span>
                </div>
              </div>

              <div className="lg:px-6">
                <div
                  className="text-[11px] uppercase tracking-[0.07em] font-medium"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Chất lượng tập trung
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((q) => {
                    const active = (dashboard.dailyRecord.qualityRating ?? 0) >= q;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={dashboard.dailyRecord.qualityRating === q}
                        onClick={() => handleRateQuality(q)}
                        className="ax-segment-btn w-6.5 h-6.5 rounded-md text-[11.5px] font-mono-num flex items-center justify-center cursor-pointer"
                        style={{
                          background: active ? "var(--accent-soft)" : "var(--bg-hover)",
                          color: active ? "var(--accent)" : "var(--text-tertiary)",
                          border: `1px solid ${active ? "var(--accent-border)" : "transparent"}`,
                          boxShadow: active ? "var(--bevel-top)" : "none",
                        }}
                        title={`Tự đánh giá chất lượng hôm nay: ${q}/5`}
                      >
                        {q}
                      </button>
                    );
                  })}
                  <span
                    className="ml-0.5 text-[11.5px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    /5
                  </span>
                </div>
              </div>

              <div className="lg:px-6">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[11px] uppercase tracking-[0.07em] font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Quỹ nghỉ ngơi
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuickAddRest(15)}
                    className="text-[11px] ax-btn-ghost px-1.5 py-0.5 rounded font-mono-num cursor-pointer"
                    title="Ghi nhanh +15 phút nghỉ ngơi"
                  >
                    +15p
                  </button>
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-[19px] font-semibold font-mono-num">
                    {formatDurationCompact(live.todayRestMs)}
                  </span>
                  {dashboard.activeStandard.dailyRestTargetMinutes ? (
                    <span className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                      / {formatMinutesCompact(dashboard.activeStandard.dailyRestTargetMinutes)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="lg:pl-6 relative">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[11px] uppercase tracking-[0.07em] font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Nhịp 7 ngày
                  </span>
                  {hoveredSparkIdx !== null && spark7[hoveredSparkIdx] && (
                    <span
                      className="text-[11px] font-mono-num"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {formatDateVietnamese(spark7[hoveredSparkIdx].date, "short")} ·{" "}
                      {formatDurationCompact(spark7[hoveredSparkIdx].studyMs)}
                    </span>
                  )}
                </div>
                <div className="mt-2 h-[30px] flex items-end gap-1.5">
                  {spark7.map((d, idx) => {
                    const hPct =
                      d.studyMs > 0 ? Math.max(16, (d.studyMs / sparkMaxMs) * 100) : 10;
                    const isToday = idx === spark7.length - 1;
                    const isHov = hoveredSparkIdx === idx;
                    return (
                      <div
                        key={d.date}
                        className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer"
                        onMouseEnter={() => setHoveredSparkIdx(idx)}
                        onMouseLeave={() => setHoveredSparkIdx(null)}
                        onClick={() => setActiveTab("analytics")}
                      >
                        <div
                          className="w-full rounded-[3px] transition-all duration-150"
                          style={{
                            height: `${hPct}%`,
                            background: d.studyMs > 0 ? d.tierColor : "var(--border-subtle)",
                            opacity:
                              hoveredSparkIdx === null || isHov ? (isToday ? 1 : 0.85) : 0.32,
                            boxShadow:
                              isHov && d.studyMs > 0 ? `0 0 10px ${d.tierColor}66` : "none",
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Isolated lower workspace (immune to 1Hz clock ticks!) */}
        {!focusMode && (
          <DashboardLowerWorkspace
            todayDate={timer.todayDate}
            todayTasks={dashboard.todayTasks}
            todaySessions={dashboard.todaySessions}
            pinnedCountdowns={dashboard.pinnedCountdowns}
            activeTaskId={timer.taskId}
            isIdle={isIdle}
            selectedSubjectId={selectedSubjectId}
            subjects={subjects}
            subjectMap={subjectMap}
            quickAddFocusTrigger={quickAddFocusTrigger}
            onOpenPlanner={handleOpenPlanner}
            onQuickAddTask={handleQuickAddTask}
            onToggleTask={handleToggleTask}
            onStartForTask={handleStartForTask}
            onOpenSessionModal={handleOpenSessionModal}
          />
        )}
      </div>

      <SessionEditModal
        open={sessionModalOpen}
        session={editingSession}
        defaultDate={timer.todayDate}
        onClose={() => setSessionModalOpen(false)}
      />

      <SessionToastCapsule
        session={lastSavedSession}
        onDismiss={() => setLastSavedSession(null)}
      />
    </div>
  );
});

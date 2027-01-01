import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Play,
  Trash2,
  Pencil,
  Repeat,
  Pin,
  X,
  CalendarClock,
  BookOpen,
  ListTodo,
  Clock,
  ArrowRight,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import { parseSmartTaskInput } from "@/lib/smartParse";
import {
  daysUntilISO,
  formatDateVietnamese,
  formatDurationCompact,
  formatMinuteOfDay,
  formatMinutesCompact,
  MINERAL_PALETTE,
  mondayOfWeekISO,
  priorityMeta,
  recurrenceLabel,
  shiftDateISO,
  todayISO,
} from "@/lib/format";
import type {
  AnalyticsReport,
  Countdown,
  DailyRecord,
  StudySession,
  Subject,
  Task,
  TimeBlock,
  WeeklyReview,
} from "@/types/axiom";

type PlannerTab = "schedule" | "countdowns" | "journal";
type TaskFilter = "today" | "upcoming" | "all" | "done";

interface BlockDraft {
  id: string | null;
  date: string;
  title: string;
  subjectId: string;
  taskId: string | null;
  startMinute: number;
  endMinute: number;
  note: string;
}

interface ClippedSpan {
  key: string;
  startMin: number;
  endMin: number;
  durMs: number;
  color: string;
}

const START_HOUR = 5;
const END_HOUR = 24;
const PX_PER_HOUR = 52;

// ============================================================================
// ISOLATED INTERACTIVE DAY TIME-BLOCKING PANEL
// Drag/resize state lives 100% inside this component -> ZERO task-list re-renders!
// ============================================================================
interface DayTimelinePanelProps {
  selectedDate: string;
  blocks: TimeBlock[];
  clippedActualSpans: ClippedSpan[];
  plannedDayMin: number;
  actualDayMs: number;
  subjectFilter: string;
  subjectMap: Map<string, Subject>;
  onOpenBlockModal: (draft: BlockDraft) => void;
  onDeleteBlock: (b: TimeBlock) => void;
  onCommitBlockTime: (b: TimeBlock, startMinute: number, endMinute: number) => Promise<void>;
  onDropTaskAtMinute: (taskId: string, startMin: number) => Promise<void>;
}

const DayTimelinePanel: React.FC<DayTimelinePanelProps> = React.memo(
  ({
    selectedDate,
    blocks,
    clippedActualSpans,
    plannedDayMin,
    actualDayMs,
    subjectFilter,
    subjectMap,
    onOpenBlockModal,
    onDeleteBlock,
    onCommitBlockTime,
    onDropTaskAtMinute,
  }) => {
    const timelineRef = useRef<HTMLDivElement | null>(null);
    const [draggingBlock, setDraggingBlock] = useState<{
      id: string;
      mode: "move" | "resize";
      originY: number;
      origStart: number;
      origEnd: number;
      curStart: number;
      curEnd: number;
    } | null>(null);

    const blocksRef = useRef(blocks);
    blocksRef.current = blocks;

    useEffect(() => {
      if (!draggingBlock) return;
      const onMove = (e: PointerEvent) => {
        const dy = e.clientY - draggingBlock.originY;
        const deltaMin = Math.round(((dy / PX_PER_HOUR) * 60) / 15) * 15;
        if (draggingBlock.mode === "move") {
          const dur = draggingBlock.origEnd - draggingBlock.origStart;
          const nextStart = Math.max(
            START_HOUR * 60,
            Math.min(END_HOUR * 60 - dur, draggingBlock.origStart + deltaMin)
          );
          setDraggingBlock((d) =>
            d && (d.curStart !== nextStart || d.curEnd !== nextStart + dur)
              ? { ...d, curStart: nextStart, curEnd: nextStart + dur }
              : d
          );
        } else {
          const nextEnd = Math.max(
            draggingBlock.origStart + 15,
            Math.min(END_HOUR * 60, draggingBlock.origEnd + deltaMin)
          );
          setDraggingBlock((d) => (d && d.curEnd !== nextEnd ? { ...d, curEnd: nextEnd } : d));
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setDraggingBlock(null);
        }
      };
      const onUp = () => {
        const final = draggingBlock;
        setDraggingBlock(null);
        if (final.curStart !== final.origStart || final.curEnd !== final.origEnd) {
          const target = blocksRef.current.find((b) => b.id === final.id);
          if (target) {
            void onCommitBlockTime(target, final.curStart, final.curEnd);
          }
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("keydown", onKey);
      return () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("keydown", onKey);
      };
    }, [draggingBlock, onCommitBlockTime]);

    const handleDrop = async (e: React.DragEvent) => {
      e.preventDefault();
      const taskId = e.dataTransfer.getData("text/axiom-task-id");
      if (!taskId || !timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const relY = Math.max(0, e.clientY - rect.top);
      const startMin =
        Math.round((START_HOUR * 60 + (relY / PX_PER_HOUR) * 60) / 15) * 15;
      await onDropTaskAtMinute(taskId, startMin);
    };

    const nowDt = new Date();
    const nowMinute = nowDt.getHours() * 60 + nowDt.getMinutes();
    const showNowLine =
      selectedDate === todayISO() && nowMinute >= START_HOUR * 60 && nowMinute <= END_HOUR * 60;

    return (
      <div className="lg:col-span-6 h-full flex flex-col overflow-hidden">
        <div
          className="shrink-0 px-6 py-3 border-b flex items-center justify-between gap-2 text-[12px]"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <span className="font-medium" style={{ color: "var(--text-primary)" }}>
              Time Blocking · {formatDateVietnamese(selectedDate, "full")}
            </span>
            <div
              className="text-[11.5px] font-mono-num mt-0.5"
              style={{ color: "var(--text-tertiary)" }}
            >
              Kế hoạch {formatMinutesCompact(plannedDayMin)} · Thực tế{" "}
              <span style={{ color: "var(--accent)" }}>
                {formatDurationCompact(actualDayMs)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenBlockModal({
                id: null,
                date: selectedDate,
                title: "",
                subjectId: subjectFilter,
                taskId: null,
                startMinute: 9 * 60,
                endMinute: 10 * 60 + 30,
                note: "",
              })
            }
            className="ax-btn-subtle h-7 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12.5} /> Khối giờ
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div
            ref={timelineRef}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="relative select-none"
            style={{ height: (END_HOUR - START_HOUR) * PX_PER_HOUR }}
          >
            {Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i).map(
              (hr) => {
                const top = (hr - START_HOUR) * PX_PER_HOUR;
                return (
                  <div
                    key={hr}
                    className="absolute left-0 right-0 flex items-start"
                    style={{ top }}
                  >
                    <span
                      className="w-11 text-[10.5px] font-mono-num -mt-1.5 shrink-0"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {String(hr).padStart(2, "0")}:00
                    </span>
                    <div
                      onClick={() => {
                        if (hr < END_HOUR) {
                          onOpenBlockModal({
                            id: null,
                            date: selectedDate,
                            title: "",
                            subjectId: subjectFilter,
                            taskId: null,
                            startMinute: hr * 60,
                            endMinute: Math.min(END_HOUR * 60, (hr + 1) * 60),
                            note: "",
                          });
                        }
                      }}
                      className="flex-1 border-t cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                      style={{
                        height: hr < END_HOUR ? PX_PER_HOUR : 0,
                        borderColor: "var(--border-hairline)",
                      }}
                    />
                  </div>
                );
              }
            )}

            {/* Actual recorded study sessions subtle rail on right 22% */}
            {clippedActualSpans.map((sp) => {
              const sMin = Math.max(START_HOUR * 60, sp.startMin);
              const eMin = Math.min(END_HOUR * 60, Math.max(sMin + 10, sp.endMin));
              if (eMin <= START_HOUR * 60 || sMin >= END_HOUR * 60) return null;
              const top = ((sMin - START_HOUR * 60) / 60) * PX_PER_HOUR;
              const height = Math.max(14, ((eMin - sMin) / 60) * PX_PER_HOUR);
              return (
                <div
                  key={sp.key}
                  className="absolute right-1 w-[21%] rounded-md px-1.5 py-0.5 text-[10px] overflow-hidden pointer-events-none"
                  style={{
                    top,
                    height,
                    background: `${sp.color}22`,
                    borderLeft: `2px solid ${sp.color}`,
                    color: "var(--text-secondary)",
                  }}
                >
                  <div className="font-mono-num truncate">
                    Thực: {formatDurationCompact(sp.durMs)}
                  </div>
                </div>
              );
            })}

            {/* Planned Time Blocks */}
            {blocks.map((b) => {
              const activeDrag = draggingBlock?.id === b.id ? draggingBlock : null;
              const sMin = activeDrag ? activeDrag.curStart : b.startMinute;
              const eMin = activeDrag ? activeDrag.curEnd : b.endMinute;
              const top = ((sMin - START_HOUR * 60) / 60) * PX_PER_HOUR;
              const height = Math.max(22, ((eMin - sMin) / 60) * PX_PER_HOUR);
              const subj = b.subjectId ? subjectMap.get(b.subjectId) : null;
              const color = subj?.color ?? "var(--accent)";

              return (
                <div
                  key={b.id}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).dataset.resize === "true") return;
                    if ((e.target as HTMLElement).closest("button")) return;
                    e.stopPropagation();
                    setDraggingBlock({
                      id: b.id,
                      mode: "move",
                      originY: e.clientY,
                      origStart: b.startMinute,
                      origEnd: b.endMinute,
                      curStart: b.startMinute,
                      curEnd: b.endMinute,
                    });
                  }}
                  className="group absolute left-12 right-[24%] rounded-xl px-3 py-1.5 overflow-hidden cursor-grab active:cursor-grabbing transition-shadow"
                  style={{
                    top,
                    height,
                    backgroundColor: "var(--bg-elevated)",
                    backgroundImage: "var(--surface-sheen)",
                    border: `1px solid ${activeDrag ? color : "var(--border-subtle)"}`,
                    borderLeft: `3.5px solid ${color}`,
                    boxShadow: activeDrag
                      ? "var(--shadow-elevated)"
                      : "var(--bevel-top), 0 2px 6px rgba(0,0,0,0.16)",
                    zIndex: activeDrag ? 20 : 10,
                    transform: activeDrag ? "scale(1.01)" : "none",
                  }}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium truncate leading-tight">
                        {b.title}
                      </div>
                      <div
                        className="text-[10.5px] font-mono-num"
                        style={{ color: activeDrag ? "var(--accent)" : "var(--text-tertiary)" }}
                      >
                        {formatMinuteOfDay(sMin)}–{formatMinuteOfDay(eMin)}
                        {subj ? ` · ${subj.name}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenBlockModal({
                            id: b.id,
                            date: b.date,
                            title: b.title,
                            subjectId: b.subjectId ?? "",
                            taskId: b.taskId,
                            startMinute: b.startMinute,
                            endMinute: b.endMinute,
                            note: b.note,
                          })
                        }
                        className="w-5 h-5 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                        aria-label="Chỉnh sửa khối giờ"
                      >
                        <Pencil size={10.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBlock(b)}
                        className="w-5 h-5 rounded ax-btn-ghost flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                        aria-label="Xóa khối giờ"
                      >
                        <Trash2 size={10.5} />
                      </button>
                    </div>
                  </div>
                  <div
                    data-resize="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDraggingBlock({
                        id: b.id,
                        mode: "resize",
                        originY: e.clientY,
                        origStart: b.startMinute,
                        origEnd: b.endMinute,
                        curStart: b.startMinute,
                        curEnd: b.endMinute,
                      });
                    }}
                    className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize"
                  />
                </div>
              );
            })}

            {showNowLine && (
              <div
                className="absolute left-11 right-0 flex items-center pointer-events-none z-30"
                style={{ top: ((nowMinute - START_HOUR * 60) / 60) * PX_PER_HOUR }}
              >
                <span
                  className="w-2 h-2 rounded-full -ml-1"
                  style={{ background: "var(--accent)" }}
                />
                <div className="flex-1 h-[1.5px]" style={{ background: "var(--accent)" }} />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);

// ============================================================================
// MAIN PLANNER VIEW
// ============================================================================
export const PlannerView: React.FC<{ isActive?: boolean }> = React.memo(({ isActive = true }) => {
  const { subjects, dataVersion } = useAppData();
  const { timer } = useTimer();
  const { notify, quickAddFocusTrigger } = useUiShell();

  const [subTab, setSubTab] = useState<PlannerTab>("schedule");
  const [scheduleLayout, setScheduleLayout] = useState<"day" | "week">("day");
  const [selectedDate, setSelectedDate] = useState(todayISO);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("today");
  const [subjectFilter, setSubjectFilter] = useState<string>("");
  const [quickTitle, setQuickTitle] = useState("");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const [blocks, setBlocks] = useState<TimeBlock[]>([]);
  const [weekBlocks, setWeekBlocks] = useState<TimeBlock[]>([]);
  const [daySessions, setDaySessions] = useState<StudySession[]>([]);
  const [blockModal, setBlockModal] = useState<BlockDraft | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  const [countdowns, setCountdowns] = useState<Countdown[]>([]);
  const [cdTitle, setCdTitle] = useState("");
  const [cdDate, setCdDate] = useState(() => shiftDateISO(todayISO(), 14));
  const [cdSubjectId, setCdSubjectId] = useState("");
  const [cdColor, setCdColor] = useState(MINERAL_PALETTE[0]);

  const [journalMode, setJournalMode] = useState<"daily" | "weekly">("daily");
  const [dailyRec, setDailyRec] = useState<DailyRecord | null>(null);
  const [weekStart, setWeekStart] = useState(() => mondayOfWeekISO(todayISO()));
  const [weeklyRev, setWeeklyRev] = useState<WeeklyReview | null>(null);
  const [weeklyReport, setWeeklyReport] = useState<AnalyticsReport | null>(null);
  const [savingJournal, setSavingJournal] = useState(false);

  const lastLoadedVersionRef = useRef(-1);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const parsedQuick = useMemo(
    () => parseSmartTaskInput(quickTitle, subjects),
    [quickTitle, subjects]
  );
  const activeWeekMonday = useMemo(() => mondayOfWeekISO(selectedDate), [selectedDate]);
  const activeWeekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => shiftDateISO(activeWeekMonday, i)),
    [activeWeekMonday]
  );

  useEffect(() => {
    if (isActive && quickAddFocusTrigger > 0) {
      setSubTab("schedule");
      quickInputRef.current?.focus();
    }
  }, [isActive, quickAddFocusTrigger]);

  const loadPlannerData = useCallback(async () => {
    try {
      const wStart = mondayOfWeekISO(selectedDate);
      const wEnd = shiftDateISO(wStart, 6);
      const [allTasks, dayBlocks, wkBlocks, sess, cds, rec] = await Promise.all([
        api.listTasks(),
        api.listTimeBlocks(selectedDate, selectedDate),
        api.listTimeBlocks(wStart, wEnd),
        api.listSessions(selectedDate, selectedDate, null),
        api.listCountdowns(),
        api.getDailyRecord(selectedDate),
      ]);
      setTasks(allTasks);
      setBlocks(dayBlocks);
      setWeekBlocks(wkBlocks);
      setDaySessions(sess);
      setCountdowns(cds);
      setDailyRec(rec);
    } catch (err) {
      notify(String(err), "error");
    }
  }, [selectedDate, notify]);

  const loadWeeklyData = useCallback(async () => {
    try {
      const weekEnd = shiftDateISO(weekStart, 6);
      const [rev, rep] = await Promise.all([
        api.getWeeklyReview(weekStart),
        api.getAnalyticsReport(weekStart, weekEnd, null),
      ]);
      setWeeklyRev(rev);
      setWeeklyReport(rep);
    } catch (err) {
      notify(String(err), "error");
    }
  }, [weekStart, notify]);

  useEffect(() => {
    if (isActive) {
      lastLoadedVersionRef.current = dataVersion;
      loadPlannerData();
    }
  }, [loadPlannerData, isActive]);

  useEffect(() => {
    if (isActive && dataVersion !== lastLoadedVersionRef.current) {
      lastLoadedVersionRef.current = dataVersion;
      loadPlannerData();
    }
  }, [dataVersion, isActive, loadPlannerData]);

  useEffect(() => {
    if (isActive && subTab === "journal" && journalMode === "weekly") {
      loadWeeklyData();
    }
  }, [isActive, subTab, journalMode, loadWeeklyData, dataVersion]);

  // Escape key closes open Planner modals cleanly
  useEffect(() => {
    if (!blockModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setBlockModal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blockModal]);

  // Keyboard date navigation ONLY when Planner is the active visible tab
  useEffect(() => {
    if (!isActive || blockModal || taskModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const step = subTab === "schedule" && scheduleLayout === "week" ? 7 : 1;
      if (e.key === "[") {
        e.preventDefault();
        playUiSound("tap");
        setSelectedDate((d) => shiftDateISO(d, -step));
      } else if (e.key === "]") {
        e.preventDefault();
        playUiSound("tap");
        setSelectedDate((d) => shiftDateISO(d, step));
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        playUiSound("tap");
        setSelectedDate(todayISO());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, blockModal, taskModalOpen, subTab, scheduleLayout]);

  const filteredTasks = useMemo(() => {
    const today = todayISO();
    return tasks.filter((t) => {
      if (subjectFilter && t.subjectId !== subjectFilter) return false;
      if (taskFilter === "done") return t.status === "done";
      if (t.status === "done") return false;
      if (taskFilter === "today") {
        const hitSched = t.scheduledDate ? t.scheduledDate <= selectedDate : false;
        const hitDue = t.dueDate ? t.dueDate <= selectedDate : false;
        return hitSched || hitDue || (!t.scheduledDate && !t.dueDate);
      }
      if (taskFilter === "upcoming") {
        return (t.scheduledDate && t.scheduledDate > today) || (t.dueDate && t.dueDate > today);
      }
      return true;
    });
  }, [tasks, taskFilter, subjectFilter, selectedDate]);

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseSmartTaskInput(quickTitle, subjects);
    const title = parsed.title || quickTitle.trim();
    if (!title) return;
    try {
      await api.saveTask({
        title,
        subjectId: parsed.subjectId ?? (subjectFilter || null),
        priority: parsed.priority ?? 2,
        scheduledDate: parsed.scheduledDate ?? selectedDate,
        estimatedMinutes: parsed.estimatedMinutes,
        recurrence: parsed.recurrence ?? "none",
      });
      setQuickTitle("");
      await loadPlannerData();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleDeferTomorrow = async (t: Task) => {
    const nextDate = shiftDateISO(t.scheduledDate ?? selectedDate, 1);
    try {
      await api.saveTask({
        id: t.id,
        title: t.title,
        description: t.description,
        subjectId: t.subjectId,
        priority: t.priority,
        status: t.status,
        scheduledDate: nextDate,
        dueDate: t.dueDate,
        estimatedMinutes: t.estimatedMinutes,
        recurrence: t.recurrence,
      });
      await loadPlannerData();
      notify(`Đã dời "${t.title}" sang ${formatDateVietnamese(nextDate, "short")}`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleDeleteTaskWithUndo = async (t: Task) => {
    try {
      await api.deleteTask(t.id);
      await loadPlannerData();
      notify(`Đã xóa "${t.title}"`, "neutral", {
        label: "Hoàn tác",
        onClick: async () => {
          const recreated = await api.saveTask({
            title: t.title,
            description: t.description,
            subjectId: t.subjectId,
            priority: t.priority,
            status: t.status,
            scheduledDate: t.scheduledDate,
            dueDate: t.dueDate,
            estimatedMinutes: t.estimatedMinutes,
            recurrence: t.recurrence,
          });
          for (const st of t.subtasks) {
            const added = await api.addSubtask(recreated.id, st.title);
            if (st.completed) await api.toggleSubtask(added.id);
          }
          await loadPlannerData();
        },
      });
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleDeleteBlockWithUndo = useCallback(
    async (b: TimeBlock) => {
      try {
        await api.deleteTimeBlock(b.id);
        await loadPlannerData();
        notify(`Đã xóa khối "${b.title}"`, "neutral", {
          label: "Hoàn tác",
          onClick: async () => {
            await api.saveTimeBlock({
              date: b.date,
              title: b.title,
              subjectId: b.subjectId,
              taskId: b.taskId,
              startMinute: b.startMinute,
              endMinute: b.endMinute,
              note: b.note,
            });
            await loadPlannerData();
          },
        });
      } catch (err) {
        notify(String(err), "error");
      }
    },
    [loadPlannerData, notify]
  );

  const handleCommitBlockTime = useCallback(
    async (target: TimeBlock, startMinute: number, endMinute: number) => {
      // Optimistic local snap so zero flicker occurs on pointerup
      setBlocks((prev) =>
        prev.map((b) => (b.id === target.id ? { ...b, startMinute, endMinute } : b))
      );
      try {
        await api.saveTimeBlock({
          id: target.id,
          date: target.date,
          title: target.title,
          subjectId: target.subjectId,
          taskId: target.taskId,
          startMinute,
          endMinute,
          note: target.note,
        });
        await loadPlannerData();
      } catch (err) {
        await loadPlannerData();
        notify(String(err), "error");
      }
    },
    [loadPlannerData, notify]
  );

  const handleDropTaskAtMinute = useCallback(
    async (taskId: string, startMin: number) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;
      const dur = Math.max(30, Math.min(240, task.estimatedMinutes ?? 60));
      try {
        await api.saveTimeBlock({
          date: selectedDate,
          title: task.title,
          subjectId: task.subjectId,
          taskId: task.id,
          startMinute: Math.min(END_HOUR * 60 - 30, startMin),
          endMinute: Math.min(END_HOUR * 60, startMin + dur),
        });
        await loadPlannerData();
        notify(`Đã xếp lịch "${task.title}" lúc ${formatMinuteOfDay(startMin)}`, "accent");
      } catch (err) {
        notify(String(err), "error");
      }
    },
    [tasks, selectedDate, loadPlannerData, notify]
  );

  const handleDeleteCountdownWithUndo = async (c: Countdown) => {
    try {
      await api.deleteCountdown(c.id);
      await loadPlannerData();
      notify(`Đã xóa cột mốc "${c.title}"`, "neutral", {
        label: "Hoàn tác",
        onClick: async () => {
          await api.saveCountdown({
            title: c.title,
            targetDate: c.targetDate,
            subjectId: c.subjectId,
            color: c.color,
            pinned: c.pinned,
            note: c.note,
          });
          await loadPlannerData();
        },
      });
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleAddSubtask = async (taskId: string) => {
    if (!newSubtaskTitle.trim()) return;
    try {
      await api.addSubtask(taskId, newSubtaskTitle.trim());
      setNewSubtaskTitle("");
      await loadPlannerData();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSaveBlockModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockModal || !blockModal.title.trim()) return;
    try {
      await api.saveTimeBlock({
        id: blockModal.id,
        date: blockModal.date,
        title: blockModal.title.trim(),
        subjectId: blockModal.subjectId || null,
        taskId: blockModal.taskId,
        startMinute: blockModal.startMinute,
        endMinute: Math.max(blockModal.startMinute + 15, blockModal.endMinute),
        note: blockModal.note,
      });
      setBlockModal(null);
      await loadPlannerData();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleCreateCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cdTitle.trim() || !cdDate) return;
    try {
      await api.saveCountdown({
        title: cdTitle.trim(),
        targetDate: cdDate,
        subjectId: cdSubjectId || null,
        color: cdColor,
        pinned: true,
      });
      setCdTitle("");
      await loadPlannerData();
      notify("Đã thêm cột mốc đếm ngược", "accent");
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSaveDaily = async () => {
    if (!dailyRec) return;
    setSavingJournal(true);
    try {
      await api.saveDailyRecord({
        date: selectedDate,
        qualityRating: dailyRec.qualityRating,
        clearQualityRating: dailyRec.qualityRating === null,
        energyLevel: dailyRec.energyLevel,
        clearEnergyLevel: dailyRec.energyLevel === null,
        restMinutesManual: dailyRec.restMinutesManual,
        dailyNote: dailyRec.dailyNote,
        wins: dailyRec.wins,
        improvements: dailyRec.improvements,
      });
      notify("Đã lưu ghi chú & tổng kết ngày", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setSavingJournal(false);
    }
  };

  const handleSaveWeekly = async () => {
    if (!weeklyRev) return;
    setSavingJournal(true);
    try {
      await api.saveWeeklyReview({
        weekStart,
        summaryNote: weeklyRev.summaryNote,
        highlights: weeklyRev.highlights,
        adjustments: weeklyRev.adjustments,
        satisfactionRating: weeklyRev.satisfactionRating,
      });
      notify("Đã lưu tổng kết tuần", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setSavingJournal(false);
    }
  };

  const { dayStartMs, dayEndMs } = useMemo(() => {
    const [sy, sm, sd] = selectedDate.split("-").map(Number);
    return {
      dayStartMs: new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime(),
      dayEndMs: new Date(sy, sm - 1, sd + 1, 0, 0, 0, 0).getTime(),
    };
  }, [selectedDate]);

  const clippedActualSpans = useMemo<ClippedSpan[]>(() => {
    const spans: ClippedSpan[] = [];
    for (const sess of daySessions) {
      const subj = sess.subjectId ? subjectMap.get(sess.subjectId) : null;
      const color = subj?.color ?? "#38BDF8";
      const segs =
        sess.segments.length > 0
          ? sess.segments.filter((sg) => sg.kind === "study")
          : [{ id: sess.id, startMs: sess.startedAtMs, endMs: sess.endedAtMs }];
      for (const sg of segs) {
        const cs = Math.max(sg.startMs, dayStartMs);
        const ce = Math.min(sg.endMs, dayEndMs);
        if (ce <= cs) continue;
        spans.push({
          key: `${sess.id}-${sg.id}`,
          startMin: (cs - dayStartMs) / 60_000,
          endMin: (ce - dayStartMs) / 60_000,
          durMs: ce - cs,
          color,
        });
      }
    }
    return spans;
  }, [daySessions, dayStartMs, dayEndMs, subjectMap]);

  const plannedDayMin = useMemo(
    () => blocks.reduce((acc, b) => acc + Math.max(0, b.endMinute - b.startMinute), 0),
    [blocks]
  );
  const actualDayMs = useMemo(
    () => clippedActualSpans.reduce((acc, s) => acc + s.durMs, 0),
    [clippedActualSpans]
  );

  return (
    <div
      className="h-full flex flex-col overflow-hidden"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      {/* Sub-navigation bar */}
      <div
        className="shrink-0 px-8 py-3.5 border-b flex flex-wrap items-center justify-between gap-4"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex items-center gap-1">
          {(
            [
              ["schedule", "Lịch trình & Nhiệm vụ", ListTodo],
              ["countdowns", "Đếm ngược & Cột mốc", CalendarClock],
              ["journal", "Ghi chú & Tổng kết", BookOpen],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className="ax-segment-btn h-8 px-3 rounded-lg text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  fontWeight: active ? 500 : 400,
                }}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {subTab !== "countdowns" && (
          <div className="flex items-center gap-2.5">
            {subTab === "schedule" && (
              <div
                className="p-0.5 rounded-lg flex items-center gap-0.5"
                style={{ background: "var(--bg-surface)", border: "1px solid var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setScheduleLayout("day")}
                  className="ax-segment-btn h-6.5 px-2.5 rounded-md text-[11.5px] cursor-pointer"
                  style={{
                    background: scheduleLayout === "day" ? "var(--bg-active)" : "transparent",
                    color: scheduleLayout === "day" ? "var(--text-primary)" : "var(--text-secondary)",
                    fontWeight: scheduleLayout === "day" ? 500 : 400,
                  }}
                >
                  Ngày
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleLayout("week")}
                  className="ax-segment-btn h-6.5 px-2.5 rounded-md text-[11.5px] cursor-pointer"
                  style={{
                    background: scheduleLayout === "week" ? "var(--bg-active)" : "transparent",
                    color: scheduleLayout === "week" ? "var(--text-primary)" : "var(--text-secondary)",
                    fontWeight: scheduleLayout === "week" ? 500 : 400,
                  }}
                >
                  Lịch tuần
                </button>
              </div>
            )}

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) =>
                    shiftDateISO(d, subTab === "schedule" && scheduleLayout === "week" ? -7 : -1)
                  )
                }
                className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
                title="Lùi ([)"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayISO())}
                className="h-7 px-2.5 rounded-md ax-btn-subtle text-[12px] cursor-pointer"
                title="Về hôm nay (T)"
              >
                {subTab === "schedule" && scheduleLayout === "week"
                  ? `${formatDateVietnamese(activeWeekDates[0], "short")} – ${formatDateVietnamese(activeWeekDates[6], "short")}`
                  : selectedDate === todayISO()
                    ? "Hôm nay"
                    : formatDateVietnamese(selectedDate, "short")}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) =>
                    shiftDateISO(d, subTab === "schedule" && scheduleLayout === "week" ? 7 : 1)
                  )
                }
                className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
                title="Tiến (])"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================
          SUBTAB 1A: CRON-STYLE 7-DAY WEEK TIME-BLOCKING GRID
          ================================================================ */}
      {subTab === "schedule" && scheduleLayout === "week" && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div
            className="shrink-0 grid grid-cols-[52px_repeat(7,1fr)] border-b px-4"
            style={{ borderColor: "var(--border-hairline)", background: "var(--bg-sidebar)" }}
          >
            <div />
            {activeWeekDates.map((d) => {
              const isToday = d === todayISO();
              const dayBlockMins = weekBlocks
                .filter((b) => b.date === d)
                .reduce((s, b) => s + Math.max(0, b.endMinute - b.startMinute), 0);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    setScheduleLayout("day");
                  }}
                  className="py-2.5 px-2 text-left border-l hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{ borderColor: "var(--border-hairline)" }}
                  title="Nhấp để mở chi tiết ngày này"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="text-[11px] font-medium uppercase"
                      style={{ color: isToday ? "var(--accent)" : "var(--text-tertiary)" }}
                    >
                      {formatDateVietnamese(d, "weekday")}
                    </span>
                    <span
                      className="font-mono-num text-[12px] px-1.5 py-0.5 rounded-md"
                      style={{
                        background: isToday ? "var(--accent)" : "transparent",
                        color: isToday ? "var(--accent-ink)" : "var(--text-primary)",
                        fontWeight: isToday ? 600 : 500,
                      }}
                    >
                      {d.slice(8)}
                    </span>
                  </div>
                  <div
                    className="text-[10.5px] font-mono-num mt-0.5"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {dayBlockMins > 0 ? formatMinutesCompact(dayBlockMins) : "—"}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3">
            <div
              className="grid grid-cols-[52px_repeat(7,1fr)] relative"
              style={{ height: (END_HOUR - START_HOUR) * 44 }}
            >
              <div className="relative">
                {Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i).map(
                  (hr) => (
                    <span
                      key={hr}
                      className="absolute left-0 text-[10.5px] font-mono-num -mt-1.5"
                      style={{
                        top: (hr - START_HOUR) * 44,
                        color: "var(--text-tertiary)",
                      }}
                    >
                      {String(hr).padStart(2, "0")}:00
                    </span>
                  )
                )}
              </div>

              {activeWeekDates.map((d) => {
                const colBlocks = weekBlocks.filter((b) => b.date === d);
                const isTodayCol = d === todayISO();
                return (
                  <div
                    key={d}
                    className="relative border-l"
                    style={{
                      borderColor: "var(--border-hairline)",
                      background: isTodayCol ? "var(--accent-glow)" : "transparent",
                    }}
                  >
                    {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i).map(
                      (hr) => (
                        <div
                          key={hr}
                          onClick={() =>
                            setBlockModal({
                              id: null,
                              date: d,
                              title: "",
                              subjectId: subjectFilter,
                              taskId: null,
                              startMinute: hr * 60,
                              endMinute: Math.min(END_HOUR * 60, (hr + 1) * 60),
                              note: "",
                            })
                          }
                          className="border-t hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                          style={{ height: 44, borderColor: "var(--border-hairline)" }}
                        />
                      )
                    )}

                    {colBlocks.map((b) => {
                      const top = ((b.startMinute - START_HOUR * 60) / 60) * 44;
                      const height = Math.max(20, ((b.endMinute - b.startMinute) / 60) * 44);
                      const subj = b.subjectId ? subjectMap.get(b.subjectId) : null;
                      const color = subj?.color ?? "var(--accent)";
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBlockModal({
                              id: b.id,
                              date: b.date,
                              title: b.title,
                              subjectId: b.subjectId ?? "",
                              taskId: b.taskId,
                              startMinute: b.startMinute,
                              endMinute: b.endMinute,
                              note: b.note,
                            });
                          }}
                          className="absolute left-1 right-1 rounded-lg px-2 py-1 text-left overflow-hidden cursor-pointer transition-transform hover:scale-[1.01] active:scale-[0.985]"
                          style={{
                            top,
                            height,
                            backgroundColor: "var(--bg-elevated)",
                            backgroundImage: "var(--surface-sheen)",
                            border: "1px solid var(--border-subtle)",
                            borderLeft: `3px solid ${color}`,
                            boxShadow: "var(--bevel-top), 0 2px 6px rgba(0,0,0,0.16)",
                          }}
                        >
                          <div className="text-[11.5px] font-medium truncate leading-tight">
                            {b.title}
                          </div>
                          {height >= 32 && (
                            <div
                              className="text-[10px] font-mono-num truncate"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {formatMinuteOfDay(b.startMinute)}–{formatMinuteOfDay(b.endMinute)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SUBTAB 1B: DAY TASKS + ISOLATED INTERACTIVE TIME-BLOCKING TIMELINE
          ================================================================ */}
      {subTab === "schedule" && scheduleLayout === "day" && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <div
            className="lg:col-span-6 h-full overflow-y-auto px-7 py-5 border-r flex flex-col gap-4"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    ["today", "Ngày chọn"],
                    ["upcoming", "Sắp tới"],
                    ["all", "Tất cả"],
                    ["done", "Đã xong"],
                  ] as Array<[TaskFilter, string]>
                ).map(([f, lbl]) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTaskFilter(f)}
                    className="ax-segment-btn h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
                    style={{
                      background: taskFilter === f ? "var(--bg-active)" : "transparent",
                      color: taskFilter === f ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="ax-input h-7 px-2 text-[12px]"
              >
                <option value="">Tất cả môn</option>
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <form onSubmit={handleQuickAddTask} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <input
                  ref={quickInputRef}
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="Thêm nhanh… VD: Giải đề #Toán !cao ~90p @mai (kéo sang lịch để chặn giờ)"
                  className="ax-input flex-1 h-9 px-3 text-[13px]"
                />
                <button
                  type="submit"
                  className="ax-btn-primary h-9 px-3.5 rounded-lg text-[12.5px] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={14} /> Thêm
                </button>
              </div>
              {quickTitle.trim() &&
                (parsedQuick.subjectName ||
                  parsedQuick.priority ||
                  parsedQuick.estimatedMinutes ||
                  parsedQuick.scheduledDate ||
                  parsedQuick.recurrence) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] px-1">
                    {parsedQuick.subjectName && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                        style={{ background: `${parsedQuick.subjectColor ?? "#38BDF8"}22` }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ background: parsedQuick.subjectColor ?? "#38BDF8" }}
                        />
                        {parsedQuick.subjectName}
                      </span>
                    )}
                    {parsedQuick.priority && (
                      <span
                        className="px-2 py-0.5 rounded-full font-medium"
                        style={{
                          background: `${priorityMeta(parsedQuick.priority).color}22`,
                          color: priorityMeta(parsedQuick.priority).color,
                        }}
                      >
                        {priorityMeta(parsedQuick.priority).label}
                      </span>
                    )}
                    {parsedQuick.estimatedMinutes && (
                      <span
                        className="px-2 py-0.5 rounded-full font-mono-num"
                        style={{ background: "var(--bg-hover)" }}
                      >
                        ~{formatMinutesCompact(parsedQuick.estimatedMinutes)}
                      </span>
                    )}
                    {parsedQuick.scheduledDate && (
                      <span
                        className="px-2 py-0.5 rounded-full font-mono-num"
                        style={{ background: "var(--bg-hover)" }}
                      >
                        {formatDateVietnamese(parsedQuick.scheduledDate, "short")}
                      </span>
                    )}
                    {parsedQuick.recurrence && (
                      <span
                        className="px-2 py-0.5 rounded-full"
                        style={{ background: "var(--bg-hover)" }}
                      >
                        {recurrenceLabel(parsedQuick.recurrence)}
                      </span>
                    )}
                  </div>
                )}
            </form>

            <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              {filteredTasks.length === 0 ? (
                <div
                  className="py-10 text-center text-[12.5px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Không có nhiệm vụ nào trong mục này.
                </div>
              ) : (
                filteredTasks.map((t) => {
                  const done = t.status === "done";
                  const pm = priorityMeta(t.priority);
                  const subj = t.subjectId ? subjectMap.get(t.subjectId) : null;
                  const expanded = expandedTaskId === t.id;
                  return (
                    <div
                      key={t.id}
                      draggable={!done}
                      onDragStart={(e) => e.dataTransfer.setData("text/axiom-task-id", t.id)}
                      className="py-2.5 px-1.5 group hover:bg-[var(--bg-hover)] rounded-md transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              playUiSound("check");
                              api.toggleTaskComplete(t.id).catch(() => {});
                            }}
                            className="mt-0.5 w-[17px] h-[17px] rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
                            style={{
                              borderColor: done ? "var(--success)" : pm.color,
                              background: done ? "var(--success)" : "transparent",
                              color: "#fff",
                            }}
                            aria-label="Đánh dấu hoàn thành"
                          >
                            {done && <Check size={11} strokeWidth={2.6} />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-[13px] leading-snug"
                              style={{
                                textDecoration: done ? "line-through" : "none",
                                color: done ? "var(--text-tertiary)" : "var(--text-primary)",
                              }}
                            >
                              {t.title}
                            </div>
                            <div
                              className="mt-1 flex flex-wrap items-center gap-2 text-[11px]"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {subj && (
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ background: subj.color }}
                                  />
                                  {subj.name}
                                </span>
                              )}
                              {t.dueDate && (
                                <span
                                  className="font-mono-num"
                                  style={{
                                    color:
                                      !done && t.dueDate < todayISO()
                                        ? "var(--danger)"
                                        : "var(--text-tertiary)",
                                  }}
                                >
                                  Hạn {formatDateVietnamese(t.dueDate, "short")}
                                </span>
                              )}
                              {t.recurrence !== "none" && (
                                <span className="inline-flex items-center gap-0.5">
                                  <Repeat size={10.5} /> {recurrenceLabel(t.recurrence)}
                                </span>
                              )}
                              {t.estimatedMinutes && (
                                <span className="font-mono-num">
                                  {t.actualMinutes > 0
                                    ? `${formatMinutesCompact(t.actualMinutes)} / ${formatMinutesCompact(t.estimatedMinutes)}`
                                    : `~${formatMinutesCompact(t.estimatedMinutes)}`}
                                </span>
                              )}
                              {t.subtasks.length > 0 && (
                                <span className="font-mono-num">
                                  {t.subtasks.filter((s) => s.completed).length}/{t.subtasks.length}{" "}
                                  con
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          {!done && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (timer?.status === "idle") playUiSound("start");
                                  (timer?.status === "idle"
                                    ? api.timerStart(t.subjectId, t.id)
                                    : api.timerUpdateContext(t.subjectId, t.id)
                                  )
                                    .then(() => notify(`Đang học cho "${t.title}"`, "accent"))
                                    .catch(() => {});
                                }}
                                className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                                title="Bắt đầu học cho nhiệm vụ này"
                              >
                                <Play size={12} fill="currentColor" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeferTomorrow(t)}
                                className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                                title="Dời sang ngày tiếp theo"
                              >
                                <ArrowRight size={12.5} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedTaskId(expanded ? null : t.id)}
                            className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                            title="Nhiệm vụ con"
                          >
                            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTask(t);
                              setTaskModalOpen(true);
                            }}
                            className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                            title="Chỉnh sửa chi tiết"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTaskWithUndo(t)}
                            className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                            title="Xóa nhiệm vụ"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div
                          className="mt-2.5 ml-6 pl-3 border-l flex flex-col gap-1.5"
                          style={{ borderColor: "var(--border-hairline)" }}
                        >
                          {t.subtasks.map((st) => (
                            <div
                              key={st.id}
                              className="flex items-center justify-between gap-2 text-[12px]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  playUiSound("check");
                                  api.toggleSubtask(st.id).catch(() => {});
                                }}
                                className="flex items-center gap-2 text-left cursor-pointer"
                                style={{
                                  textDecoration: st.completed ? "line-through" : "none",
                                  color: st.completed
                                    ? "var(--text-tertiary)"
                                    : "var(--text-secondary)",
                                }}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0"
                                  style={{
                                    borderColor: st.completed
                                      ? "var(--success)"
                                      : "var(--border-strong)",
                                    background: st.completed ? "var(--success)" : "transparent",
                                    color: "#fff",
                                  }}
                                >
                                  {st.completed && <Check size={9} strokeWidth={3} />}
                                </span>
                                <span>{st.title}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => api.deleteSubtask(st.id).catch(() => {})}
                                className="ax-btn-ghost w-5 h-5 rounded flex items-center justify-center cursor-pointer"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              value={newSubtaskTitle}
                              onChange={(e) => setNewSubtaskTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleAddSubtask(t.id);
                                }
                              }}
                              placeholder="+ Thêm nhiệm vụ con…"
                              className="ax-input h-7 px-2 text-[12px] flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddSubtask(t.id)}
                              className="ax-btn-subtle h-7 px-2 rounded text-[11.5px] cursor-pointer"
                            >
                              Thêm
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <DayTimelinePanel
            selectedDate={selectedDate}
            blocks={blocks}
            clippedActualSpans={clippedActualSpans}
            plannedDayMin={plannedDayMin}
            actualDayMs={actualDayMs}
            subjectFilter={subjectFilter}
            subjectMap={subjectMap}
            onOpenBlockModal={setBlockModal}
            onDeleteBlock={handleDeleteBlockWithUndo}
            onCommitBlockTime={handleCommitBlockTime}
            onDropTaskAtMinute={handleDropTaskAtMinute}
          />
        </div>
      )}

      {/* ================================================================
          SUBTAB 2: COUNTDOWNS & MILESTONES
          ================================================================ */}
      {subTab === "countdowns" && (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[960px] mx-auto px-8 py-6 flex flex-col gap-6">
            <div>
              <h2 className="text-[17px] font-semibold">Đếm ngược sự kiện & cột mốc quan trọng</h2>
              <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Ghim tối đa 4 cột mốc quan trọng nhất lên màn hình Hôm nay.
              </p>
            </div>

            <form
              onSubmit={handleCreateCountdown}
              className="p-4 rounded-2xl flex flex-wrap items-end gap-3 ax-surface"
            >
              <label className="flex flex-col gap-1 flex-1 min-w-[200px]">
                <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Tên cột mốc / kỳ thi
                </span>
                <input
                  value={cdTitle}
                  onChange={(e) => setCdTitle(e.target.value)}
                  placeholder="VD: Kỳ thi Cuối kỳ Giải tích, Nộp khóa luận…"
                  className="ax-input h-9 px-3 text-[13px]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Ngày diễn ra
                </span>
                <input
                  type="date"
                  value={cdDate}
                  onChange={(e) => setCdDate(e.target.value)}
                  className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                  required
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Môn học
                </span>
                <select
                  value={cdSubjectId}
                  onChange={(e) => setCdSubjectId(e.target.value)}
                  className="ax-input h-9 px-2.5 text-[12.5px]"
                >
                  <option value="">Chung</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <input
                type="color"
                value={cdColor}
                onChange={(e) => setCdColor(e.target.value)}
                className="w-9 h-9 rounded-md border-0 bg-transparent cursor-pointer"
              />
              <button
                type="submit"
                className="ax-btn-primary h-9 px-4 rounded-lg text-[12.5px] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Thêm
              </button>
            </form>

            <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              {countdowns.length === 0 ? (
                <div
                  className="py-10 text-center text-[12.5px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Chưa có cột mốc nào.
                </div>
              ) : (
                countdowns.map((c) => {
                  const days = daysUntilISO(c.targetDate);
                  const subj = c.subjectId ? subjectMap.get(c.subjectId) : null;
                  return (
                    <div key={c.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-1.5 h-8 rounded-full shrink-0"
                          style={{ background: c.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium truncate">{c.title}</div>
                          <div
                            className="text-[12px] font-mono-num"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {formatDateVietnamese(c.targetDate, "full")}
                            {subj ? ` · ${subj.name}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className="font-mono-num text-[14px] font-semibold"
                          style={{
                            color:
                              days < 0
                                ? "var(--text-tertiary)"
                                : days <= 7
                                  ? "var(--accent)"
                                  : "var(--text-primary)",
                          }}
                        >
                          {days < 0
                            ? `Đã qua ${-days} ngày`
                            : days === 0
                              ? "Hôm nay"
                              : `Còn ${days} ngày`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            api
                              .saveCountdown({
                                id: c.id,
                                title: c.title,
                                targetDate: c.targetDate,
                                subjectId: c.subjectId,
                                color: c.color,
                                pinned: !c.pinned,
                                note: c.note,
                              })
                              .then(() => loadPlannerData())
                          }
                          className="w-8 h-8 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
                          style={{ color: c.pinned ? "var(--accent)" : "var(--text-tertiary)" }}
                          title={c.pinned ? "Bỏ ghim khỏi Hôm nay" : "Ghim lên Hôm nay"}
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCountdownWithUndo(c)}
                          className="w-8 h-8 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SUBTAB 3: DAILY NOTES & DAILY / WEEKLY REVIEWS
          ================================================================ */}
      {subTab === "journal" && (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[960px] mx-auto px-8 py-6 flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4">
              <div
                className="p-0.5 rounded-lg flex items-center gap-0.5"
                style={{ background: "var(--bg-surface)", border: "1px solid var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setJournalMode("daily")}
                  className="ax-segment-btn h-7 px-3 rounded-md text-[12px] cursor-pointer"
                  style={{
                    background: journalMode === "daily" ? "var(--bg-active)" : "transparent",
                    color: journalMode === "daily" ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  Ghi chú & Tổng kết ngày
                </button>
                <button
                  type="button"
                  onClick={() => setJournalMode("weekly")}
                  className="ax-segment-btn h-7 px-3 rounded-md text-[12px] cursor-pointer"
                  style={{
                    background: journalMode === "weekly" ? "var(--bg-active)" : "transparent",
                    color: journalMode === "weekly" ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  Tổng kết cuối tuần
                </button>
              </div>

              {journalMode === "weekly" && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeekStart((w) => shiftDateISO(w, -7))}
                    className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="font-mono-num text-[12px]">
                    {formatDateVietnamese(weekStart, "short")} –{" "}
                    {formatDateVietnamese(shiftDateISO(weekStart, 6), "short")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeekStart((w) => shiftDateISO(w, 7))}
                    className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>

            {journalMode === "daily" && dailyRec && (
              <div className="flex flex-col gap-5">
                <div
                  className="pb-4 border-b flex flex-wrap items-center justify-between gap-4"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div>
                    <h2 className="text-[16px] font-semibold">
                      {formatDateVietnamese(selectedDate, "full")}
                    </h2>
                    <div
                      className="text-[12px] font-mono-num mt-0.5 flex items-center gap-3"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} /> Học thực tế: {formatDurationCompact(actualDayMs)}
                      </span>
                      <span>Kế hoạch: {formatMinutesCompact(plannedDayMin)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveDaily}
                    disabled={savingJournal}
                    className="ax-btn-primary h-8 px-4 rounded-lg text-[12.5px] cursor-pointer"
                  >
                    {savingJournal ? "Đang lưu…" : "Lưu tổng kết ngày"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div>
                    <div className="text-[11.5px] mb-1.5" style={{ color: "var(--text-secondary)" }}>
                      Chất lượng tập trung (1–5)
                    </div>
                    <div className="flex gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setDailyRec({
                              ...dailyRec,
                              qualityRating: dailyRec.qualityRating === n ? null : n,
                            })
                          }
                          className="ax-segment-btn w-8 h-8 rounded-md font-mono-num text-[12.5px] cursor-pointer"
                          style={{
                            background:
                              dailyRec.qualityRating === n
                                ? "var(--accent-soft)"
                                : "var(--bg-surface)",
                            color:
                              dailyRec.qualityRating === n
                                ? "var(--accent)"
                                : "var(--text-secondary)",
                            border: `1px solid ${dailyRec.qualityRating === n ? "var(--accent-border)" : "var(--border-hairline)"}`,
                          }}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11.5px] mb-1.5" style={{ color: "var(--text-secondary)" }}>
                      Mức năng lượng (1–5)
                    </div>
                    <div className="flex gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setDailyRec({
                              ...dailyRec,
                              energyLevel: dailyRec.energyLevel === n ? null : n,
                            })
                          }
                          className="ax-segment-btn w-8 h-8 rounded-md font-mono-num text-[12.5px] cursor-pointer"
                          style={{
                            background:
                              dailyRec.energyLevel === n
                                ? "var(--success-soft)"
                                : "var(--bg-surface)",
                            color:
                              dailyRec.energyLevel === n
                                ? "var(--success)"
                                : "var(--text-secondary)",
                            border: `1px solid ${dailyRec.energyLevel === n ? "var(--success)" : "var(--border-hairline)"}`,
                          }}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                      Nghỉ ngơi bổ sung (phút)
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={dailyRec.restMinutesManual}
                      onChange={(e) =>
                        setDailyRec({
                          ...dailyRec,
                          restMinutesManual: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="ax-input h-8 px-3 font-mono-num text-[12.5px]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium">Ghi chú học tập trong ngày</span>
                  <textarea
                    rows={5}
                    value={dailyRec.dailyNote}
                    onChange={(e) => setDailyRec({ ...dailyRec, dailyNote: e.target.value })}
                    placeholder="Ghi nhanh kiến thức trọng tâm, câu hỏi mở, tài liệu cần đọc lại…"
                    className="ax-input p-3 text-[13px] leading-relaxed"
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium">Điều làm tốt hôm nay</span>
                    <textarea
                      rows={3}
                      value={dailyRec.wins}
                      onChange={(e) => setDailyRec({ ...dailyRec, wins: e.target.value })}
                      placeholder="Giữ nhịp ổn định ở phần nào, bài nào giải quyết triệt để…"
                      className="ax-input p-3 text-[13px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium">Điều chỉnh cho ngày mai</span>
                    <textarea
                      rows={3}
                      value={dailyRec.improvements}
                      onChange={(e) => setDailyRec({ ...dailyRec, improvements: e.target.value })}
                      placeholder="Loại bỏ xao nhãng nào, đổi khung giờ nào…"
                      className="ax-input p-3 text-[13px]"
                    />
                  </label>
                </div>
              </div>
            )}

            {journalMode === "weekly" && weeklyRev && (
              <div className="flex flex-col gap-5">
                {weeklyReport && (
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <div>
                      <div className="text-[11px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Tổng tuần
                      </div>
                      <div className="text-[19px] font-mono-num font-medium mt-1">
                        {formatDurationCompact(weeklyReport.totalStudyMs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        TB mỗi ngày
                      </div>
                      <div className="text-[19px] font-mono-num font-medium mt-1">
                        {formatDurationCompact(weeklyReport.avgDailyMs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Đạt mục tiêu
                      </div>
                      <div className="text-[19px] font-mono-num font-medium mt-1">
                        {weeklyReport.targetMetDays} / 7 ngày
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase" style={{ color: "var(--text-tertiary)" }}>
                        Chất lượng TB
                      </div>
                      <div className="text-[19px] font-mono-num font-medium mt-1">
                        {weeklyReport.avgQuality !== null
                          ? `${weeklyReport.avgQuality.toFixed(1)}/5`
                          : "—"}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      Độ hài lòng với tuần này:
                    </span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          setWeeklyRev({
                            ...weeklyRev,
                            satisfactionRating: weeklyRev.satisfactionRating === n ? null : n,
                          })
                        }
                        className="ax-segment-btn w-7 h-7 rounded font-mono-num text-[12px] cursor-pointer"
                        style={{
                          background:
                            weeklyRev.satisfactionRating === n
                              ? "var(--accent-soft)"
                              : "var(--bg-surface)",
                          color:
                            weeklyRev.satisfactionRating === n
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                          border: `1px solid ${weeklyRev.satisfactionRating === n ? "var(--accent-border)" : "var(--border-hairline)"}`,
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveWeekly}
                    disabled={savingJournal}
                    className="ax-btn-primary h-8 px-4 rounded-lg text-[12.5px] cursor-pointer"
                  >
                    {savingJournal ? "Đang lưu…" : "Lưu tổng kết tuần"}
                  </button>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium">Đánh giá tổng quan tuần</span>
                  <textarea
                    rows={4}
                    value={weeklyRev.summaryNote}
                    onChange={(e) => setWeeklyRev({ ...weeklyRev, summaryNote: e.target.value })}
                    placeholder="Nhịp học cả tuần, tiến độ các môn trọng tâm so với kế hoạch…"
                    className="ax-input p-3 text-[13px]"
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium">Thành quả nổi bật</span>
                    <textarea
                      rows={3}
                      value={weeklyRev.highlights}
                      onChange={(e) => setWeeklyRev({ ...weeklyRev, highlights: e.target.value })}
                      className="ax-input p-3 text-[13px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium">Kế hoạch cải thiện tuần tới</span>
                    <textarea
                      rows={3}
                      value={weeklyRev.adjustments}
                      onChange={(e) => setWeeklyRev({ ...weeklyRev, adjustments: e.target.value })}
                      className="ax-input p-3 text-[13px]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Time Block Create/Edit Modal */}
      {blockModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
          onClick={() => setBlockModal(null)}
        >
          <form
            onSubmit={handleSaveBlockModal}
            className="w-full max-w-[428px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <h3 className="text-[14px] font-semibold">
                {blockModal.id ? "Chỉnh sửa khối thời gian" : "Tạo khối thời gian"}
              </h3>
              <button
                type="button"
                onClick={() => setBlockModal(null)}
                className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3.5">
              <input
                value={blockModal.title}
                onChange={(e) => setBlockModal({ ...blockModal, title: e.target.value })}
                placeholder="Nội dung học trong khung giờ này…"
                className="ax-input h-9 px-3 text-[13px]"
                autoFocus
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                    Bắt đầu
                  </span>
                  <input
                    type="time"
                    value={formatMinuteOfDay(blockModal.startMinute)}
                    onChange={(e) => {
                      const [h, m] = e.target.value.split(":").map(Number);
                      if (!Number.isNaN(h)) {
                        setBlockModal({ ...blockModal, startMinute: h * 60 + (m || 0) });
                      }
                    }}
                    className="ax-input h-9 px-2.5 font-mono-num text-[12.5px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                    Kết thúc
                  </span>
                  <input
                    type="time"
                    value={formatMinuteOfDay(blockModal.endMinute)}
                    onChange={(e) => {
                      const [h, m] = e.target.value.split(":").map(Number);
                      if (!Number.isNaN(h)) {
                        setBlockModal({ ...blockModal, endMinute: h * 60 + (m || 0) });
                      }
                    }}
                    className="ax-input h-9 px-2.5 font-mono-num text-[12.5px]"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Môn học
                </span>
                <select
                  value={blockModal.subjectId}
                  onChange={(e) => setBlockModal({ ...blockModal, subjectId: e.target.value })}
                  className="ax-input h-9 px-2.5 text-[12.5px]"
                >
                  <option value="">Không phân môn</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div
              className="px-5 py-3 border-t flex items-center justify-between gap-2"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div>
                {blockModal.id && (
                  <button
                    type="button"
                    onClick={() =>
                      api.deleteTimeBlock(blockModal.id!).then(() => {
                        setBlockModal(null);
                        loadPlannerData();
                      })
                    }
                    className="h-8 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer hover:bg-[var(--danger-soft)]"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 size={13} /> Xóa
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBlockModal(null)}
                  className="h-8 px-3 rounded-md ax-btn-ghost text-[12.5px] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-md ax-btn-primary text-[12.5px] cursor-pointer"
                >
                  Lưu khối giờ
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Task Detail Edit Modal */}
      {taskModalOpen && editingTask && (
        <TaskDetailModal
          task={editingTask}
          subjects={activeSubjects}
          onClose={() => {
            setTaskModalOpen(false);
            setEditingTask(null);
          }}
          onSaved={async () => {
            setTaskModalOpen(false);
            setEditingTask(null);
            await loadPlannerData();
          }}
        />
      )}
    </div>
  );
});

interface TaskDetailModalProps {
  task: Task;
  subjects: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: () => void;
}

const TaskDetailModal: React.FC<TaskDetailModalProps> = ({ task, subjects, onClose, onSaved }) => {
  const { notify } = useUiShell();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [subjectId, setSubjectId] = useState(task.subjectId ?? "");
  const [priority, setPriority] = useState(task.priority);
  const [scheduledDate, setScheduledDate] = useState(task.scheduledDate ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [estMins, setEstMins] = useState(task.estimatedMinutes ? String(task.estimatedMinutes) : "");
  const [recurrence, setRecurrence] = useState(task.recurrence);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.saveTask({
        id: task.id,
        title: title.trim(),
        description: description.trim(),
        subjectId: subjectId || null,
        priority,
        status: task.status,
        scheduledDate: scheduledDate || null,
        dueDate: dueDate || null,
        estimatedMinutes: estMins.trim() ? Math.max(5, Math.round(Number(estMins))) : null,
        recurrence,
      });
      onSaved();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.56)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-[488px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <h3 className="text-[14px] font-semibold">Chi tiết nhiệm vụ</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-5 flex flex-col gap-3.5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="ax-input h-9 px-3 text-[13.5px] font-medium"
            required
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả hoặc ghi chú nhiệm vụ…"
            className="ax-input p-2.5 text-[12.5px] resize-none"
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Môn học
              </span>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px]"
              >
                <option value="">Không phân môn</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Mức ưu tiên
              </span>
              <select
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className="ax-input h-9 px-2.5 text-[12.5px]"
              >
                <option value={4}>Khẩn cấp (P4)</option>
                <option value={3}>Cao (P3)</option>
                <option value={2}>Trung bình (P2)</option>
                <option value={1}>Thấp (P1)</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Ngày thực hiện
              </span>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Hạn chót (Deadline)
              </span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Ước lượng (phút)
              </span>
              <input
                type="number"
                min="5"
                value={estMins}
                onChange={(e) => setEstMins(e.target.value)}
                placeholder="60"
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Lặp lại
              </span>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px]"
              >
                <option value="none">Không lặp</option>
                <option value="daily">Hằng ngày</option>
                <option value="weekdays">Thứ 2 – Thứ 6</option>
                <option value="weekly">Hằng tuần</option>
                <option value="monthly">Hằng tháng</option>
              </select>
            </label>
          </div>
        </div>
        <div
          className="px-5 py-3 border-t flex justify-end gap-2"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-md ax-btn-ghost text-[12.5px] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="h-8 px-4 rounded-md ax-btn-primary text-[12.5px] cursor-pointer"
          >
            Lưu thay đổi
          </button>
        </div>
      </form>
    </div>
  );
};

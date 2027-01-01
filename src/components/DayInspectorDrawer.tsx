import React, { useCallback, useEffect, useMemo, useState } from "react";
import { X, Lock, Plus, Pencil, Clock, Coffee, Sparkles, BookOpen } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import {
  endReasonLabel,
  formatDateVietnamese,
  formatDurationCompact,
  formatMinuteOfDay,
  formatTimeHM,
} from "@/lib/format";
import { SessionEditModal } from "@/components/SessionEditModal";
import type { DayDetailBundle, StudySession } from "@/types/axiom";

interface DayInspectorDrawerProps {
  date: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

export const DayInspectorDrawer: React.FC<DayInspectorDrawerProps> = ({
  date,
  onClose,
  onChanged,
}) => {
  const { subjects } = useAppData();
  const { notify } = useUiShell();
  const [detail, setDetail] = useState<DayDetailBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const load = useCallback(async () => {
    if (!date) return;
    setLoading(true);
    try {
      const res = await api.getDayDetail(date);
      setDetail(res);
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [date, notify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!date) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sessionModalOpen) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [date, sessionModalOpen, onClose]);

  if (!date) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      style={{ background: "rgba(0,0,0,0.46)", backdropFilter: "blur(3px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] h-full ax-glass flex flex-col overflow-hidden ax-drawer-enter"
        style={{ borderLeft: "1px solid var(--border-subtle)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-start justify-between gap-3 shrink-0"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <h2 className="text-[15.5px] font-semibold">
              {formatDateVietnamese(date, "full")}
            </h2>
            {detail && (
              <div className="mt-1 flex items-center gap-2 text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                <span>{detail.eval.standardName}</span>
                {detail.eval.isSnapshotLocked && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px]"
                    style={{ background: "var(--bg-hover)", color: "var(--text-tertiary)" }}
                    title="Tiêu chuẩn ngày quá khứ đã khóa bất biến"
                  >
                    <Lock size={10} /> Khóa lịch sử
                  </span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-6">
          {loading || !detail ? (
            <div className="py-12 text-center text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
              Đang tải chi tiết ngày…
            </div>
          ) : (
            <>
              {/* Day KPI Summary */}
              <div className="grid grid-cols-3 gap-3 pb-5 border-b" style={{ borderColor: "var(--border-hairline)" }}>
                <div>
                  <div className="text-[10.5px] uppercase tracking-[0.06em] flex items-center gap-1" style={{ color: "var(--text-tertiary)" }}>
                    <Clock size={11} /> Thời lượng
                  </div>
                  <div className="font-mono-num text-[17px] font-semibold mt-1">
                    {formatDurationCompact(detail.eval.studyMs)}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: detail.eval.currentTierColor }}
                    />
                    {detail.eval.currentTierName}
                  </div>
                </div>

                <div>
                  <div className="text-[10.5px] uppercase tracking-[0.06em] flex items-center gap-1" style={{ color: "var(--text-tertiary)" }}>
                    <Sparkles size={11} /> Chất lượng
                  </div>
                  <div className="font-mono-num text-[17px] font-semibold mt-1">
                    {detail.eval.qualityRating ? `${detail.eval.qualityRating}/5` : "—"}
                  </div>
                  <div className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                    Năng lượng: {detail.eval.energyLevel ? `${detail.eval.energyLevel}/5` : "—"}
                  </div>
                </div>

                <div>
                  <div className="text-[10.5px] uppercase tracking-[0.06em] flex items-center gap-1" style={{ color: "var(--text-tertiary)" }}>
                    <Coffee size={11} /> Nghỉ ngơi
                  </div>
                  <div className="font-mono-num text-[17px] font-semibold mt-1">
                    {formatDurationCompact(detail.eval.restMs)}
                  </div>
                  <div className="text-[11px] mt-1" style={{ color: "var(--text-tertiary)" }}>
                    {detail.sessions.length} phiên học
                  </div>
                </div>
              </div>

              {/* Sessions on this day */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-[12.5px] font-semibold">Phiên học đã ghi nhận</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSession(null);
                      setSessionModalOpen(true);
                    }}
                    className="ax-btn-ghost h-7 px-2 rounded-md text-[11.5px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12.5} /> Bổ sung
                  </button>
                </div>

                {detail.sessions.length === 0 ? (
                  <div className="text-[12.5px] py-3" style={{ color: "var(--text-tertiary)" }}>
                    Không có phiên học nào trong ngày này.
                  </div>
                ) : (
                  <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                    {detail.sessions.map((s) => {
                      const subj = s.subjectId ? subjectMap.get(s.subjectId) : null;
                      return (
                        <div
                          key={s.id}
                          onClick={() => {
                            setEditingSession(s);
                            setSessionModalOpen(true);
                          }}
                          className="group py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-between gap-2 cursor-pointer"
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
                            </div>
                            <div className="text-[11px] font-mono-num pl-4 mt-0.5" style={{ color: "var(--text-tertiary)" }}>
                              {formatTimeHM(s.startedAtMs)}–{formatTimeHM(s.endedAtMs)} · {endReasonLabel(s.endReason)}
                              {s.qualityRating ? ` · ${s.qualityRating}/5` : ""}
                            </div>
                            {s.note && (
                              <div className="text-[11.5px] pl-4 mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
                                {s.note}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono-num text-[12.5px] font-medium">
                              {formatDurationCompact(s.totalActiveMs)}
                            </span>
                            <Pencil size={12} className="opacity-0 group-hover:opacity-100" style={{ color: "var(--text-tertiary)" }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Planned time blocks */}
              {detail.timeBlocks.length > 0 && (
                <div className="pt-4 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                  <h3 className="text-[12.5px] font-semibold mb-2">Kế hoạch khung giờ</h3>
                  <div className="flex flex-col gap-1.5">
                    {detail.timeBlocks.map((b) => {
                      const subj = b.subjectId ? subjectMap.get(b.subjectId) : null;
                      return (
                        <div
                          key={b.id}
                          className="px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between gap-2"
                          style={{
                            background: "var(--bg-surface)",
                            borderLeft: `2.5px solid ${subj?.color ?? "var(--accent)"}`,
                          }}
                        >
                          <span className="truncate">{b.title}</span>
                          <span className="font-mono-num text-[11px] shrink-0" style={{ color: "var(--text-tertiary)" }}>
                            {formatMinuteOfDay(b.startMinute)}–{formatMinuteOfDay(b.endMinute)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Daily Notes & Review */}
              {(detail.dailyRecord.dailyNote || detail.dailyRecord.wins || detail.dailyRecord.improvements) && (
                <div className="pt-4 border-t flex flex-col gap-2.5" style={{ borderColor: "var(--border-hairline)" }}>
                  <h3 className="text-[12.5px] font-semibold flex items-center gap-1.5">
                    <BookOpen size={13} style={{ color: "var(--text-tertiary)" }} /> Ghi chú & Tổng kết
                  </h3>
                  {detail.dailyRecord.dailyNote && (
                    <p className="text-[12.5px] whitespace-pre-wrap leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {detail.dailyRecord.dailyNote}
                    </p>
                  )}
                  {detail.dailyRecord.wins && (
                    <div className="text-[12px]">
                      <span className="font-medium" style={{ color: "var(--success)" }}>Làm tốt: </span>
                      <span style={{ color: "var(--text-secondary)" }}>{detail.dailyRecord.wins}</span>
                    </div>
                  )}
                  {detail.dailyRecord.improvements && (
                    <div className="text-[12px]">
                      <span className="font-medium" style={{ color: "var(--accent)" }}>Cải thiện: </span>
                      <span style={{ color: "var(--text-secondary)" }}>{detail.dailyRecord.improvements}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <SessionEditModal
        open={sessionModalOpen}
        session={editingSession}
        defaultDate={date}
        onClose={() => setSessionModalOpen(false)}
        onSaved={() => {
          load();
          onChanged?.();
        }}
      />
    </div>
  );
};

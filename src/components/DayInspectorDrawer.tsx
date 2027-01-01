import React, { useCallback, useEffect, useState } from "react";
import { X, Lock, Plus, Pencil, Clock, Target } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import {
  endReasonLabel,
  formatDateVietnamese,
  formatDurationCompact,
  formatTimeHM,
} from "@/lib/format";
import { SessionEditModal } from "@/components/SessionEditModal";
import type { DayDetailBundle, StudySession } from "@/types/axiom";

// In-memory LRU cache + hover prefetcher for 0ms instant day inspection (zero loading flash!)
const dayDetailCache = new Map<string, DayDetailBundle>();
const dayDetailInFlight = new Map<string, Promise<DayDetailBundle>>();

function putDayCache(key: string, val: DayDetailBundle) {
  if (dayDetailCache.size >= 24) {
    const oldest = dayDetailCache.keys().next().value;
    if (oldest !== undefined) dayDetailCache.delete(oldest);
  }
  dayDetailCache.set(key, val);
}

export function prefetchDayDetail(date: string, dataVersion: number) {
  const key = `${date}:${dataVersion}`;
  if (dayDetailCache.has(key) || dayDetailInFlight.has(key)) return;
  const p = api
    .getDayDetail(date)
    .then((res) => {
      putDayCache(key, res);
      return res;
    })
    .finally(() => {
      dayDetailInFlight.delete(key);
    });
  dayDetailInFlight.set(key, p);
  p.catch(() => {});
}

interface DayInspectorDrawerProps {
  date: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

export const DayInspectorDrawer: React.FC<DayInspectorDrawerProps> = React.memo(
  ({ date, onClose, onChanged }) => {
    const { dataVersion } = useAppData();
    const { notify } = useUiShell();
    const [detail, setDetail] = useState<DayDetailBundle | null>(null);
    const [loading, setLoading] = useState(false);
    const [editingSession, setEditingSession] = useState<StudySession | null>(null);
    const [sessionModalOpen, setSessionModalOpen] = useState(false);

    const load = useCallback(
      async (forceFresh = false) => {
        if (!date) return;
        const key = `${date}:${dataVersion}`;
        if (!forceFresh) {
          const cached = dayDetailCache.get(key);
          if (cached) {
            setDetail(cached);
            setLoading(false);
            return;
          }
        }
        setLoading(true);
        try {
          const inFlight = !forceFresh ? dayDetailInFlight.get(key) : undefined;
          const res = inFlight ? await inFlight : await api.getDayDetail(date);
          putDayCache(key, res);
          setDetail(res);
        } catch (err) {
          notify(String(err), "error");
        } finally {
          setLoading(false);
        }
      },
      [date, dataVersion, notify]
    );

    useEffect(() => {
      load(false);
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
        style={{ background: "rgba(6, 16, 30, 0.44)", backdropFilter: "blur(3px)" }}
        onClick={onClose}
      >
        <div
          className="w-full max-w-[420px] h-full ax-glass flex flex-col overflow-hidden ax-drawer-enter"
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
                <div
                  className="mt-1 flex items-center gap-2 text-[11.5px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span>{detail.eval.standardName}</span>
                  {detail.eval.isSnapshotLocked && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px]"
                      style={{ background: "var(--bg-hover)", color: "var(--text-tertiary)" }}
                      title="Mốc mục tiêu ngày quá khứ được khóa cố định"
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
            {loading && !detail ? (
              <div
                className="py-12 text-center text-[12.5px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                Đang tải chi tiết ngày…
              </div>
            ) : detail ? (
              <>
                <div
                  className="grid grid-cols-2 gap-4 pb-5 border-b"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div>
                    <div
                      className="text-[10.5px] uppercase tracking-[0.06em] flex items-center gap-1"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <Clock size={11} /> Tổng thời gian học
                    </div>
                    <div className="font-mono-num text-[20px] font-semibold mt-1">
                      {formatDurationCompact(detail.eval.studyMs)}
                    </div>
                    <div
                      className="text-[11px] mt-0.5"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {detail.sessions.length} phiên học
                    </div>
                  </div>

                  <div>
                    <div
                      className="text-[10.5px] uppercase tracking-[0.06em] flex items-center gap-1"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <Target size={11} /> Mốc đạt được
                    </div>
                    <div
                      className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium"
                      style={{
                        background: `${detail.eval.currentTierColor}20`,
                        border: `1px solid ${detail.eval.currentTierColor}55`,
                        color: "var(--text-primary)",
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: detail.eval.currentTierColor }}
                      />
                      {detail.eval.currentTierName}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-[12.5px] font-semibold">Các phiên học trong ngày</h3>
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
                    <div
                      className="text-[12.5px] py-3"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      Không có phiên học nào trong ngày này.
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                      {detail.sessions.map((s) => (
                        <div
                          key={s.id}
                          onClick={() => {
                            setEditingSession(s);
                            setSessionModalOpen(true);
                          }}
                          className="group py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] active:scale-[0.99] transition-all flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: "var(--accent)" }}
                              />
                              <span className="text-[13px] font-mono-num font-medium">
                                {formatTimeHM(s.startedAtMs)} – {formatTimeHM(s.endedAtMs)}
                              </span>
                            </div>
                            <div
                              className="text-[11px] font-mono-num pl-3.5 mt-0.5"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {endReasonLabel(s.endReason)}
                              {s.totalPausedMs >= 60_000
                                ? ` · nghỉ ${formatDurationCompact(s.totalPausedMs)}`
                                : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono-num text-[12.5px] font-medium">
                              {formatDurationCompact(s.totalActiveMs)}
                            </span>
                            <Pencil
                              size={12}
                              className="opacity-0 group-hover:opacity-100 transition-opacity"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>

        <SessionEditModal
          open={sessionModalOpen}
          session={editingSession}
          defaultDate={date}
          onClose={() => setSessionModalOpen(false)}
          onSaved={() => {
            load(true);
            onChanged?.();
          }}
        />
      </div>
    );
  }
);

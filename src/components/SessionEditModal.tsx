import React, { useEffect, useState } from "react";
import { X, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import { toLocalISO } from "@/lib/format";
import type { StudySession } from "@/types/axiom";

interface SessionEditModalProps {
  open: boolean;
  session: StudySession | null; // null => create manual session
  defaultDate?: string;
  onClose: () => void;
  onSaved?: () => void;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SessionEditModal: React.FC<SessionEditModalProps> = ({
  open,
  session,
  defaultDate,
  onClose,
  onSaved,
}) => {
  const { subjects } = useAppData();
  const { notify } = useUiShell();
  const [startStr, setStartStr] = useState("");
  const [endStr, setEndStr] = useState("");
  const [pausedMins, setPausedMins] = useState("0");
  const [subjectId, setSubjectId] = useState<string>("");
  const [quality, setQuality] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (session) {
      setStartStr(toDatetimeLocalValue(session.startedAtMs));
      setEndStr(toDatetimeLocalValue(session.endedAtMs));
      setPausedMins(String(Math.round(session.totalPausedMs / 60_000)));
      setSubjectId(session.subjectId ?? "");
      setQuality(session.qualityRating);
      setNote(session.note ?? "");
    } else {
      const now = new Date();
      const dateStr = defaultDate ?? toLocalISO(now);
      const [y, m, d] = dateStr.split("-").map(Number);
      const endDt = new Date(y, m - 1, d, now.getHours(), now.getMinutes());
      const startDt = new Date(endDt.getTime() - 60 * 60_000);
      setStartStr(toDatetimeLocalValue(startDt.getTime()));
      setEndStr(toDatetimeLocalValue(endDt.getTime()));
      setPausedMins("0");
      setSubjectId("");
      setQuality(null);
      setNote("");
    }
  }, [open, session, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sMs = new Date(startStr).getTime();
    const eMs = new Date(endStr).getTime();
    if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) {
      notify("Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu", "error");
      return;
    }
    setSaving(true);
    try {
      await api.saveSession({
        id: session?.id ?? null,
        subjectId: subjectId || null,
        taskId: session?.taskId ?? null,
        startedAtMs: sMs,
        endedAtMs: eMs,
        totalPausedMs: Math.max(0, Math.round(Number(pausedMins) || 0)) * 60_000,
        qualityRating: quality,
        note: note.trim(),
      });
      onSaved?.();
      onClose();
      notify(session ? "Đã cập nhật phiên học" : "Đã ghi nhận phiên học thủ công", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!session) return;
    const deleted = session;
    setSaving(true);
    try {
      await api.deleteSession(deleted.id);
      onSaved?.();
      onClose();
      notify("Đã xóa phiên học", "neutral", {
        label: "Hoàn tác",
        onClick: async () => {
          await api.saveSession({
            id: null,
            subjectId: deleted.subjectId,
            taskId: deleted.taskId,
            startedAtMs: deleted.startedAtMs,
            endedAtMs: deleted.endedAtMs,
            totalPausedMs: deleted.totalPausedMs,
            qualityRating: deleted.qualityRating,
            note: deleted.note,
          });
          onSaved?.();
        },
      });
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.56)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[464px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <h2 className="text-[14.5px] font-semibold">
            {session ? "Chỉnh sửa phiên học" : "Ghi nhận phiên học thủ công"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Bắt đầu
              </span>
              <input
                type="datetime-local"
                value={startStr}
                onChange={(e) => setStartStr(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                required
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Kết thúc
              </span>
              <input
                type="datetime-local"
                value={endStr}
                onChange={(e) => setEndStr(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                required
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Môn học / Dự án
              </span>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px]"
              >
                <option value="">Không phân môn</option>
                {subjects
                  .filter((s) => !s.archived || s.id === subjectId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Thời gian tạm nghỉ (phút)
              </span>
              <input
                type="number"
                min="0"
                value={pausedMins}
                onChange={(e) => setPausedMins(e.target.value)}
                className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
              Chất lượng tập trung phiên này (tùy chọn)
            </span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQuality(quality === n ? null : n)}
                  className="h-8 w-10 rounded-md text-[12.5px] font-mono-num transition-colors cursor-pointer"
                  style={{
                    background: quality === n ? "var(--accent-soft)" : "var(--bg-input)",
                    color: quality === n ? "var(--accent)" : "var(--text-secondary)",
                    border: `1px solid ${quality === n ? "var(--accent-border)" : "var(--border-hairline)"}`,
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
              Ghi chú phiên học
            </span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nội dung đã học hoặc điểm cần lưu ý…"
              className="ax-input p-2.5 text-[12.5px] resize-none"
            />
          </label>
        </div>

        <div
          className="px-5 py-3 border-t flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            {session && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="h-8 px-2.5 rounded-md text-[12px] flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--danger-soft)]"
                style={{ color: "var(--danger)" }}
              >
                <Trash2 size={13.5} />
                Xóa phiên
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-md ax-btn-ghost text-[12.5px] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-8 px-4 rounded-md ax-btn-primary text-[12.5px] cursor-pointer"
            >
              {saving ? "Đang lưu…" : "Lưu phiên"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

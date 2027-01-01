import React, { useEffect, useState } from "react";
import { Check, MessageSquarePlus, Undo2, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import { formatDurationCompact } from "@/lib/format";
import type { StudySession } from "@/types/axiom";

interface SessionToastCapsuleProps {
  session: StudySession | null;
  onDismiss: () => void;
}

/**
 * Non-blocking Linear/Apple-style post-session micro-capture bar.
 * Lets the user rate focus quality (1..5), jot a quick note, or undo an accidental stop
 * in 1 click without ever interrupting flow with a modal popup.
 */
export const SessionToastCapsule: React.FC<SessionToastCapsuleProps> = ({
  session,
  onDismiss,
}) => {
  const { subjects } = useAppData();
  const { notify } = useUiShell();
  const [rating, setRating] = useState<number | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setRating(session?.qualityRating ?? null);
    setNote(session?.note ?? "");
    setNoteOpen(false);
    setPaused(false);
  }, [session?.id]);

  useEffect(() => {
    if (!session || paused || noteOpen) return;
    const t = window.setTimeout(onDismiss, 9000);
    return () => window.clearTimeout(t);
  }, [session, paused, noteOpen, onDismiss]);

  if (!session) return null;

  const subj = session.subjectId
    ? subjects.find((s) => s.id === session.subjectId)
    : null;

  const handleRate = async (q: number) => {
    playUiSound("tap");
    setRating(q);
    try {
      await api.patchSessionFeedback(session.id, q, null);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patchSessionFeedback(session.id, rating, note.trim());
      notify("Đã lưu ghi chú phiên học", "accent");
      onDismiss();
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleUndo = async () => {
    try {
      await api.deleteSession(session.id);
      onDismiss();
      notify("Đã hoàn tác phiên học vừa lưu");
    } catch (err) {
      notify(String(err), "error");
    }
  };

  return (
    <div
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 animate-axiom-in"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="ax-glass rounded-2xl px-4 py-2.5 flex flex-col gap-2 min-w-[420px] max-w-[92vw]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
              style={{ background: "var(--success-soft)", color: "var(--success)" }}
            >
              <Check size={12} strokeWidth={2.6} />
            </span>
            <span className="text-[12.5px] font-medium truncate">
              Đã lưu{" "}
              <strong className="font-mono-num">
                {formatDurationCompact(session.totalActiveMs)}
              </strong>
              {subj ? ` · ${subj.name}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] mr-0.5 hidden sm:inline" style={{ color: "var(--text-tertiary)" }}>
              Chất lượng:
            </span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleRate(n)}
                className="w-6 h-6 rounded-md text-[11.5px] font-mono-num flex items-center justify-center transition-all cursor-pointer"
                style={{
                  background: rating === n ? "var(--accent-soft)" : "var(--bg-hover)",
                  color: rating === n ? "var(--accent)" : "var(--text-secondary)",
                  border: `1px solid ${rating === n ? "var(--accent-border)" : "transparent"}`,
                }}
                title={`Đánh giá phiên này ${n}/5`}
              >
                {n}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setNoteOpen((o) => !o)}
              className="h-6 px-2 rounded-md ax-btn-ghost text-[11.5px] flex items-center gap-1 ml-1 cursor-pointer"
              title="Thêm ghi chú ngắn cho phiên học"
            >
              <MessageSquarePlus size={12.5} />
              <span className="hidden sm:inline">Ghi chú</span>
            </button>

            <button
              type="button"
              onClick={handleUndo}
              className="h-6 px-2 rounded-md ax-btn-ghost text-[11.5px] flex items-center gap-1 cursor-pointer hover:text-[var(--danger)]"
              title="Xóa phiên vừa lưu (hoàn tác)"
            >
              <Undo2 size={12} />
            </button>

            <button
              type="button"
              onClick={onDismiss}
              className="w-6 h-6 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
            >
              <X size={12.5} />
            </button>
          </div>
        </div>

        {noteOpen && (
          <form onSubmit={handleSaveNote} className="flex items-center gap-2 pt-1 border-t" style={{ borderColor: "var(--border-hairline)" }}>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Vừa hoàn thành phần nào hoặc ghi chú nhanh…"
              className="ax-input flex-1 h-8 px-2.5 text-[12.5px]"
              autoFocus
            />
            <button type="submit" className="ax-btn-primary h-8 px-3 rounded-md text-[12px] cursor-pointer">
              Lưu
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

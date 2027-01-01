import React, { useEffect, useState } from "react";
import { X, Plus, Trash2, Archive, RotateCcw, Check } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import { MINERAL_PALETTE } from "@/lib/format";
import type { Subject } from "@/types/axiom";

export const SubjectManagerModal: React.FC = React.memo(() => {
  const { subjects } = useAppData();
  const { subjectModalOpen, setSubjectModalOpen, notify } = useUiShell();
  const [name, setName] = useState("");
  const [color, setColor] = useState(MINERAL_PALETTE[0]);
  const [goalHours, setGoalHours] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(MINERAL_PALETTE[0]);
  const [editGoalHours, setEditGoalHours] = useState("");

  useEffect(() => {
    if (!subjectModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setSubjectModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [subjectModalOpen, setSubjectModalOpen]);

  if (!subjectModalOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const weeklyGoalMinutes = goalHours.trim()
        ? Math.max(0, Math.round(parseFloat(goalHours) * 60))
        : null;
      await api.createSubject({ name: name.trim(), color, weeklyGoalMinutes });
      setName("");
      setGoalHours("");
      notify("Đã thêm môn học mới", "accent");
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const startEdit = (s: Subject) => {
    setEditingId(s.id);
    setEditName(s.name);
    setEditColor(s.color);
    setEditGoalHours(s.weeklyGoalMinutes ? String(+(s.weeklyGoalMinutes / 60).toFixed(1)) : "");
  };

  const saveEdit = async (s: Subject) => {
    if (!editName.trim()) return;
    try {
      const weeklyGoalMinutes = editGoalHours.trim()
        ? Math.max(0, Math.round(parseFloat(editGoalHours) * 60))
        : null;
      await api.updateSubject({
        id: s.id,
        name: editName.trim(),
        color: editColor,
        weeklyGoalMinutes,
        archived: s.archived,
      });
      setEditingId(null);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const toggleArchive = async (s: Subject) => {
    try {
      await api.updateSubject({
        id: s.id,
        name: s.name,
        color: s.color,
        weeklyGoalMinutes: s.weeklyGoalMinutes,
        archived: !s.archived,
      });
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleDelete = async (s: Subject) => {
    try {
      await api.deleteSubject(s.id);
      notify(`Đã xóa "${s.name}"`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.56)", backdropFilter: "blur(4px)" }}
      onClick={() => setSubjectModalOpen(false)}
    >
      <div
        className="w-full max-w-[524px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <h2 className="text-[14.5px] font-semibold">Môn học & Dự án</h2>
            <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
              Phân loại phiên học, nhiệm vụ và mục tiêu theo tuần
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSubjectModalOpen(false)}
            className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Create new subject */}
        <form
          onSubmit={handleCreate}
          className="p-5 border-b flex flex-col gap-3"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tên môn học hoặc dự án…"
              className="ax-input flex-1 h-9 px-3 text-[13px]"
            />
            <input
              type="number"
              min="0"
              step="0.5"
              value={goalHours}
              onChange={(e) => setGoalHours(e.target.value)}
              placeholder="Giờ/tuần"
              className="ax-input w-[96px] h-9 px-2.5 text-[12.5px] font-mono-num"
              title="Mục tiêu giờ học mỗi tuần (tùy chọn)"
            />
            <button
              type="submit"
              className="ax-btn-primary h-9 px-3.5 rounded-lg text-[12.5px] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus size={14} />
              Thêm
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
              Màu sắc:
            </span>
            <div className="flex items-center gap-1.5">
              {MINERAL_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className="w-4 h-4 rounded-full transition-transform cursor-pointer"
                  style={{
                    background: c,
                    transform: color === c ? "scale(1.22)" : "scale(1)",
                    boxShadow: color === c ? "0 0 0 2px var(--bg-elevated), 0 0 0 3.5px " + c : "none",
                  }}
                />
              ))}
            </div>
          </div>
        </form>

        {/* Subject list */}
        <div className="p-3 max-h-[340px] overflow-y-auto divide-y" style={{ borderColor: "var(--border-hairline)" }}>
          {subjects.map((s) => {
            const isEditing = editingId === s.id;
            return (
              <div
                key={s.id}
                className="py-2.5 px-2 flex items-center justify-between gap-3"
                style={{ opacity: s.archived ? 0.55 : 1 }}
              >
                {isEditing ? (
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="ax-input flex-1 h-8 px-2.5 text-[12.5px]"
                        autoFocus
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={editGoalHours}
                        onChange={(e) => setEditGoalHours(e.target.value)}
                        placeholder="Giờ/tuần"
                        className="ax-input w-[84px] h-8 px-2 text-[12px] font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => saveEdit(s)}
                        className="ax-btn-primary h-8 px-2.5 rounded-md flex items-center cursor-pointer"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="ax-btn-ghost h-8 px-2 rounded-md cursor-pointer text-[12px]"
                      >
                        Hủy
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {MINERAL_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditColor(c)}
                          className="w-3.5 h-3.5 rounded-full cursor-pointer"
                          style={{
                            background: c,
                            boxShadow:
                              editColor === c
                                ? "0 0 0 2px var(--bg-elevated), 0 0 0 3px " + c
                                : "none",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(s)}
                      className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer group"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: s.color }}
                      />
                      <span className="truncate text-[13px] group-hover:underline">{s.name}</span>
                      {s.weeklyGoalMinutes ? (
                        <span
                          className="text-[11px] font-mono-num shrink-0"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {(s.weeklyGoalMinutes / 60).toFixed(1).replace(/\.0$/, "")}g/tuần
                        </span>
                      ) : null}
                      {s.archived && (
                        <span
                          className="text-[10.5px] px-1.5 py-0.5 rounded"
                          style={{ background: "var(--bg-hover)", color: "var(--text-tertiary)" }}
                        >
                          Đã lưu trữ
                        </span>
                      )}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleArchive(s)}
                        className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
                        title={s.archived ? "Khôi phục" : "Lưu trữ"}
                      >
                        {s.archived ? <RotateCcw size={13.5} /> : <Archive size={13.5} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s)}
                        className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                        title="Xóa môn học (dữ liệu phiên học vẫn được giữ lại)"
                      >
                        <Trash2 size={13.5} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

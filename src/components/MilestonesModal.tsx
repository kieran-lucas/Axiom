import React, { useEffect, useState } from "react";
import { Plus, Check, Pencil, Copy, Trash2, ShieldCheck, X, Sparkles, Target } from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import { formatMinutesCompact, MINERAL_PALETTE } from "@/lib/format";
import type { EvaluationStandard } from "@/types/axiom";

interface TierDraft {
  id: string | null;
  name: string;
  hours: string;
  minutes: string;
  color: string;
  isTargetMet: boolean;
}

interface StandardDraft {
  id: string | null;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  isDefault: boolean;
  isActiveOverride: boolean;
  dailyRestTargetMinutes: number | null;
  minQualityForTopTier: number | null;
  tiers: TierDraft[];
}

function standardToDraft(s: EvaluationStandard): StandardDraft {
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    startDate: s.startDate ?? "",
    endDate: s.endDate ?? "",
    isDefault: s.isDefault,
    isActiveOverride: s.isActiveOverride,
    dailyRestTargetMinutes: s.dailyRestTargetMinutes,
    minQualityForTopTier: s.minQualityForTopTier,
    tiers: s.tiers.map((t) => ({
      id: t.id,
      name: t.name,
      hours: String(Math.floor(t.minMinutes / 60)),
      minutes: String(t.minMinutes % 60),
      color: t.color,
      isTargetMet: t.isTargetMet,
    })),
  };
}

function emptyDraft(): StandardDraft {
  return {
    id: null,
    name: "",
    description: "",
    startDate: "",
    endDate: "",
    isDefault: false,
    isActiveOverride: true,
    dailyRestTargetMinutes: null,
    minQualityForTopTier: null,
    tiers: [
      { id: null, name: "Dưới mục tiêu", hours: "0", minutes: "0", color: "#94A8BE", isTargetMet: false },
      { id: null, name: "Tạm chấp nhận", hours: "6", minutes: "0", color: "#7DD3FC", isTargetMet: true },
      { id: null, name: "Ổn", hours: "8", minutes: "0", color: "#38BDF8", isTargetMet: true },
      { id: null, name: "Tốt", hours: "10", minutes: "0", color: "#0EA5E9", isTargetMet: true },
      { id: null, name: "Rất tốt", hours: "12", minutes: "0", color: "#0284C7", isTargetMet: true },
    ],
  };
}

interface MilestonesModalProps {
  open: boolean;
  onClose: () => void;
}

export const MilestonesModal: React.FC<MilestonesModalProps> = React.memo(({ open, onClose }) => {
  const { standards, dashboard } = useAppData();
  const { notify } = useUiShell();
  const [draft, setDraft] = useState<StandardDraft | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setDraft(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (draft) {
          setDraft(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, draft, onClose]);

  if (!open) return null;

  const activeStdId = dashboard?.activeStandard?.id;

  const handleActivate = async (s: EvaluationStandard) => {
    try {
      await api.setActiveStandard(s.id);
      notify(`Đã áp dụng bộ mốc "${s.name}"`, "accent");
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleDuplicate = (s: EvaluationStandard) => {
    const d = standardToDraft(s);
    d.id = null;
    d.name = `${s.name} (Bản sao)`;
    d.isDefault = false;
    d.isActiveOverride = false;
    d.tiers = d.tiers.map((t) => ({ ...t, id: null }));
    setDraft(d);
  };

  const handleDelete = async (s: EvaluationStandard) => {
    try {
      await api.deleteStandard(s.id);
      notify(`Đã xóa bộ mốc "${s.name}"`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) {
      notify("Vui lòng nhập tên bộ mốc mục tiêu", "error");
      return;
    }
    if (draft.tiers.length === 0) {
      notify("Cần ít nhất 1 mốc mục tiêu", "error");
      return;
    }
    setSaving(true);
    try {
      const tiers = draft.tiers.map((t) => ({
        id: t.id,
        name: t.name.trim() || "Mốc",
        minMinutes:
          Math.max(0, Math.round(Number(t.hours) || 0)) * 60 +
          Math.max(0, Math.round(Number(t.minutes) || 0)),
        color: t.color,
        isTargetMet: t.isTargetMet,
      }));
      await api.saveStandard({
        id: draft.id,
        name: draft.name.trim(),
        description: draft.description.trim(),
        startDate: draft.startDate.trim() || null,
        endDate: draft.endDate.trim() || null,
        isDefault: draft.isDefault,
        isActiveOverride: draft.isActiveOverride,
        dailyRestTargetMinutes: draft.dailyRestTargetMinutes,
        minQualityForTopTier: draft.minQualityForTopTier,
        tiers,
      });
      setDraft(null);
      notify("Đã lưu các mốc mục tiêu", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const updateTier = (idx: number, patch: Partial<TierDraft>) => {
    if (!draft) return;
    const next = [...draft.tiers];
    next[idx] = { ...next[idx], ...patch };
    setDraft({ ...draft, tiers: next });
  };

  const addTier = () => {
    if (!draft) return;
    const last = draft.tiers[draft.tiers.length - 1];
    const nextH = last ? Math.min(23, (Number(last.hours) || 0) + 2) : 2;
    setDraft({
      ...draft,
      tiers: [
        ...draft.tiers,
        {
          id: null,
          name: `Mốc ${draft.tiers.length + 1}`,
          hours: String(nextH),
          minutes: "0",
          color: MINERAL_PALETTE[draft.tiers.length % MINERAL_PALETTE.length],
          isTargetMet: true,
        },
      ],
    });
  };

  const removeTier = (idx: number) => {
    if (!draft || draft.tiers.length <= 1) return;
    setDraft({
      ...draft,
      tiers: draft.tiers.filter((_, i) => i !== idx),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(6, 16, 30, 0.56)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[820px] max-h-[86vh] rounded-2xl overflow-hidden flex flex-col animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Target size={16} style={{ color: "var(--accent)" }} className="shrink-0" />
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em]">
                Các mốc mục tiêu học tập
              </h2>
              <p className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Tùy chỉnh ngưỡng số giờ học mỗi ngày theo từng giai đoạn
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!draft && (
              <button
                type="button"
                onClick={() => setDraft(emptyDraft())}
                className="ax-btn-primary h-8 px-3.5 rounded-lg text-[12.5px] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13.5} /> Tạo bộ mốc
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg ax-btn-ghost flex items-center justify-center cursor-pointer"
              aria-label="Đóng"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {draft ? (
            <form onSubmit={handleSave} className="flex flex-col gap-4 animate-axiom-in">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold">
                  {draft.id ? "Chỉnh sửa bộ mốc mục tiêu" : "Tạo bộ mốc mục tiêu mới"}
                </h3>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="text-[12px] ax-btn-ghost px-2.5 py-1 rounded-md cursor-pointer"
                >
                  ← Quay lại danh sách
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    Tên giai đoạn / bộ mốc *
                  </span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="VD: Ôn thi nước rút, Học kỳ thường…"
                    className="ax-input h-9 px-3 text-[13px]"
                    required
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      Từ ngày (tùy chọn)
                    </span>
                    <input
                      type="date"
                      value={draft.startDate}
                      onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                      className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      Đến ngày (tùy chọn)
                    </span>
                    <input
                      type="date"
                      value={draft.endDate}
                      onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                      className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                    />
                  </label>
                </div>
              </div>

              {/* Tiers Editor */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-medium">
                    Ngưỡng giờ học & tên từng mốc
                  </span>
                  <button
                    type="button"
                    onClick={addTier}
                    className="ax-btn-subtle h-7 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12.5} /> Thêm mốc
                  </button>
                </div>

                <div
                  className="divide-y rounded-xl border overflow-hidden"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  {draft.tiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 flex flex-wrap items-center gap-2.5"
                      style={{ background: "var(--bg-canvas)" }}
                    >
                      <input
                        type="color"
                        value={tier.color}
                        onChange={(e) => updateTier(idx, { color: e.target.value })}
                        className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                        title="Màu đại diện"
                      />
                      <input
                        value={tier.name}
                        onChange={(e) => updateTier(idx, { name: e.target.value })}
                        placeholder="Tên mốc"
                        className="ax-input h-8 px-2.5 text-[12.5px] flex-1 min-w-[140px]"
                      />
                      <div
                        className="flex items-center gap-1 text-[12px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>Từ</span>
                        <input
                          type="number"
                          min="0"
                          max="24"
                          value={tier.hours}
                          onChange={(e) => updateTier(idx, { hours: e.target.value })}
                          className="ax-input w-14 h-8 px-2 text-center font-mono-num text-[12.5px]"
                        />
                        <span>g</span>
                        <input
                          type="number"
                          min="0"
                          max="59"
                          value={tier.minutes}
                          onChange={(e) => updateTier(idx, { minutes: e.target.value })}
                          className="ax-input w-14 h-8 px-2 text-center font-mono-num text-[12.5px]"
                        />
                        <span>p</span>
                      </div>

                      <label
                        className="flex items-center gap-1.5 text-[12px] cursor-pointer ml-1"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <input
                          type="checkbox"
                          checked={tier.isTargetMet}
                          onChange={(e) => updateTier(idx, { isTargetMet: e.target.checked })}
                        />
                        Đạt mục tiêu
                      </label>

                      <button
                        type="button"
                        onClick={() => removeTier(idx)}
                        disabled={draft.tiers.length <= 1}
                        className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer disabled:opacity-30 ml-auto"
                        title="Xóa mốc này"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <label
                  className="flex items-center gap-2 text-[12.5px] cursor-pointer"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <input
                    type="checkbox"
                    checked={draft.isActiveOverride}
                    onChange={(e) => setDraft({ ...draft, isActiveOverride: e.target.checked })}
                  />
                  Áp dụng ngay cho hôm nay
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className="h-8 px-3 rounded-md ax-btn-ghost text-[12.5px] cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-8 px-4 rounded-md ax-btn-primary text-[12.5px] cursor-pointer"
                  >
                    {saving ? "Đang lưu…" : "Lưu thay đổi"}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              <div
                className="px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-[12px] ax-surface"
                style={{ color: "var(--text-secondary)" }}
              >
                <ShieldCheck size={14.5} style={{ color: "var(--success)" }} className="shrink-0" />
                <span>
                  Thay đổi mốc mục tiêu chỉ áp dụng từ hôm nay. Kết quả các ngày trước luôn được khóa cố định.
                </span>
              </div>

              <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                {standards.map((std) => {
                  const isActive = std.id === activeStdId;
                  return (
                    <div key={std.id} className="py-4 first:pt-0 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <h3 className="text-[14.5px] font-semibold">{std.name}</h3>
                          {isActive && (
                            <span
                              className="text-[11px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                              style={{
                                background: "var(--accent-soft)",
                                color: "var(--accent)",
                                border: "1px solid var(--accent-border)",
                              }}
                            >
                              <Sparkles size={10.5} /> Đang dùng
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => handleActivate(std)}
                              className="ax-btn-subtle h-7.5 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
                            >
                              <Check size={12.5} /> Áp dụng
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDraft(standardToDraft(std))}
                            className="ax-btn-ghost h-7.5 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil size={12.5} /> Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(std)}
                            className="ax-btn-ghost w-7.5 h-7.5 rounded-md flex items-center justify-center cursor-pointer"
                            title="Nhân bản"
                          >
                            <Copy size={12.5} />
                          </button>
                          {standards.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDelete(std)}
                              className="ax-btn-ghost w-7.5 h-7.5 rounded-md flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                              title="Xóa"
                            >
                              <Trash2 size={12.5} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                        {std.tiers.map((tier, idx) => {
                          const nextTier = std.tiers[idx + 1];
                          const rangeLabel =
                            idx === 0 && nextTier
                              ? `Dưới ${formatMinutesCompact(nextTier.minMinutes)}`
                              : `Từ ${formatMinutesCompact(tier.minMinutes)}`;
                          return (
                            <div
                              key={tier.id}
                              className="px-3 py-2 rounded-xl flex flex-col gap-0.5 ax-surface"
                              style={{ borderTop: `2.5px solid ${tier.color}` }}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[12px] font-medium truncate">
                                  {tier.name}
                                </span>
                                {tier.isTargetMet && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ background: "var(--success)" }}
                                    title="Đạt mục tiêu ngày"
                                  />
                                )}
                              </div>
                              <span
                                className="text-[11px] font-mono-num"
                                style={{ color: "var(--text-tertiary)" }}
                              >
                                {rangeLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

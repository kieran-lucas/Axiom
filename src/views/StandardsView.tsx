import React, { useEffect, useState } from "react";
import {
  Plus,
  Check,
  Pencil,
  Copy,
  Trash2,
  ShieldCheck,
  Calendar,
  X,
  Sparkles,
} from "lucide-react";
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
  dailyRestTargetMinutes: string;
  minQualityForTopTier: string;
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
    dailyRestTargetMinutes: s.dailyRestTargetMinutes ? String(s.dailyRestTargetMinutes) : "",
    minQualityForTopTier: s.minQualityForTopTier ? String(s.minQualityForTopTier) : "",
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
    isActiveOverride: false,
    dailyRestTargetMinutes: "60",
    minQualityForTopTier: "",
    tiers: [
      { id: null, name: "Dưới mục tiêu", hours: "0", minutes: "0", color: "#94A8BE", isTargetMet: false },
      { id: null, name: "Tạm chấp nhận", hours: "4", minutes: "0", color: "#7DD3FC", isTargetMet: true },
      { id: null, name: "Ổn", hours: "6", minutes: "0", color: "#38BDF8", isTargetMet: true },
      { id: null, name: "Tốt", hours: "8", minutes: "0", color: "#0EA5E9", isTargetMet: true },
      { id: null, name: "Rất tốt", hours: "10", minutes: "0", color: "#0284C7", isTargetMet: true },
    ],
  };
}

export const StandardsView: React.FC = React.memo(() => {
  const { standards, dashboard } = useAppData();
  const { notify } = useUiShell();
  const [draft, setDraft] = useState<StandardDraft | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setDraft(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft]);

  const activeStdId = dashboard?.activeStandard?.id;

  const handleActivate = async (s: EvaluationStandard) => {
    try {
      await api.setActiveStandard(s.id);
      notify(`Đã chuyển sang bộ tiêu chuẩn "${s.name}"`, "accent");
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
      notify(`Đã xóa bộ tiêu chuẩn "${s.name}"`);
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) {
      notify("Vui lòng nhập tên bộ tiêu chuẩn", "error");
      return;
    }
    if (draft.tiers.length === 0) {
      notify("Cần ít nhất 1 mức đánh giá", "error");
      return;
    }
    setSaving(true);
    try {
      const tiers = draft.tiers.map((t) => ({
        id: t.id,
        name: t.name.trim() || "Mức",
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
        dailyRestTargetMinutes: draft.dailyRestTargetMinutes.trim()
          ? Math.max(0, Math.round(Number(draft.dailyRestTargetMinutes)))
          : null,
        minQualityForTopTier: draft.minQualityForTopTier.trim()
          ? Math.min(5, Math.max(1, Math.round(Number(draft.minQualityForTopTier))))
          : null,
        tiers,
      });
      setDraft(null);
      notify("Đã lưu bộ tiêu chuẩn đánh giá", "accent");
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
          name: `Mức ${draft.tiers.length + 1}`,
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
      className="h-full overflow-y-auto"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      <div className="max-w-[1200px] mx-auto px-8 xl:px-10 py-6 flex flex-col gap-6">
        {/* Header */}
        <div
          className="pb-5 border-b flex items-end justify-between gap-4"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
              Tiêu chuẩn đánh giá theo giai đoạn
            </h1>
            <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
              Xây dựng các thang đánh giá cá nhân độc lập cho học kỳ, ôn thi nước rút, nghiên cứu hoặc luyện thi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDraft(emptyDraft())}
            className="ax-btn-primary h-9 px-4 rounded-lg text-[13px] flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus size={14} /> Tạo bộ tiêu chuẩn
          </button>
        </div>

        {/* Historical immutability reassurance strip */}
        <div
          className="px-4 py-3 rounded-xl flex items-center gap-3 text-[12.5px] ax-surface"
          style={{ color: "var(--text-secondary)" }}
        >
          <ShieldCheck size={15} style={{ color: "var(--success)" }} className="shrink-0" />
          <span>
            Mọi thay đổi tiêu chuẩn chỉ áp dụng từ hôm nay trở đi. Dữ liệu các ngày quá khứ luôn được khóa bản chụp tiêu chuẩn tại thời điểm đó để không sai lệch lịch sử.
          </span>
        </div>

        {/* Editor Drawer / Inline Form */}
        {draft && (
          <form
            onSubmit={handleSave}
            className="rounded-2xl p-6 animate-axiom-in flex flex-col gap-5 ax-surface"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">
                {draft.id ? "Chỉnh sửa bộ tiêu chuẩn" : "Tạo bộ tiêu chuẩn mới"}
              </h2>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  Tên giai đoạn / bộ tiêu chuẩn *
                </span>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="VD: Ôn thi nước rút, Luyện Olympic, Nghiên cứu…"
                  className="ax-input h-9 px-3 text-[13px]"
                  required
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  Mô tả ngắn (tùy chọn)
                </span>
                <input
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Bối cảnh hoặc mục tiêu của giai đoạn này"
                  className="ax-input h-9 px-3 text-[13px]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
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
                <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                  Đến ngày (tùy chọn)
                </span>
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                  className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                  Mục tiêu nghỉ/ngày (phút)
                </span>
                <input
                  type="number"
                  min="0"
                  value={draft.dailyRestTargetMinutes}
                  onChange={(e) => setDraft({ ...draft, dailyRestTargetMinutes: e.target.value })}
                  placeholder="60"
                  className="ax-input h-9 px-2.5 text-[12.5px] font-mono-num"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                  Chất lượng tối thiểu mức cao nhất
                </span>
                <select
                  value={draft.minQualityForTopTier}
                  onChange={(e) => setDraft({ ...draft, minQualityForTopTier: e.target.value })}
                  className="ax-input h-9 px-2.5 text-[12.5px]"
                >
                  <option value="">Không yêu cầu thêm</option>
                  <option value="3">Tối thiểu 3 / 5</option>
                  <option value="4">Tối thiểu 4 / 5</option>
                  <option value="5">Tối thiểu 5 / 5</option>
                </select>
              </label>
            </div>

            {/* Tiers table */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium">Các mức đánh giá & ngưỡng thời gian</span>
                <button
                  type="button"
                  onClick={addTier}
                  className="ax-btn-subtle h-7 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12.5} /> Thêm mức
                </button>
              </div>

              <div className="divide-y rounded-lg border overflow-hidden" style={{ borderColor: "var(--border-hairline)" }}>
                {draft.tiers.map((tier, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 flex flex-wrap items-center gap-2.5"
                    style={{ background: "var(--bg-canvas)" }}
                  >
                    {/* Color swatch cycle */}
                    <input
                      type="color"
                      value={tier.color}
                      onChange={(e) => updateTier(idx, { color: e.target.value })}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                      title="Chọn màu đại diện"
                    />
                    <input
                      value={tier.name}
                      onChange={(e) => updateTier(idx, { name: e.target.value })}
                      placeholder="Tên mức"
                      className="ax-input h-8 px-2.5 text-[12.5px] flex-1 min-w-[140px]"
                    />
                    <div className="flex items-center gap-1 text-[12px]" style={{ color: "var(--text-secondary)" }}>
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

                    <label className="flex items-center gap-1.5 text-[12px] cursor-pointer ml-1" style={{ color: "var(--text-secondary)" }}>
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
                      title="Xóa mức này"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="flex items-center gap-4 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.isActiveOverride}
                    onChange={(e) => setDraft({ ...draft, isActiveOverride: e.target.checked })}
                  />
                  Áp dụng ngay cho hiện tại
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.isDefault}
                    onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })}
                  />
                  Đặt làm mặc định
                </label>
              </div>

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
                  {saving ? "Đang lưu…" : "Lưu bộ tiêu chuẩn"}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Standards List (Clean editorial rows, not noisy boxed grid) */}
        <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
          {standards.map((std) => {
            const isActive = std.id === activeStdId;
            return (
              <div key={std.id} className="py-5 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-[15px] font-semibold">{std.name}</h3>
                      {isActive && (
                        <span
                          className="text-[11px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                          style={{
                            background: "var(--accent-soft)",
                            color: "var(--accent)",
                            border: "1px solid var(--accent-border)",
                          }}
                        >
                          <Sparkles size={11} /> Đang áp dụng hôm nay
                        </span>
                      )}
                      {std.isDefault && (
                        <span
                          className="text-[11px] px-2 py-0.5 rounded-full"
                          style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}
                        >
                          Mặc định
                        </span>
                      )}
                      {(std.startDate || std.endDate) && (
                        <span
                          className="text-[11.5px] font-mono-num inline-flex items-center gap-1"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          <Calendar size={11.5} />
                          {std.startDate ?? "…"} → {std.endDate ?? "…"}
                        </span>
                      )}
                    </div>
                    {std.description && (
                      <p className="text-[12.5px] mt-1" style={{ color: "var(--text-secondary)" }}>
                        {std.description}
                      </p>
                    )}
                    <div className="flex items-center gap-3 mt-1.5 text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                      {std.dailyRestTargetMinutes ? (
                        <span>Nghỉ gợi ý: {formatMinutesCompact(std.dailyRestTargetMinutes)}/ngày</span>
                      ) : null}
                      {std.minQualityForTopTier ? (
                        <span>Điều kiện mức cao nhất: chất lượng ≥ {std.minQualityForTopTier}/5</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => handleActivate(std)}
                        className="ax-btn-subtle h-8 px-3 rounded-md text-[12px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check size={13} /> Áp dụng ngay
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDraft(standardToDraft(std))}
                      className="ax-btn-ghost h-8 px-2.5 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil size={13} /> Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(std)}
                      className="ax-btn-ghost w-8 h-8 rounded-md flex items-center justify-center cursor-pointer"
                      title="Nhân bản bộ tiêu chuẩn"
                    >
                      <Copy size={13} />
                    </button>
                    {standards.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDelete(std)}
                        className="ax-btn-ghost w-8 h-8 rounded-md flex items-center justify-center cursor-pointer hover:text-[var(--danger)]"
                        title="Xóa bộ tiêu chuẩn"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Continuous proportional tier spectrum ribbon */}
                <div className="h-[5px] w-full rounded-full overflow-hidden flex gap-[2px]">
                  {std.tiers.map((tier, idx) => {
                    const nextMin = std.tiers[idx + 1]?.minMinutes;
                    const maxMin = Math.max(std.tiers[std.tiers.length - 1]?.minMinutes ?? 480, 60);
                    const span = nextMin ? Math.max(60, nextMin - tier.minMinutes) : Math.max(60, maxMin * 0.18);
                    return (
                      <div
                        key={tier.id}
                        className="h-full rounded-full"
                        style={{
                          flexGrow: span,
                          background: tier.color,
                          opacity: isActive ? 0.95 : 0.72,
                        }}
                      />
                    );
                  })}
                </div>

                {/* Tier spectrum cards */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                  {std.tiers.map((tier, idx) => {
                    const nextTier = std.tiers[idx + 1];
                    const rangeLabel =
                      idx === 0 && nextTier
                        ? `Dưới ${formatMinutesCompact(nextTier.minMinutes)}`
                        : `Từ ${formatMinutesCompact(tier.minMinutes)}`;
                    return (
                      <div
                        key={tier.id}
                        className="px-3 py-2.5 rounded-xl flex flex-col gap-0.5 ax-surface"
                        style={{
                          borderTop: `2.5px solid ${tier.color}`,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[12.5px] font-medium truncate">{tier.name}</span>
                          {tier.isTargetMet && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: "var(--success)" }}
                              title="Được tính là đạt mục tiêu ngày"
                            />
                          )}
                        </div>
                        <span className="text-[11.5px] font-mono-num" style={{ color: "var(--text-tertiary)" }}>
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
      </div>
    </div>
  );
});

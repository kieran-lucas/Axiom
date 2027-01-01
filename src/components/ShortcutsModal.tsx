import React, { useEffect } from "react";
import { X, Keyboard } from "lucide-react";
import { useAppData } from "@/context/AxiomContext";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = React.memo(({ open, onClose }) => {
  const { settings } = useAppData();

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

  const inApp = [
    ["Ctrl K", "Mở bảng lệnh nhanh (Command Palette)"],
    ["Space", "Bắt đầu / Tạm dừng / Tiếp tục bộ đếm"],
    ["F11", "Bật / Tắt chế độ toàn màn hình (Immersive)"],
    ["Z", "Bật / Tắt chế độ tập trung tối giản (Zen Focus)"],
    ["N", "Thêm nhanh nhiệm vụ mới"],
    ["[ / ] / T", "Lùi / tiến ngày (tuần) & về Hôm nay trong Kế hoạch"],
    ["Alt 1 – 4", "Chuyển Hôm nay / Kế hoạch / Phân tích / Tiêu chuẩn"],
    ["Alt ,", "Mở Cài đặt hệ thống"],
    ["?", "Hiện / Ẩn bảng phím tắt này"],
  ];

  const globalKeys = [
    [settings.hotkeyToggle, "Bắt đầu / Tạm dừng học (toàn Windows)"],
    [settings.hotkeyStop, "Kết thúc & lưu phiên học"],
    [settings.hotkeyMini, "Bật / Tắt cửa sổ Mini nổi"],
    [settings.hotkeyShow, "Hiện / Ẩn cửa sổ Axiom"],
  ];

  const smartSyntax = [
    ["#Toán", "Tự gắn môn học khớp tên"],
    ["!cao / !khẩn", "Đặt mức ưu tiên (P3 / P4)"],
    ["~90p / ~1.5g", "Ước lượng thời lượng thực hiện"],
    ["@mai / @t6 / @25/05", "Lên lịch ngày thực hiện"],
    ["+hằngngày / +hằngtuần", "Thiết lập lặp lại tự động"],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.52)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] rounded-2xl overflow-hidden animate-axiom-in ax-glass"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Phím tắt & Cú pháp nhập nhanh"
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <h2 className="text-[14.5px] font-semibold flex items-center gap-2">
            <Keyboard size={15} style={{ color: "var(--accent)" }} />
            Phím tắt & Cú pháp nhập nhanh
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md ax-btn-ghost flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col gap-2">
            <div
              className="text-[11px] uppercase tracking-[0.07em] font-medium mb-1"
              style={{ color: "var(--text-tertiary)" }}
            >
              Trong ứng dụng
            </div>
            {inApp.map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span style={{ color: "var(--text-secondary)" }}>{desc}</span>
                <span className="ax-kbd shrink-0">{k}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <div
                className="text-[11px] uppercase tracking-[0.07em] font-medium mb-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                Toàn hệ thống Windows
              </div>
              {globalKeys.map(([k, desc]) => (
                <div key={desc} className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span style={{ color: "var(--text-secondary)" }}>{desc}</span>
                  <span className="ax-kbd shrink-0">{k || "—"}</span>
                </div>
              ))}
            </div>

            <div
              className="flex flex-col gap-2 pt-3 border-t"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div
                className="text-[11px] uppercase tracking-[0.07em] font-medium mb-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                Nhập nhanh nhiệm vụ thông minh
              </div>
              {smartSyntax.map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between gap-2 text-[12px]">
                  <span style={{ color: "var(--text-secondary)" }}>{desc}</span>
                  <span className="font-mono-num text-[11px]" style={{ color: "var(--accent)" }}>
                    {k}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

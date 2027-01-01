import React, { useCallback, useEffect, useState } from "react";
import { save as saveDialog, open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  HardDrive,
  Download,
  Upload,
  FileSpreadsheet,
  Shield,
  Keyboard,
  Monitor,
  Coffee,
  Activity,
  RotateCcw,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import { formatBytes, formatTimeHM, toLocalISO } from "@/lib/format";
import type { AppSettings, StorageInfo, SystemLogEntry } from "@/types/axiom";

export const SettingsView: React.FC<{ isActive?: boolean }> = React.memo(({ isActive = true }) => {
  const { settings, subjects, updateSettings, refreshAll } = useAppData();
  const { notify } = useUiShell();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [logs, setLogs] = useState<SystemLogEntry[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const loadDiagnostics = useCallback(async () => {
    try {
      const [info, logRows] = await Promise.all([
        api.getStorageInfo(),
        api.listSystemLogs(40),
      ]);
      setStorage(info);
      setLogs(logRows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (isActive) {
      loadDiagnostics();
    }
  }, [isActive, loadDiagnostics]);

  const persistPatch = async (patch: Partial<AppSettings>, message?: string) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    try {
      const warnings = await updateSettings(next);
      if (warnings.length === 0 && message) {
        notify(message, "accent");
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleSaveHotkeys = async () => {
    try {
      const warnings = await updateSettings(draft);
      if (warnings.length === 0) {
        notify("Đã cập nhật phím tắt toàn hệ thống", "accent");
      }
    } catch (err) {
      notify(String(err), "error");
    }
  };

  const handleResetHotkeys = async () => {
    await persistPatch(
      {
        hotkeyToggle: "Ctrl+Alt+Space",
        hotkeyStop: "Ctrl+Alt+S",
        hotkeyMini: "Ctrl+Alt+M",
        hotkeyShow: "Ctrl+Alt+A",
      },
      "Đã khôi phục phím tắt mặc định"
    );
  };

  const handleQuickBackup = async () => {
    setBusy(true);
    try {
      const path = await api.createQuickBackup();
      await loadDiagnostics();
      notify(`Đã sao lưu nhanh: ${path.split(/[\\/]/).pop()}`, "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const chosen = await saveDialog({
        title: "Xuất bản sao lưu dữ liệu Axiom",
        defaultPath: `axiom-backup-${toLocalISO(new Date())}.json`,
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (!chosen) return;
      setBusy(true);
      await api.exportBackupToPath(chosen);
      await loadDiagnostics();
      notify("Đã xuất bản sao lưu JSON thành công", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreJson = async () => {
    try {
      const chosen = await openDialog({
        title: "Chọn tệp sao lưu Axiom (.json) để khôi phục",
        multiple: false,
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (!chosen || Array.isArray(chosen)) return;
      setBusy(true);
      await api.restoreBackupFromPath(chosen);
      await refreshAll();
      await loadDiagnostics();
      notify("Đã khôi phục dữ liệu thành công (đã tạo bản sao lưu an toàn trước đó)", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const chosen = await saveDialog({
        title: "Xuất lịch sử phiên học (CSV)",
        defaultPath: `axiom-sessions-${toLocalISO(new Date())}.csv`,
        filters: [{ name: "CSV Spreadsheet", extensions: ["csv"] }],
      });
      if (!chosen) return;
      setBusy(true);
      await api.exportSessionsCsvToPath(chosen);
      await loadDiagnostics();
      notify("Đã xuất lịch sử phiên học CSV", "accent");
    } catch (err) {
      notify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const activeSubjects = subjects.filter((s) => !s.archived);

  return (
    <div
      className="h-full overflow-y-auto"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      <div className="max-w-[940px] mx-auto px-8 xl:px-10 py-6 flex flex-col gap-8 pb-12">
        <div className="pb-5 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em]">Cài đặt hệ thống</h1>
          <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Tùy chỉnh chạy nền Windows, phím tắt toàn hệ thống, sao lưu dữ liệu và chẩn đoán.
          </p>
        </div>

        {/* 1. Appearance & Timer Preferences */}
        <section className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
            <Monitor size={14.5} style={{ color: "var(--text-tertiary)" }} />
            Giao diện & Hiển thị
          </h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px]">Chế độ màu sắc</div>
              <div className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                Dark mode và Light mode được tinh chỉnh tương đương nhau
              </div>
            </div>
            <div
              className="p-0.5 rounded-lg flex items-center gap-0.5"
              style={{ background: "var(--bg-surface)", border: "1px solid var(--border-hairline)" }}
            >
              {(
                [
                  ["dark", "Tối"],
                  ["light", "Sáng"],
                  ["system", "Hệ thống"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    playUiSound("tap");
                    persistPatch({ theme: val });
                  }}
                  className="ax-segment-btn h-7 px-3 rounded-md text-[12px] cursor-pointer"
                  style={{
                    background: draft.theme === val ? "var(--bg-active)" : "transparent",
                    color: draft.theme === val ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px]">Đồng hồ trung tâm trên Dashboard</div>
              <div className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                Có thể nhấp trực tiếp vào đồng hồ để hoán đổi nhanh bất kỳ lúc nào
              </div>
            </div>
            <select
              value={draft.heroClockMode}
              onChange={(e) =>
                persistPatch({ heroClockMode: e.target.value as "today" | "session" })
              }
              className="ax-input h-8 px-2.5 text-[12.5px]"
            >
              <option value="today">Ưu tiên Tổng hôm nay</option>
              <option value="session">Ưu tiên Phiên hiện tại</option>
            </select>
          </div>

          <ToggleRow
            title="Âm thanh phản hồi tương tác (tinh thể nước)"
            subtitle="Âm chạm êm dịu khi bấm nút, hoàn thành nhiệm vụ và bắt đầu/kết thúc phiên học."
            checked={draft.soundEffectsEnabled ?? true}
            onChange={(v) => persistPatch({ soundEffectsEnabled: v })}
          />

          <ToggleRow
            title="Song Long Đại Chiến (Thủy Long xanh lam & Bích Long xanh lục)"
            subtitle="Hai con rồng phương Đông giao chiến liên tục trên bầu trời giao diện (tự nghỉ khi bật chế độ Zen Z; không cản thao tác chuột)."
            checked={draft.dragonCompanionEnabled ?? true}
            onChange={(v) =>
              persistPatch(
                { dragonCompanionEnabled: v },
                v ? "Đã triệu hồi Song Long Đại Chiến" : "Đã cho Song Long nghỉ ngơi"
              )
            }
          />

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px]">Môn học mặc định khi bấm nhanh</div>
              <div className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                Áp dụng khi kích hoạt bộ đếm qua phím tắt hoặc khay hệ thống
              </div>
            </div>
            <select
              value={draft.defaultSubjectId ?? ""}
              onChange={(e) =>
                persistPatch({ defaultSubjectId: e.target.value || null })
              }
              className="ax-input h-8 px-2.5 text-[12.5px] min-w-[180px]"
            >
              <option value="">Không chọn sẵn</option>
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* 2. Windows Background & Tray */}
        <section className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
            <Shield size={14.5} style={{ color: "var(--text-tertiary)" }} />
            Chạy nền & Tích hợp Windows
          </h2>

          <ToggleRow
            title="Ẩn xuống khay hệ thống khi đóng cửa sổ chính"
            subtitle="Bộ đếm thời gian vẫn chạy chính xác ở nền với mức tiêu thụ RAM/CPU tối thiểu."
            checked={draft.minimizeToTray}
            onChange={(v) => persistPatch({ minimizeToTray: v })}
          />
          <ToggleRow
            title="Khởi động cùng Windows"
            subtitle="Tự động sẵn sàng ngay khi mở máy tính."
            checked={draft.autostartEnabled}
            onChange={(v) =>
              persistPatch({ autostartEnabled: v }, v ? "Đã bật khởi động cùng Windows" : "Đã tắt khởi động cùng Windows")
            }
          />
          {draft.autostartEnabled && (
            <ToggleRow
              title="Khởi động thu nhỏ vào khay hệ thống"
              subtitle="Không bật cửa sổ chính làm gián đoạn lúc đăng nhập Windows."
              checked={draft.autostartMinimized}
              onChange={(v) => persistPatch({ autostartMinimized: v })}
            />
          )}
          <ToggleRow
            title="Tự mở cửa sổ Mini nổi khi bắt đầu học"
            subtitle="Hiển thị thanh đồng hồ nhỏ luôn nổi trên các ứng dụng khác."
            checked={draft.openMiniOnStart}
            onChange={(v) => persistPatch({ openMiniOnStart: v })}
          />
        </section>

        {/* 3. Global Shortcuts */}
        <section className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="flex items-center justify-between">
            <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
              <Keyboard size={14.5} style={{ color: "var(--text-tertiary)" }} />
              Phím tắt toàn hệ thống
            </h2>
            <button
              type="button"
              onClick={handleResetHotkeys}
              className="ax-btn-ghost h-7 px-2 rounded-md text-[12px] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} /> Mặc định
            </button>
          </div>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Hoạt động ở mọi ứng dụng Windows kể cả khi Axiom đang ẩn dưới khay hệ thống. Định dạng: VD{" "}
            <code className="font-mono-num">Ctrl+Alt+Space</code>, <code className="font-mono-num">Ctrl+Shift+F9</code>.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Bắt đầu / Tạm dừng / Tiếp tục
              </span>
              <input
                value={draft.hotkeyToggle}
                onChange={(e) => setDraft({ ...draft, hotkeyToggle: e.target.value })}
                className="ax-input h-8 px-2.5 font-mono-num text-[12.5px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Kết thúc & lưu phiên học
              </span>
              <input
                value={draft.hotkeyStop}
                onChange={(e) => setDraft({ ...draft, hotkeyStop: e.target.value })}
                className="ax-input h-8 px-2.5 font-mono-num text-[12.5px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Bật / Tắt cửa sổ Mini nổi
              </span>
              <input
                value={draft.hotkeyMini}
                onChange={(e) => setDraft({ ...draft, hotkeyMini: e.target.value })}
                className="ax-input h-8 px-2.5 font-mono-num text-[12.5px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                Hiện / Ẩn cửa sổ Axiom
              </span>
              <input
                value={draft.hotkeyShow}
                onChange={(e) => setDraft({ ...draft, hotkeyShow: e.target.value })}
                className="ax-input h-8 px-2.5 font-mono-num text-[12.5px]"
              />
            </label>
          </div>
          <div>
            <button
              type="button"
              onClick={handleSaveHotkeys}
              className="ax-btn-subtle h-8 px-3.5 rounded-md text-[12.5px] cursor-pointer"
            >
              Áp dụng phím tắt
            </button>
          </div>
        </section>

        {/* 4. Non-destructive Idle Detection */}
        <section className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
            <Coffee size={14.5} style={{ color: "var(--text-tertiary)" }} />
            Phát hiện thời gian không thao tác (Tùy chọn)
          </h2>

          <ToggleRow
            title="Nhắc kiểm tra khi không dùng chuột/bàn phím trong thời gian dài"
            subtitle="Axiom KHÔNG BAO GIỜ tự ý cắt hay loại bỏ thời gian học. Nếu bạn đang đọc sách giáo trình hoặc làm bài trên giấy, chỉ cần bấm 'Giữ nguyên'."
            checked={draft.idleDetectionEnabled}
            onChange={(v) => persistPatch({ idleDetectionEnabled: v })}
          />

          {draft.idleDetectionEnabled && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                Ngưỡng thời gian không thao tác
              </span>
              <select
                value={draft.idleThresholdMinutes}
                onChange={(e) =>
                  persistPatch({ idleThresholdMinutes: Number(e.target.value) })
                }
                className="ax-input h-8 px-2.5 font-mono-num text-[12.5px]"
              >
                {[10, 15, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} phút
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {/* 5. Local-First Data, Backup & Export */}
        <section className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--border-hairline)" }}>
          <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
            <HardDrive size={14.5} style={{ color: "var(--text-tertiary)" }} />
            Dữ liệu cục bộ, Sao lưu & Xuất tệp
          </h2>

          {storage && (
            <div className="p-4 rounded-xl text-[12.5px] flex flex-col gap-1.5 ax-surface">
              <div className="flex justify-between gap-4">
                <span style={{ color: "var(--text-tertiary)" }}>Cơ sở dữ liệu SQLite (WAL)</span>
                <span className="font-mono-num truncate max-w-[440px]" title={storage.dbPath}>
                  {storage.dbPath}
                </span>
              </div>
              <div className="flex flex-wrap gap-5 mt-1 font-mono-num text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                <span>Dung lượng: {formatBytes(storage.dbSizeBytes)}</span>
                <span>Phiên học: {storage.sessionCount}</span>
                <span>Nhiệm vụ: {storage.taskCount}</span>
                <span>Bản sao lưu tự động: {storage.backupCount}</span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickBackup}
              className="ax-btn-subtle h-8 px-3 rounded-md text-[12.5px] flex items-center gap-1.5 cursor-pointer"
            >
              <Shield size={13} /> Sao lưu nhanh
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExportJson}
              className="ax-btn-subtle h-8 px-3 rounded-md text-[12.5px] flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={13} /> Xuất JSON
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRestoreJson}
              className="ax-btn-subtle h-8 px-3 rounded-md text-[12.5px] flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={13} /> Khôi phục JSON
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExportCsv}
              className="ax-btn-subtle h-8 px-3 rounded-md text-[12.5px] flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet size={13} /> Xuất phiên học CSV
            </button>
          </div>
        </section>

        {/* 6. System Health & Recovery Log */}
        <section className="flex flex-col gap-3">
          <h2 className="text-[13.5px] font-semibold flex items-center gap-2">
            <Activity size={14.5} style={{ color: "var(--text-tertiary)" }} />
            Nhật ký hệ thống & khôi phục gần đây
          </h2>

          {logs.length === 0 ? (
            <div className="text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
              Chưa có sự kiện hệ thống nào được ghi nhận.
            </div>
          ) : (
            <div className="rounded-xl divide-y max-h-[240px] overflow-y-auto ax-surface">
              {logs.map((entry) => {
                const d = new Date(entry.tsMs);
                const dateStr = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${formatTimeHM(entry.tsMs)}`;
                return (
                  <div key={entry.id} className="px-3.5 py-2 flex items-start justify-between gap-3 text-[12px]">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="font-mono-num text-[11px] px-1.5 py-0.5 rounded shrink-0"
                        style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}
                      >
                        {entry.kind}
                      </span>
                      <span style={{ color: "var(--text-secondary)" }}>{entry.detail}</span>
                    </div>
                    <span className="font-mono-num text-[11px] shrink-0" style={{ color: "var(--text-tertiary)" }}>
                      {dateStr}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
});

interface ToggleRowProps {
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ title, subtitle, checked, onChange }) => (
  <div className="flex items-start justify-between gap-6">
    <div>
      <div className="text-[13px]">{title}</div>
      <div className="text-[12px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
        {subtitle}
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        playUiSound("tap");
        onChange(!checked);
      }}
      className="relative w-10 h-5.5 rounded-full transition-colors duration-150 shrink-0 mt-0.5 cursor-pointer active:scale-95"
      style={{
        background: checked ? "var(--accent)" : "var(--bg-active)",
        boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.25)",
        border: `1px solid ${checked ? "var(--accent-border)" : "var(--border-subtle)"}`,
      }}
    >
      <span
        className="block w-4 h-4 rounded-full bg-white"
        style={{
          transform: checked ? "translate3d(20px, 0, 0)" : "translate3d(2px, 0, 0)",
          transition: "transform 200ms var(--ease-spring)",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.32)",
        }}
      />
    </button>
  </div>
);

export function formatClockHMS(ms: number): { h: string; m: string; s: string; full: string } {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const h = String(hours).padStart(2, "0");
  const m = String(mins).padStart(2, "0");
  const s = String(secs).padStart(2, "0");
  return { h, m, s, full: `${h}:${m}:${s}` };
}

export function formatDurationCompact(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h === 0 && m === 0) {
    return s > 0 ? `${s} giây` : "0p";
  }
  if (h === 0 && m < 10 && s > 0) return `${m}p ${s}s`;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g ${m}p`;
}

export function formatMinutesCompact(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g ${m}p`;
}

export function formatHoursDecimal(ms: number): string {
  const h = Math.max(0, ms) / 3_600_000;
  return h >= 10 ? `${h.toFixed(1)}g` : `${h.toFixed(2).replace(/\.00$/, "")}g`;
}

export function formatTimeHM(utcMs: number): string {
  const d = new Date(utcMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatMinuteOfDay(min: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function todayISO(): string {
  const d = new Date();
  return toLocalISO(d);
}

export function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function shiftDateISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return toLocalISO(dt);
}

export function mondayOfWeekISO(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diff);
  return toLocalISO(dt);
}

export function formatDateVietnamese(iso: string, style: "full" | "short" | "weekday" = "short"): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  const weekdays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const fullWeekdays = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  if (style === "weekday") return weekdays[dt.getDay()];
  if (style === "short") return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
  return `${fullWeekdays[dt.getDay()]}, ${d} thg ${m}, ${y}`;
}

export function daysUntilISO(targetIso: string, fromIso = todayISO()): number {
  const [ty, tm, td] = targetIso.split("-").map(Number);
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const t = new Date(ty, tm - 1, td).getTime();
  const f = new Date(fy, fm - 1, fd).getTime();
  return Math.round((t - f) / 86_400_000);
}

export function endReasonLabel(reason: string): string {
  switch (reason) {
    case "user_stop":
      return "Tự kết thúc";
    case "system_sleep":
      return "Máy ngủ";
    case "system_shutdown":
      return "Tắt máy";
    case "crash_recovered":
      return "Đã khôi phục";
    case "manual":
      return "Ghi thủ công";
    default:
      return reason;
  }
}

export function priorityMeta(p: number): { label: string; color: string } {
  switch (p) {
    case 4:
      return { label: "Khẩn cấp", color: "#E11D48" };
    case 3:
      return { label: "Cao", color: "#0284C7" };
    case 2:
      return { label: "Trung bình", color: "#38BDF8" };
    default:
      return { label: "Thấp", color: "#7E98B3" };
  }
}

export function recurrenceLabel(rec: string): string {
  switch (rec) {
    case "daily":
      return "Hằng ngày";
    case "weekdays":
      return "T2–T6";
    case "weekly":
      return "Hằng tuần";
    case "monthly":
      return "Hằng tháng";
    default:
      return "Không lặp";
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MINERAL_PALETTE = [
  "#38BDF8", // Thủy Lam (Sky Water)
  "#0EA5E9", // Hải Lam (Cerulean Wave)
  "#0284C7", // Thâm Thủy (Deep Sapphire)
  "#22D3EE", // Băng Thanh (Crystal Cyan)
  "#2DD4BF", // Hà Vụ (Mist Teal)
  "#60A5FA", // Thiên Thanh (Glacial Sky)
  "#818CF8", // Tử Đằng (Wisteria Indigo)
  "#A78BFA", // Mộng Lam (Soft Wisteria)
  "#94A8BE", // Sương Bạc (Cool Mist Slate)
];

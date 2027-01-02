import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Plus,
  Pencil,
  AlertCircle,
  Coffee,
  X,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Target,
  Flame,
  SlidersHorizontal,
  Check,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { useLiveClock } from "@/hooks/useLiveClock";
import { useSmoothWheel } from "@/hooks/useSmoothWheel";
import { playUiSound } from "@/lib/aaaFx";
import {
  endReasonLabel,
  formatClockHMS,
  formatDateVietnamese,
  formatDurationCompact,
  formatMinutesCompact,
  formatTimeHM,
  shiftDateISO,
  todayISO,
} from "@/lib/format";
import { ChronoDigits } from "@/components/ChronoDigits";
import { FlowingWaterCanvas } from "@/components/FlowingWaterCanvas";
import { SessionEditModal } from "@/components/SessionEditModal";
import { DayInspectorDrawer, prefetchDayDetail } from "@/components/DayInspectorDrawer";
import type {
  AnalyticsReport,
  DailyAnalyticsPoint,
  EvaluationTier,
  StudySession,
} from "@/types/axiom";

type StatsRange = 7 | 14 | 30;

// In-memory LRU report cache -> 0ms instant switching between 7/14/30 days & periods
const reportCache = new Map<string, AnalyticsReport>();
function cacheReport(key: string, val: AnalyticsReport) {
  if (reportCache.size >= 16) {
    const firstKey = reportCache.keys().next().value;
    if (firstKey !== undefined) reportCache.delete(firstKey);
  }
  reportCache.set(key, val);
}

// ============================================================================
// ISOLATED INTERACTIVE BAR CHART (Hovering bars never re-renders KPIs or lists!)
// ============================================================================
interface DailyBarChartProps {
  dailyPoints: DailyAnalyticsPoint[];
  todayDate: string;
  dataVersion: number;
  showMilestoneLines: boolean;
  topTierMinutes: number;
  visibleMilestoneTiers: EvaluationTier[];
  onInspectDate: (date: string) => void;
}

const DailyBarChart: React.FC<DailyBarChartProps> = React.memo(
  ({
    dailyPoints,
    todayDate,
    dataVersion,
    showMilestoneLines,
    topTierMinutes,
    visibleMilestoneTiers,
    onInspectDate,
  }) => {
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

    const chartW = 960;
    const chartH = 246;
    const padL = 42;
    const padR = 54;
    const padT = 18;
    const padB = 28;
    const innerW = chartW - padL - padR;
    const innerH = chartH - padT - padB;

    const { yMaxHours, yMaxMs, avgPoints, avgSmoothPath } = useMemo(() => {
      const maxBarMs = Math.max(...dailyPoints.map((d) => d.studyMs), 3_600_000);
      const refTierMs = showMilestoneLines ? topTierMinutes * 60_000 : 0;
      const ceilingMs = Math.max(maxBarMs, refTierMs, 3_600_000);
      const maxH = Math.max(1, Math.ceil(ceilingMs / 3_600_000));
      const maxMs = maxH * 3_600_000;
      const step = innerW / Math.max(1, dailyPoints.length);

      const pts = dailyPoints.map((_, idx) => {
        const wStart = Math.max(0, idx - 2);
        let sum = 0;
        for (let k = wStart; k <= idx; k++) sum += dailyPoints[k].studyMs;
        const avg = sum / (idx - wStart + 1);
        return {
          x: padL + idx * step + step / 2,
          y: padT + innerH - (avg / maxMs) * innerH,
        };
      });

      let d = "";
      if (pts.length >= 2) {
        d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const p3 = pts[Math.min(pts.length - 1, i + 2)];
          const cp1x = p1.x + (p2.x - p0.x) / 6;
          const cp1y = Math.min(padT + innerH, Math.max(padT, p1.y + (p2.y - p0.y) / 6));
          const cp2x = p2.x - (p3.x - p1.x) / 6;
          const cp2y = Math.min(padT + innerH, Math.max(padT, p2.y - (p3.y - p1.y) / 6));
          d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        }
      }

      return { yMaxHours: maxH, yMaxMs: maxMs, avgPoints: pts, avgSmoothPath: d };
    }, [dailyPoints, showMilestoneLines, topTierMinutes, innerW, innerH]);

    const hoveredPoint = hoveredIdx !== null ? dailyPoints[hoveredIdx] : null;

    return (
      <div className="w-full rounded-2xl p-5 ax-surface relative">
        <div className="flex items-center justify-between gap-4 mb-2 min-h-[20px] text-[12px]">
          <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
            Đường cong mảnh: trung bình trượt 3 ngày
          </span>
          <div className="font-mono-num text-right">
            {hoveredPoint ? (
              <span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {formatDateVietnamese(hoveredPoint.date, "full")}
                </span>
                {" · "}
                <strong style={{ color: hoveredPoint.tierColor }}>
                  {formatDurationCompact(hoveredPoint.studyMs)}
                </strong>
                {" · "}
                <span style={{ color: "var(--text-primary)" }}>{hoveredPoint.tierName}</span>
              </span>
            ) : (
              <span style={{ color: "var(--text-tertiary)" }}>
                Rê chuột vào cột để xem chi tiết từng ngày
              </span>
            )}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full h-auto overflow-visible"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="axDailyBarGloss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
              <stop offset="45%" stopColor="#ffffff" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.14" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + innerH * (1 - t);
            const hrs = +(yMaxHours * t).toFixed(1);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  x2={chartW - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeDasharray={t === 0 ? undefined : "2 4"}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--text-tertiary)"
                  fontSize="10"
                  className="font-mono-num"
                >
                  {hrs}g
                </text>
              </g>
            );
          })}

          {showMilestoneLines &&
            visibleMilestoneTiers.map((tier) => {
              const ratio = (tier.minMinutes * 60_000) / yMaxMs;
              if (ratio <= 0 || ratio > 1.01) return null;
              const y = padT + innerH * (1 - Math.min(1, ratio));
              return (
                <g key={tier.id} pointerEvents="none">
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke={tier.color}
                    strokeWidth="1.15"
                    strokeDasharray="4 4"
                    opacity="0.58"
                  />
                  <text
                    x={chartW - padR + 7}
                    y={y + 3.5}
                    fill={tier.color}
                    fontSize="10"
                    fontWeight="600"
                    className="font-mono-num"
                  >
                    {formatMinutesCompact(tier.minMinutes)}
                  </text>
                </g>
              );
            })}

          {dailyPoints.map((pt, idx) => {
            const step = innerW / Math.max(1, dailyPoints.length);
            const barW = Math.max(6, Math.min(34, step * 0.56));
            const x = padL + idx * step + (step - barW) / 2;
            const h = Math.max(pt.studyMs > 0 ? 4 : 0, (pt.studyMs / yMaxMs) * innerH);
            const y = padT + innerH - h;
            const hovered = hoveredIdx === idx;
            const isToday = pt.date === todayDate;
            const showTick =
              dailyPoints.length <= 14 ||
              idx === 0 ||
              idx === dailyPoints.length - 1 ||
              idx % Math.ceil(dailyPoints.length / 10) === 0;

            return (
              <g
                key={pt.date}
                onMouseEnter={() => {
                  setHoveredIdx(idx);
                  prefetchDayDetail(pt.date, dataVersion);
                }}
                onClick={() => onInspectDate(pt.date)}
                className="cursor-pointer"
              >
                <rect
                  x={padL + idx * step}
                  y={padT}
                  width={step}
                  height={innerH}
                  fill={hovered ? "var(--bg-hover)" : "transparent"}
                  rx={4}
                />
                {hovered && (
                  <line
                    x1={padL + idx * step + step / 2}
                    x2={padL + idx * step + step / 2}
                    y1={padT}
                    y2={padT + innerH}
                    stroke="var(--border-subtle)"
                    strokeDasharray="2 3"
                    pointerEvents="none"
                  />
                )}
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={3.5}
                  fill={pt.studyMs > 0 ? pt.tierColor : "var(--border-subtle)"}
                  opacity={hoveredIdx === null || hovered ? (isToday ? 1 : 0.92) : 0.34}
                />
                {pt.studyMs > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={3.5}
                    fill="url(#axDailyBarGloss)"
                    pointerEvents="none"
                    opacity={hoveredIdx === null || hovered ? 1 : 0.3}
                  />
                )}
                {isToday && pt.studyMs > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={3.5}
                    fill="none"
                    stroke="var(--accent-strong)"
                    strokeWidth="1.2"
                    pointerEvents="none"
                  />
                )}
                {showTick && (
                  <text
                    x={padL + idx * step + step / 2}
                    y={chartH - 7}
                    textAnchor="middle"
                    fill={hovered || isToday ? "var(--text-primary)" : "var(--text-tertiary)"}
                    fontWeight={isToday ? "600" : "400"}
                    fontSize="10"
                    className="font-mono-num"
                  >
                    {dailyPoints.length <= 7
                      ? `${formatDateVietnamese(pt.date, "weekday")} ${pt.date.slice(8)}`
                      : formatDateVietnamese(pt.date, "short")}
                  </text>
                )}
              </g>
            );
          })}

          {avgSmoothPath && (
            <path
              d={avgSmoothPath}
              fill="none"
              stroke="var(--chart-trend)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeOpacity="0.82"
              pointerEvents="none"
            />
          )}
          {hoveredIdx !== null && avgPoints[hoveredIdx] && (
            <circle
              cx={avgPoints[hoveredIdx].x}
              cy={avgPoints[hoveredIdx].y}
              r={3.5}
              fill="var(--accent)"
              stroke="var(--bg-surface)"
              strokeWidth="1.8"
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
    );
  }
);

// ============================================================================
// ISOLATED DAILY HOURS & MILESTONES ANALYTICS (Zero 1Hz clock re-renders!)
// ============================================================================
interface DailyHoursSectionProps {
  todayDate: string;
  todayStudyQuantizedMs: number;
  todayTierName: string;
  todayTierColor: string;
  todayTargetMet: boolean;
  targetMinMinutes: number | null;
  activeStandardName: string;
  activeTiers: EvaluationTier[];
  todaySessions: StudySession[];
  dataVersion: number;
  onInspectDate: (date: string) => void;
  onOpenSessionModal: (sess: StudySession | null) => void;
  onOpenMilestones: () => void;
}

const DailyHoursSection: React.FC<DailyHoursSectionProps> = React.memo(
  ({
    todayDate,
    todayStudyQuantizedMs,
    todayTierName,
    todayTierColor,
    todayTargetMet,
    targetMinMinutes,
    activeStandardName,
    activeTiers,
    todaySessions,
    dataVersion,
    onInspectDate,
    onOpenSessionModal,
    onOpenMilestones,
  }) => {
    const [rangeDays, setRangeDays] = useState<StatsRange>(14);
    const [offsetPeriods, setOffsetPeriods] = useState(0);
    const [showMilestoneLines, setShowMilestoneLines] = useState(true);
    const [report, setReport] = useState<AnalyticsReport | null>(null);

    const { startDate, endDate } = useMemo(() => {
      const end = shiftDateISO(todayDate, offsetPeriods * rangeDays);
      const start = shiftDateISO(end, -(rangeDays - 1));
      return { startDate: start, endDate: end };
    }, [todayDate, rangeDays, offsetPeriods]);

    useEffect(() => {
      const cacheKey = `${startDate}:${endDate}:${dataVersion}`;
      const cached = reportCache.get(cacheKey);
      if (cached) {
        setReport(cached);
        return;
      }
      let alive = true;
      api
        .getAnalyticsReport(startDate, endDate, null)
        .then((res) => {
          cacheReport(cacheKey, res);
          if (alive) setReport(res);
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [startDate, endDate, dataVersion]);

    const dailyPoints: DailyAnalyticsPoint[] = useMemo(() => {
      if (!report) return [];
      return report.dailyPoints.map((pt) => {
        if (pt.date !== todayDate) return pt;
        return {
          ...pt,
          studyMs: Math.max(0, todayStudyQuantizedMs),
          tierName: todayTierName,
          tierColor: todayTierColor,
          isTargetMet: todayTargetMet,
        };
      });
    }, [report, todayDate, todayStudyQuantizedMs, todayTierName, todayTierColor, todayTargetMet]);

    const summary = useMemo(() => {
      const totalDays = dailyPoints.length || rangeDays;
      const totalMs = dailyPoints.reduce((s, d) => s + d.studyMs, 0);
      const avgMs = totalDays > 0 ? Math.round(totalMs / totalDays) : 0;
      let best: DailyAnalyticsPoint | null = null;
      let metDays = 0;
      for (const d of dailyPoints) {
        if (d.isTargetMet) metDays += 1;
        if (!best || d.studyMs > best.studyMs) best = d;
      }
      const streak = report?.currentStreakDays ?? 0;
      const effectiveStreak =
        streak === 0 && todayTargetMet && offsetPeriods === 0 ? 1 : streak;
      return {
        totalMs,
        avgMs,
        bestDate: best && best.studyMs > 0 ? best.date : null,
        bestMs: best?.studyMs ?? 0,
        metDays,
        totalDays,
        streak: effectiveStreak,
      };
    }, [dailyPoints, rangeDays, report?.currentStreakDays, todayTargetMet, offsetPeriods]);

    const { dayStartMs, dayEndMs } = useMemo(() => {
      const [ty, tm, td] = todayDate.split("-").map(Number);
      return {
        dayStartMs: new Date(ty, tm - 1, td, 0, 0, 0, 0).getTime(),
        dayEndMs: new Date(ty, tm - 1, td + 1, 0, 0, 0, 0).getTime(),
      };
    }, [todayDate]);

    const topTierMinutes = useMemo(
      () => Math.max(activeTiers[activeTiers.length - 1]?.minMinutes ?? 480, 60),
      [activeTiers]
    );

    const visibleMilestoneTiers = useMemo(
      () => activeTiers.filter((t) => t.minMinutes > 0),
      [activeTiers]
    );

    const yesterdayISO = useMemo(() => shiftDateISO(todayDate, -1), [todayDate]);
    const reversedDays = useMemo(() => [...dailyPoints].reverse(), [dailyPoints]);

    const todayTargetPct = targetMinMinutes
      ? Math.min(999, Math.round((todayStudyQuantizedMs / (targetMinMinutes * 60_000)) * 100))
      : null;

    return (
      <div className="flex flex-col gap-7 pb-10 relative z-10">
        {/* 4-Column Glazed Summary Ribbon */}
        <div
          className="ax-water-glass rounded-2xl px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="lg:pr-6">
            <div
              className="text-[11px] uppercase tracking-[0.07em] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              Hôm nay
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-[20px] font-semibold font-mono-num">
                {formatDurationCompact(todayStudyQuantizedMs)}
              </span>
              {todayTargetPct !== null && (
                <span
                  className="text-[12px] font-mono-num"
                  style={{
                    color: todayTargetMet ? "var(--accent)" : "var(--text-secondary)",
                  }}
                >
                  {todayTargetPct}% mục tiêu
                </span>
              )}
            </div>
          </div>

          <div className="lg:px-6">
            <div
              className="text-[11px] uppercase tracking-[0.07em] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              Trung bình / ngày
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-[20px] font-semibold font-mono-num">
                {formatDurationCompact(summary.avgMs)}
              </span>
              <span
                className="text-[12px] font-mono-num"
                style={{ color: "var(--text-tertiary)" }}
              >
                tổng {formatDurationCompact(summary.totalMs)}
              </span>
            </div>
          </div>

          <div className="lg:px-6">
            <div
              className="text-[11px] uppercase tracking-[0.07em] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              Ngày cao nhất
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-[20px] font-semibold font-mono-num">
                {summary.bestMs > 0 ? formatDurationCompact(summary.bestMs) : "—"}
              </span>
              {summary.bestDate && (
                <span
                  className="text-[12px] font-mono-num"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {formatDateVietnamese(summary.bestDate, "short")}
                </span>
              )}
            </div>
          </div>

          <div className="lg:pl-6">
            <div
              className="text-[11px] uppercase tracking-[0.07em] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              Đạt mục tiêu
            </div>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              <span className="text-[20px] font-semibold font-mono-num">
                {summary.metDays}
                <span
                  className="text-[13.5px] font-normal"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  /{summary.totalDays} ngày
                </span>
              </span>
              {summary.streak > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[11.5px] font-mono-num font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  <Flame size={12} /> {summary.streak} ngày
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Daily Study Hours Chart */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.005em]">
                Thống kê số giờ học mỗi ngày
              </h2>
              <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
                {formatDateVietnamese(startDate, "short")} –{" "}
                {formatDateVietnamese(endDate, "short")} · Nhấp vào từng cột để xem hoặc chỉnh sửa
                phiên học
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={showMilestoneLines}
                onClick={() => {
                  playUiSound("tap");
                  setShowMilestoneLines((v) => !v);
                }}
                className="ax-segment-btn h-7.5 px-2.5 rounded-lg text-[11.5px] flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: showMilestoneLines ? "var(--accent-soft)" : "var(--bg-surface)",
                  color: showMilestoneLines ? "var(--accent)" : "var(--text-secondary)",
                  border: `1px solid ${showMilestoneLines ? "var(--accent-border)" : "var(--border-hairline)"}`,
                }}
                title="Hiện/ẩn các đường mốc mục tiêu trên biểu đồ"
              >
                <Target size={12} />
                <span>Đường mốc</span>
              </button>

              <div
                className="inline-flex items-center p-0.5 rounded-lg border"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                {([7, 14, 30] as StatsRange[]).map((days) => {
                  const active = rangeDays === days;
                  return (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        playUiSound("tap");
                        setRangeDays(days);
                        setOffsetPeriods(0);
                      }}
                      className="ax-segment-btn h-6.5 px-2.5 rounded-md text-[11.5px] font-medium cursor-pointer"
                      style={
                        active
                          ? {
                              background: "var(--nav-active-bg)",
                              color: "var(--text-primary)",
                              boxShadow: "var(--nav-active-shadow)",
                            }
                          : { color: "var(--text-tertiary)" }
                      }
                    >
                      {days} ngày
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("tap");
                    setOffsetPeriods((o) => o - 1);
                  }}
                  className="w-7.5 h-7.5 rounded-lg ax-btn-subtle flex items-center justify-center cursor-pointer"
                  aria-label="Kỳ trước"
                  title="Kỳ trước"
                >
                  <ChevronLeft size={14} />
                </button>
                {offsetPeriods < 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound("tap");
                      setOffsetPeriods(0);
                    }}
                    className="h-7.5 px-2.5 rounded-lg ax-btn-subtle text-[11.5px] cursor-pointer"
                  >
                    Hôm nay
                  </button>
                )}
                <button
                  type="button"
                  disabled={offsetPeriods >= 0}
                  onClick={() => {
                    playUiSound("tap");
                    setOffsetPeriods((o) => Math.min(0, o + 1));
                  }}
                  className="w-7.5 h-7.5 rounded-lg ax-btn-subtle flex items-center justify-center cursor-pointer"
                  aria-label="Kỳ sau"
                  title="Kỳ sau"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>

          <DailyBarChart
            dailyPoints={dailyPoints}
            todayDate={todayDate}
            dataVersion={dataVersion}
            showMilestoneLines={showMilestoneLines}
            topTierMinutes={topTierMinutes}
            visibleMilestoneTiers={visibleMilestoneTiers}
            onInspectDate={onInspectDate}
          />
        </section>

        {/* Bottom 2-Column Editorial Detail (content-visibility isolated for effortless scrolling) */}
        <section className="ax-scroll-section grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10">
          {/* Left 7 cols: Per-Day Breakdown */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-semibold tracking-[0.01em]">Chi tiết từng ngày</h2>
              <span
                className="text-[11.5px] font-mono-num"
                style={{ color: "var(--text-tertiary)" }}
              >
                {reversedDays.length} ngày
              </span>
            </div>

            <div
              className="divide-y max-h-[380px] overflow-y-auto pr-1"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              {reversedDays.map((day) => {
                const pct = Math.min(100, (day.studyMs / (topTierMinutes * 60_000)) * 100);
                const dayLabel =
                  day.date === todayDate
                    ? "Hôm nay"
                    : day.date === yesterdayISO
                      ? "Hôm qua"
                      : `${formatDateVietnamese(day.date, "weekday")}, ${formatDateVietnamese(day.date, "short")}`;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onMouseEnter={() => prefetchDayDetail(day.date, dataVersion)}
                    onClick={() => onInspectDate(day.date)}
                    className="w-full py-2.5 px-2.5 rounded-lg hover:bg-[var(--bg-hover)] active:scale-[0.994] transition-all flex items-center gap-4 text-left cursor-pointer"
                  >
                    <span
                      className="w-[96px] shrink-0 text-[12.5px] font-medium"
                      style={{
                        color: day.date === todayDate ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {dayLabel}
                    </span>

                    <div
                      className="flex-1 h-[5px] rounded-full overflow-hidden"
                      style={{ background: "var(--bg-hover)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${day.studyMs > 0 ? Math.max(2, pct) : 0}%`,
                          background: day.tierColor,
                        }}
                      />
                    </div>

                    <span
                      className="w-[74px] text-right font-mono-num text-[13px] font-medium shrink-0"
                      style={{
                        color:
                          day.studyMs > 0 ? "var(--text-primary)" : "var(--text-tertiary)",
                      }}
                    >
                      {day.studyMs > 0 ? formatDurationCompact(day.studyMs) : "0p"}
                    </span>

                    <span
                      className="w-[116px] shrink-0 inline-flex items-center justify-end gap-1.5 text-[11.5px] truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: day.tierColor }}
                      />
                      <span className="truncate">{day.tierName}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 cols: Today's Sessions + Active Goal Milestones Reference */}
          <div
            className="lg:col-span-5 lg:pl-8 lg:border-l flex flex-col gap-6"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13px] font-semibold tracking-[0.01em] flex items-center gap-2">
                  <span>Phiên học hôm nay</span>
                  <span
                    className="font-mono-num text-[11.5px] font-normal px-1.5 py-0.5 rounded-md"
                    style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}
                  >
                    {todaySessions.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenSessionModal(null)}
                  className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={13} /> Bổ sung
                </button>
              </div>

              {todaySessions.length === 0 ? (
                <div className="py-5 text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
                  Chưa có phiên học nào kết thúc trong hôm nay.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                  {todaySessions.map((sess) => {
                    const clippedMs =
                      sess.segments.length > 0
                        ? sess.segments
                            .filter((sg) => sg.kind === "study")
                            .reduce(
                              (sum, sg) =>
                                sum +
                                Math.max(
                                  0,
                                  Math.min(sg.endMs, dayEndMs) - Math.max(sg.startMs, dayStartMs)
                                ),
                              0
                            )
                        : sess.totalActiveMs;
                    const displayStart = Math.max(sess.startedAtMs, dayStartMs);
                    const displayEnd = Math.min(sess.endedAtMs, dayEndMs);
                    return (
                      <div
                        key={sess.id}
                        onClick={() => onOpenSessionModal(sess)}
                        className="group py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] active:scale-[0.992] transition-all flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: "var(--accent)" }}
                            />
                            <span className="text-[12.5px] font-mono-num font-medium">
                              {formatTimeHM(displayStart)} – {formatTimeHM(displayEnd)}
                            </span>
                            {sess.endReason !== "user_stop" && (
                              <span
                                className="text-[10.5px] px-1.5 py-0.5 rounded"
                                style={{
                                  background: "var(--bg-hover)",
                                  color: "var(--text-tertiary)",
                                }}
                              >
                                {endReasonLabel(sess.endReason)}
                              </span>
                            )}
                          </div>
                          {(sess.startedAtMs < dayStartMs || sess.totalPausedMs >= 60_000) && (
                            <div
                              className="text-[11px] font-mono-num mt-0.5 pl-3.5"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {sess.startedAtMs < dayStartMs ? "Qua nửa đêm" : ""}
                              {sess.startedAtMs < dayStartMs && sess.totalPausedMs >= 60_000
                                ? " · "
                                : ""}
                              {sess.totalPausedMs >= 60_000
                                ? `nghỉ ${formatDurationCompact(sess.totalPausedMs)}`
                                : ""}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono-num text-[13px] font-medium">
                            {formatDurationCompact(clippedMs)}
                          </span>
                          <Pencil
                            size={12}
                            className="opacity-0 group-hover:opacity-100 transition-opacity"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-5 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13px] font-semibold tracking-[0.01em] truncate">
                  Mốc mục tiêu · {activeStandardName}
                </h2>
                <button
                  type="button"
                  onClick={onOpenMilestones}
                  className="text-[12px] ax-btn-ghost px-2 py-1 rounded-md flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal size={12} /> Chỉnh sửa
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                {activeTiers.map((tier, idx) => {
                  const nextTier = activeTiers[idx + 1];
                  const reached = todayStudyQuantizedMs >= tier.minMinutes * 60_000;
                  const isCurrent = tier.name === todayTierName;
                  const rangeText =
                    idx === 0 && nextTier
                      ? `Dưới ${formatMinutesCompact(nextTier.minMinutes)}`
                      : `Từ ${formatMinutesCompact(tier.minMinutes)}`;
                  return (
                    <div
                      key={tier.id}
                      className="px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors"
                      style={{
                        background: isCurrent ? `${tier.color}18` : "var(--bg-surface)",
                        border: `1px solid ${
                          isCurrent ? `${tier.color}55` : "var(--border-hairline)"
                        }`,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            background: tier.color,
                            boxShadow: isCurrent ? `0 0 8px ${tier.color}` : "none",
                          }}
                        />
                        <span
                          className="text-[12.5px] truncate"
                          style={{
                            fontWeight: isCurrent ? 600 : 500,
                            color: reached ? "var(--text-primary)" : "var(--text-secondary)",
                          }}
                        >
                          {tier.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="font-mono-num text-[12px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {rangeText}
                        </span>
                        {reached && tier.minMinutes > 0 && (
                          <Check size={12.5} style={{ color: tier.color }} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }
);

// ============================================================================
// MAIN STREAMLINED WORKSPACE: 0ms OPTIMISTIC TIMER + SMOOTH WHEEL + MILESTONES
// ============================================================================
export const DashboardView: React.FC = React.memo(() => {
  const { dashboard, settings, resolvedTheme, updateSettings, dataVersion } = useAppData();
  const { timer, setTimerOptimistic, reconcileTimer } = useTimer();
  const { focusMode, setFocusMode, setMilestonesOpen, notify } = useUiShell();

  const live = useLiveClock(timer);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [inspectDate, setInspectDate] = useState<string | null>(null);
  const [waterPulse, setWaterPulse] = useState(0);

  const actionBusyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const waterOffscreenRef = useRef(false);

  const handleScrollTop = useCallback((st: number) => {
    waterOffscreenRef.current = st > 630;
  }, []);

  useEffect(() => {
    if (focusMode) {
      waterOffscreenRef.current = false;
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
  }, [focusMode]);

  useSmoothWheel(scrollRef, handleScrollTop);

  const liveEval = useMemo(() => {
    const base = dashboard?.todayEval;
    if (!base) return null;
    const tiers = base.tiers;
    const minsExact = live.todayStudyMs / 60_000;
    let idx = 0;
    for (let i = 0; i < tiers.length; i++) {
      if (minsExact >= tiers[i].minMinutes) idx = i;
    }
    const cur = tiers[idx] ?? tiers[0];
    const next = tiers[idx + 1] ?? null;
    const remainingMs = next ? Math.max(0, next.minMinutes * 60_000 - live.todayStudyMs) : null;
    const maxMin = Math.max(tiers[tiers.length - 1]?.minMinutes ?? 480, 60);
    const ratio = Math.min(1, Math.max(0, minsExact / maxMin));
    return {
      ...base,
      currentTierName: cur?.name ?? base.currentTierName,
      currentTierColor: cur?.color ?? base.currentTierColor,
      currentTierIndex: idx,
      isTargetMet: cur?.isTargetMet ?? base.isTargetMet,
      nextTierName: next?.name ?? null,
      nextTierMinMinutes: next?.minMinutes ?? null,
      remainingToNextMs: remainingMs,
      progressRatio: ratio,
      maxMin,
    };
  }, [dashboard, live.todayStudyMs]);

  const maxMinForVernier = liveEval?.maxMin ?? 480;
  const vernierTicks = useMemo(() => {
    const maxHrs = Math.min(24, Math.max(4, Math.round(maxMinForVernier / 60)));
    const count = maxHrs <= 12 ? maxHrs * 2 : maxHrs;
    return Array.from({ length: count + 1 }, (_, i) => (i / count) * 100);
  }, [maxMinForVernier]);

  const handleOpenSessionModal = useCallback((sess: StudySession | null) => {
    setEditingSession(sess);
    setSessionModalOpen(true);
  }, []);

  const handleOpenMilestones = useCallback(() => {
    setMilestonesOpen(true);
  }, [setMilestonesOpen]);

  const handleInspectDate = useCallback((date: string) => {
    setInspectDate(date);
  }, []);

  if (!dashboard || !timer || !liveEval) {
    return (
      <div
        className="h-full flex items-center justify-center text-[13px]"
        style={{ color: "var(--text-tertiary)" }}
      >
        Đang khởi tạo không gian tập trung…
      </div>
    );
  }

  const isIdle = timer.status === "idle";
  const isRunning = timer.status === "running";
  const isPaused = timer.status === "paused";
  const clockMode = settings.heroClockMode;
  const heroMs = clockMode === "session" && !isIdle ? live.sessionStudyMs : live.todayStudyMs;

  const todayStudyQuantizedMs = isRunning
    ? Math.floor(live.todayStudyMs / 15_000) * 15_000
    : live.todayStudyMs;

  // 0ms Next-Frame Optimistic Timer Actuators (zero IPC hesitation!)
  const handleStart = async () => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    playUiSound("start");
    setWaterPulse((p) => p + 1);
    const prev = setTimerOptimistic("running", 0, live.todayStudyMs);
    try {
      const snap = await api.timerStart(null, null);
      reconcileTimer(snap);
    } catch (err) {
      reconcileTimer(prev);
      notify(String(err), "error");
    } finally {
      actionBusyRef.current = false;
    }
  };

  const handlePause = async () => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    playUiSound("pause");
    const prev = setTimerOptimistic("paused", live.sessionStudyMs, live.todayStudyMs);
    try {
      const snap = await api.timerPause();
      reconcileTimer(snap);
    } catch (err) {
      reconcileTimer(prev);
      notify(String(err), "error");
    } finally {
      actionBusyRef.current = false;
    }
  };

  const handleResume = async () => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    playUiSound("start");
    setWaterPulse((p) => p + 1);
    const prev = setTimerOptimistic("running", live.sessionStudyMs, live.todayStudyMs);
    try {
      const snap = await api.timerResume();
      reconcileTimer(snap);
    } catch (err) {
      reconcileTimer(prev);
      notify(String(err), "error");
    } finally {
      actionBusyRef.current = false;
    }
  };

  const handleStop = async () => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    playUiSound("stop");
    const prev = setTimerOptimistic("idle", 0, live.todayStudyMs);
    try {
      const [saved, snap] = await api.timerStop(null, null);
      reconcileTimer(snap);
      if (saved) {
        notify(`Đã lưu phiên học ${formatDurationCompact(saved.totalActiveMs)}`, "accent", {
          label: "Hoàn tác",
          onClick: async () => {
            await api.deleteSession(saved.id);
            notify("Đã hoàn tác phiên học vừa lưu");
          },
        });
      }
    } catch (err) {
      reconcileTimer(prev);
      notify(String(err), "error");
    } finally {
      actionBusyRef.current = false;
    }
  };

  const toggleHeroClockMode = () => {
    playUiSound("tap");
    updateSettings({
      ...settings,
      heroClockMode: settings.heroClockMode === "today" ? "session" : "today",
    });
  };

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto overflow-x-hidden relative"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      {/* Unified Edge-to-Edge Living KnY Water Atmosphere (auto-pauses when scrolled past!) */}
      <div
        className="pointer-events-none select-none absolute inset-x-0 top-0 overflow-hidden"
        style={{
          height: focusMode ? "100%" : "610px",
          zIndex: 0,
          contain: "strict",
          transform: "translateZ(0)",
        }}
      >
        <FlowingWaterCanvas
          running={isRunning}
          theme={resolvedTheme}
          pulseTrigger={waterPulse}
          pausedByScrollRef={waterOffscreenRef}
        />
      </div>

      <div
        className={`relative z-10 max-w-[1260px] mx-auto px-8 xl:px-10 flex flex-col ${
          focusMode ? "min-h-full justify-center py-10" : "pt-5 pb-6 gap-6"
        }`}
      >
        {/* Quiet Recovery Banner */}
        {timer.lastRecovery && (
          <div
            className="animate-axiom-in px-4 py-2.5 rounded-xl flex items-center justify-between gap-4 text-[12.5px]"
            style={{
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              boxShadow: "var(--bevel-top)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
              <span className="truncate">{timer.lastRecovery.message}</span>
            </div>
            <button
              type="button"
              onClick={() => api.timerDismissRecovery().catch(() => {})}
              className="ax-btn-ghost px-2 py-1 rounded-md text-[12px] shrink-0 cursor-pointer flex items-center gap-1"
            >
              <X size={13} /> Đóng
            </button>
          </div>
        )}

        {/* Quiet Non-Destructive Idle Window Prompt */}
        {timer.pendingIdle && (
          <div className="animate-axiom-in ax-surface px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
            <div className="flex items-center gap-2.5">
              <Coffee size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
              <span>
                Không có thao tác chuột/phím trong{" "}
                <strong className="font-mono-num">
                  {formatDurationCompact(timer.pendingIdle.durationMs)}
                </strong>{" "}
                ({formatTimeHM(timer.pendingIdle.idleStartedMs)}–
                {formatTimeHM(timer.pendingIdle.detectedAtMs)}). Bạn vẫn đang học ngoài máy?
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => api.timerResolveIdle("keep").catch(() => {})}
                className="ax-btn-primary h-7 px-3 rounded-md text-[12px] cursor-pointer"
              >
                Giữ nguyên
              </button>
              <button
                type="button"
                onClick={() => api.timerResolveIdle("convert_to_pause").catch(() => {})}
                className="ax-btn-subtle h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
              >
                Chuyển thành nghỉ
              </button>
              <button
                type="button"
                onClick={() => api.timerResolveIdle("trim").catch(() => {})}
                className="ax-btn-ghost h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
              >
                Cắt bỏ
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            HERO CHRONOGRAPH STAGE FLOATING SEAMLESSLY OVER LIVING WATER
            ================================================================ */}
        <section className={`relative ${focusMode ? "py-4" : "pt-1 pb-2"}`}>
          <div className="relative z-10 flex items-center justify-between gap-4 mb-5">
            <div
              className="flex items-center gap-2.5 text-[12.5px]"
              style={{ color: "var(--text-secondary)" }}
            >
              <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                {formatDateVietnamese(timer.todayDate, "full")}
              </span>
              <span style={{ color: "var(--text-tertiary)" }}>·</span>
              <button
                type="button"
                onClick={handleOpenMilestones}
                className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Đổi hoặc chỉnh sửa các mốc mục tiêu"
              >
                <Target size={12.5} style={{ color: "var(--accent)" }} />
                <span>{liveEval.standardName}</span>
              </button>
            </div>

            <button
              type="button"
              aria-pressed={focusMode}
              onClick={() => {
                playUiSound("tap");
                setFocusMode((f) => !f);
              }}
              className="h-8 w-8 rounded-full ax-btn-subtle flex items-center justify-center cursor-pointer"
              title={
                focusMode
                  ? "Thoát chế độ tập trung tối giản (Z / Esc)"
                  : "Chế độ chỉ hiện đồng hồ (Z)"
              }
            >
              {focusMode ? <Minimize2 size={13.5} /> : <Maximize2 size={13.5} />}
            </button>
          </div>

          <div className="relative z-10 flex flex-col items-center text-center my-2">
            {/* Refined AAA Telemetry Status Crest */}
            <div
              className="inline-flex items-center gap-2.5 mb-2.5 px-3.5 py-1 rounded-full text-[12px]"
              style={{
                background: "var(--bg-water-glass)",
                border: `1px solid ${isRunning ? "var(--accent-border)" : "var(--border-subtle)"}`,
                boxShadow: isRunning
                  ? "0 0 18px var(--accent-glow), inset 0 1px 0 rgba(255,255,255,0.22)"
                  : "var(--bevel-top)",
              }}
            >
              <span
                className={`w-1.5 h-1.5 rotate-45 rounded-[1px] ${isRunning ? "ax-diamond-pulse" : ""}`}
                style={{
                  background: isRunning
                    ? "var(--accent)"
                    : isPaused
                      ? "var(--text-secondary)"
                      : "var(--text-tertiary)",
                  boxShadow: isRunning ? "0 0 8px var(--accent)" : "none",
                }}
              />
              <span
                className="font-semibold tracking-[0.04em] uppercase text-[11px]"
                style={{
                  color: isRunning ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {isRunning
                  ? "Đang học"
                  : isPaused
                    ? "Tạm dừng"
                    : "Tổng hôm nay"}
              </span>
              {!isIdle && (
                <>
                  <span style={{ color: "var(--border-strong)" }}>|</span>
                  <button
                    type="button"
                    onClick={toggleHeroClockMode}
                    className="font-mono-num text-[11.5px] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                    title="Nhấp để hoán đổi Tổng hôm nay và Phiên hiện tại"
                  >
                    {clockMode === "today"
                      ? `Phiên này ${formatClockHMS(live.sessionStudyMs).full}`
                      : `Hôm nay ${formatClockHMS(live.todayStudyMs).full}`}
                  </button>
                </>
              )}
            </div>

            <ChronoDigits
              ms={heroMs}
              running={isRunning}
              sweepAnchorMs={live.sweepAnchorMs}
              sweepAnchorPerf={live.sweepAnchorPerf}
              size={focusMode ? "zen" : "hero"}
              onClick={!isIdle ? toggleHeroClockMode : undefined}
              title={!isIdle ? "Nhấp để hoán đổi Tổng hôm nay / Phiên hiện tại" : undefined}
            />

            {/* AAA Sculpted Chamfered Hero Command Actuators (0ms Optimistic, Expanding Lock-On Brackets) */}
            <div className="mt-6 flex items-center justify-center gap-3.5">
              {isIdle && (
                <>
                  <div className="ax-aaa-shell">
                    <span className="ax-aaa-bracket ax-aaa-bracket-l" aria-hidden="true" />
                    <button
                      type="button"
                      data-sound-custom="true"
                      onClick={handleStart}
                      className="ax-aaa-cta flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="ax-aaa-cta-filigree" aria-hidden="true" />
                      <Play size={14} fill="currentColor" className="relative z-10" />
                      <span className="relative z-10">Bắt đầu học</span>
                    </button>
                    <span className="ax-aaa-bracket ax-aaa-bracket-r" aria-hidden="true" />
                  </div>
                  <div className="ax-aaa-sec-shell">
                    <button
                      type="button"
                      onClick={() => handleOpenSessionModal(null)}
                      className="ax-aaa-sec flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span className="ax-aaa-sec-filigree" aria-hidden="true" />
                      <Plus size={14} className="relative z-10" />
                      <span className="relative z-10">Ghi thủ công</span>
                    </button>
                  </div>
                </>
              )}

              {isRunning && (
                <>
                  <div className="ax-aaa-shell">
                    <span className="ax-aaa-bracket ax-aaa-bracket-l" aria-hidden="true" />
                    <button
                      type="button"
                      data-sound-custom="true"
                      data-running="true"
                      onClick={handlePause}
                      className="ax-aaa-cta flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="ax-aaa-cta-filigree" aria-hidden="true" />
                      <Pause size={14} fill="currentColor" className="relative z-10" />
                      <span className="relative z-10">Tạm dừng</span>
                    </button>
                    <span className="ax-aaa-bracket ax-aaa-bracket-r" aria-hidden="true" />
                  </div>
                  <div className="ax-aaa-sec-shell">
                    <button
                      type="button"
                      data-sound-custom="true"
                      onClick={handleStop}
                      className="ax-aaa-sec flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span className="ax-aaa-sec-filigree" aria-hidden="true" />
                      <Square size={11.5} fill="currentColor" className="relative z-10" />
                      <span className="relative z-10">Kết thúc phiên</span>
                    </button>
                  </div>
                </>
              )}

              {isPaused && (
                <>
                  <div className="ax-aaa-shell">
                    <span className="ax-aaa-bracket ax-aaa-bracket-l" aria-hidden="true" />
                    <button
                      type="button"
                      data-sound-custom="true"
                      onClick={handleResume}
                      className="ax-aaa-cta flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="ax-aaa-cta-filigree" aria-hidden="true" />
                      <Play size={14} fill="currentColor" className="relative z-10" />
                      <span className="relative z-10">Tiếp tục</span>
                    </button>
                    <span className="ax-aaa-bracket ax-aaa-bracket-r" aria-hidden="true" />
                  </div>
                  <div className="ax-aaa-sec-shell">
                    <button
                      type="button"
                      data-sound-custom="true"
                      onClick={handleStop}
                      className="ax-aaa-sec flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span className="ax-aaa-sec-filigree" aria-hidden="true" />
                      <Square size={11.5} fill="currentColor" className="relative z-10" />
                      <span className="relative z-10">Kết thúc & lưu</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Calibrated Vernier Milestone Gauge */}
          <div className="relative z-10 mt-7 max-w-[880px] mx-auto ax-water-glass rounded-2xl px-6 pt-4 pb-1">
            <div className="flex items-baseline justify-between gap-4 mb-3 text-[12.5px]">
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium"
                  style={{
                    background: `${liveEval.currentTierColor}20`,
                    border: `1px solid ${liveEval.currentTierColor}55`,
                    color: "var(--text-primary)",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: liveEval.currentTierColor,
                      boxShadow: `0 0 8px ${liveEval.currentTierColor}`,
                    }}
                  />
                  {liveEval.currentTierName}
                </span>
              </div>

              <div
                className="font-mono-num text-[12px]"
                style={{ color: "var(--text-secondary)" }}
              >
                {liveEval.nextTierName && liveEval.remainingToNextMs !== null ? (
                  <>
                    Còn{" "}
                    <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {formatDurationCompact(liveEval.remainingToNextMs)}
                    </span>{" "}
                    đạt “{liveEval.nextTierName}”
                    {isRunning &&
                      liveEval.remainingToNextMs > 60_000 &&
                      liveEval.remainingToNextMs < 18 * 3_600_000 && (
                        <span style={{ color: "var(--text-tertiary)" }}>
                          {" "}
                          · dự kiến {formatTimeHM(Date.now() + liveEval.remainingToNextMs)}
                        </span>
                      )}
                  </>
                ) : (
                  <span style={{ color: liveEval.currentTierColor, fontWeight: 500 }}>
                    Đã đạt mốc mục tiêu cao nhất
                  </span>
                )}
              </div>
            </div>

            <div className="relative pt-1.5 pb-7">
              <div
                className="relative h-[4px] w-full rounded-full overflow-visible"
                style={{
                  background: "var(--bg-hover)",
                  boxShadow: "inset 0 1px 2px rgba(0,0,0,0.28)",
                }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300 relative"
                  style={{
                    width: `${Math.min(100, Math.max(0, liveEval.progressRatio * 100))}%`,
                    background: `linear-gradient(90deg, ${liveEval.currentTierColor}99 0%, ${liveEval.currentTierColor} 100%)`,
                    boxShadow:
                      liveEval.progressRatio > 0
                        ? `0 0 14px ${liveEval.currentTierColor}66`
                        : "none",
                  }}
                >
                  {liveEval.progressRatio > 0.005 && (
                    <span
                      className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full"
                      style={{
                        background: liveEval.currentTierColor,
                        boxShadow: `0 0 0 2px var(--bg-canvas), 0 0 10px ${liveEval.currentTierColor}`,
                      }}
                    />
                  )}
                </div>
              </div>

              {vernierTicks.map((pct, i) => (
                <span
                  key={i}
                  className="pointer-events-none absolute top-[12px] w-[1px] h-[4px]"
                  style={{
                    left: `${pct}%`,
                    background: "var(--border-hairline)",
                  }}
                />
              ))}

              {liveEval.tiers.map((tier) => {
                const pct = Math.min(100, (tier.minMinutes / liveEval.maxMin) * 100);
                const reached = live.todayStudyMs >= tier.minMinutes * 60_000;
                const alignClass =
                  pct <= 2
                    ? "translate-x-0"
                    : pct >= 96
                      ? "-translate-x-full"
                      : "-translate-x-1/2";
                return (
                  <div
                    key={tier.id}
                    className={`absolute top-[10px] flex flex-col items-center ${alignClass}`}
                    style={{ left: `${pct}%` }}
                  >
                    <span
                      className="w-[1.5px] h-[8px] rounded-full"
                      style={{
                        background: reached ? tier.color : "var(--border-strong)",
                      }}
                    />
                    <span
                      className="mt-1 text-[10.5px] font-mono-num whitespace-nowrap"
                      style={{
                        color: reached ? "var(--text-primary)" : "var(--text-tertiary)",
                        fontWeight: reached ? 600 : 400,
                      }}
                    >
                      {tier.minMinutes === 0 ? "0g" : formatMinutesCompact(tier.minMinutes)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Daily Study Hours Statistics & Milestones Breakdown */}
        {!focusMode && (
          <DailyHoursSection
            todayDate={timer.todayDate || todayISO()}
            todayStudyQuantizedMs={todayStudyQuantizedMs}
            todayTierName={liveEval.currentTierName}
            todayTierColor={liveEval.currentTierColor}
            todayTargetMet={liveEval.isTargetMet}
            targetMinMinutes={liveEval.targetMinMinutes}
            activeStandardName={dashboard.activeStandard.name}
            activeTiers={dashboard.activeStandard.tiers}
            todaySessions={dashboard.todaySessions}
            dataVersion={dataVersion}
            onInspectDate={handleInspectDate}
            onOpenSessionModal={handleOpenSessionModal}
            onOpenMilestones={handleOpenMilestones}
          />
        )}
      </div>

      <SessionEditModal
        open={sessionModalOpen}
        session={editingSession}
        defaultDate={timer.todayDate}
        onClose={() => setSessionModalOpen(false)}
      />

      <DayInspectorDrawer date={inspectDate} onClose={() => setInspectDate(null)} />
    </div>
  );
});

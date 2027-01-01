import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Search,
  Flame,
  Clock,
  Target,
  Sparkles,
  Coffee,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppData, useUiShell } from "@/context/AxiomContext";
import {
  endReasonLabel,
  formatDateVietnamese,
  formatDurationCompact,
  formatHoursDecimal,
  formatMinutesCompact,
  formatTimeHM,
  shiftDateISO,
  todayISO,
} from "@/lib/format";
import { SessionEditModal } from "@/components/SessionEditModal";
import { DayInspectorDrawer } from "@/components/DayInspectorDrawer";
import type {
  AnalyticsReport,
  HeatmapDay,
  StudySession,
  Subject,
  SubjectBreakdownItem,
} from "@/types/axiom";

type Horizon = "7d" | "30d" | "month" | "year" | "custom";

interface ChartPoint {
  label: string;
  sublabel: string;
  date: string;
  studyMs: number;
  plannedMs: number;
  restMs: number;
  tierName: string;
  tierColor: string;
  quality: number | null;
  avgMs: number;
}

const HEAT_COLORS = [
  "var(--heatmap-0)",
  "var(--heatmap-1)",
  "var(--heatmap-2)",
  "var(--heatmap-3)",
  "var(--heatmap-4)",
];

function heatColor(lvl: number): string {
  return HEAT_COLORS[Math.max(0, Math.min(4, lvl))];
}

// ============================================================================
// ISOLATED CHART 1: Duration Trend + Smooth Cubic Bezier + Quality/Rest Overlay
// ============================================================================
const DurationTrendChart: React.FC<{
  chartSeries: ChartPoint[];
  horizon: Horizon;
  onInspectDate: (date: string) => void;
}> = React.memo(({ chartSeries, horizon, onInspectDate }) => {
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [showQualityOverlay, setShowQualityOverlay] = useState(false);

  const chartW = 960;
  const chartH = 230;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const { yMaxHours, yMaxMs, avgPoints, avgSmoothPath } = useMemo(() => {
    const maxValMs = Math.max(
      ...chartSeries.map((c) => Math.max(c.studyMs, c.plannedMs)),
      3_600_000
    );
    const maxH = Math.max(1, Math.ceil(maxValMs / 3_600_000));
    const maxMs = maxH * 3_600_000;
    const step = innerW / Math.max(1, chartSeries.length);

    const pts = chartSeries.map((pt, idx) => ({
      x: padL + idx * step + step / 2,
      y: padT + innerH - (pt.avgMs / maxMs) * innerH,
    }));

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
  }, [chartSeries, innerW, innerH]);

  const hoveredPoint = hoveredBarIdx !== null ? chartSeries[hoveredBarIdx] : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4 min-h-[36px]">
        <div>
          <h2 className="text-[13.5px] font-semibold">
            Thời lượng học & xu hướng {horizon === "year" ? "(theo tuần)" : "(theo ngày)"}
          </h2>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Nhấp bất kỳ ngày nào để mở chi tiết · Đường liền là trung bình trượt · Vạch ngang mảnh là kế hoạch
          </p>
        </div>
        <div className="flex items-center gap-3">
          {horizon !== "year" && (
            <button
              type="button"
              aria-pressed={showQualityOverlay}
              onClick={() => setShowQualityOverlay((v) => !v)}
              className="ax-segment-btn h-7 px-2.5 rounded-md text-[11.5px] flex items-center gap-1.5 cursor-pointer"
              style={{
                background: showQualityOverlay ? "var(--success-soft)" : "var(--bg-surface)",
                color: showQualityOverlay ? "var(--success)" : "var(--text-secondary)",
                border: `1px solid ${showQualityOverlay ? "var(--success)" : "var(--border-hairline)"}`,
              }}
              title="Hiển thị lớp đối chiếu Chất lượng tập trung (1–5) & Quỹ nghỉ ngơi theo từng ngày"
            >
              <Sparkles size={12} />
              <span>Đối chiếu Chất lượng & Nghỉ</span>
            </button>
          )}
          <div className="text-right text-[12px] font-mono-num min-w-[180px]">
            {hoveredPoint ? (
              <>
                <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {hoveredPoint.date} ·{" "}
                  <span style={{ color: hoveredPoint.tierColor }}>
                    {formatDurationCompact(hoveredPoint.studyMs)}
                  </span>
                </div>
                <div style={{ color: "var(--text-tertiary)" }}>
                  {hoveredPoint.tierName}
                  {hoveredPoint.quality ? ` · Chất lượng ${hoveredPoint.quality}/5` : ""}
                  {hoveredPoint.restMs > 0
                    ? ` · Nghỉ ${formatDurationCompact(hoveredPoint.restMs)}`
                    : ""}
                </div>
              </>
            ) : (
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Rê chuột vào cột để xem chi tiết
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="w-full rounded-2xl p-5 ax-surface">
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto overflow-visible">
          <defs>
            <linearGradient id="axBarGloss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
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

          {chartSeries.map((pt, idx) => {
            const step = innerW / Math.max(1, chartSeries.length);
            const barW = Math.max(5, Math.min(30, step * 0.58));
            const x = padL + idx * step + (step - barW) / 2;
            const h = Math.max(pt.studyMs > 0 ? 4 : 0, (pt.studyMs / yMaxMs) * innerH);
            const y = padT + innerH - h;
            const plannedY = padT + innerH - (pt.plannedMs / yMaxMs) * innerH;
            const hovered = hoveredBarIdx === idx;
            const showTick =
              chartSeries.length <= 14 ||
              idx === 0 ||
              idx === chartSeries.length - 1 ||
              idx % Math.ceil(chartSeries.length / 8) === 0;

            return (
              <g
                key={idx}
                onMouseEnter={() => setHoveredBarIdx(idx)}
                onMouseLeave={() => setHoveredBarIdx(null)}
                onClick={() => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(pt.date)) {
                    onInspectDate(pt.date);
                  }
                }}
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
                  rx={3}
                  fill={pt.studyMs > 0 ? pt.tierColor : "var(--border-subtle)"}
                  opacity={hoveredBarIdx === null || hovered ? 0.94 : 0.34}
                />
                {pt.studyMs > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={3}
                    fill="url(#axBarGloss)"
                    pointerEvents="none"
                    opacity={hoveredBarIdx === null || hovered ? 1 : 0.3}
                  />
                )}
                {pt.plannedMs > 0 && (
                  <line
                    x1={x - 2}
                    x2={x + barW + 2}
                    y1={plannedY}
                    y2={plannedY}
                    stroke="var(--text-primary)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity="0.78"
                  />
                )}
                {showTick && (
                  <text
                    x={padL + idx * step + step / 2}
                    y={chartH - 7}
                    textAnchor="middle"
                    fill={hovered ? "var(--text-primary)" : "var(--text-tertiary)"}
                    fontSize="10"
                    className="font-mono-num"
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}

          {showQualityOverlay && horizon !== "year" && (
            <g pointerEvents="none">
              {chartSeries.map((pt, idx) => {
                const step = innerW / Math.max(1, chartSeries.length);
                const cx = padL + idx * step + step / 2;
                const restH = pt.restMs > 0 ? Math.max(3, (pt.restMs / yMaxMs) * innerH) : 0;
                const restY = padT + innerH - restH;
                const qY =
                  pt.quality !== null
                    ? padT + innerH - ((pt.quality - 0.5) / 5) * innerH
                    : null;
                return (
                  <g key={`ov-${idx}`}>
                    {restH > 0 && (
                      <rect
                        x={cx + Math.min(10, step * 0.16)}
                        y={restY}
                        width={Math.max(3, Math.min(6, step * 0.16))}
                        height={restH}
                        rx={1.5}
                        fill="var(--success)"
                        opacity="0.72"
                      />
                    )}
                    {qY !== null && (
                      <circle
                        cx={cx}
                        cy={qY}
                        r={3.5}
                        fill="var(--success)"
                        stroke="var(--bg-surface)"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {avgSmoothPath && (
            <path
              d={avgSmoothPath}
              fill="none"
              stroke="var(--chart-trend)"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeOpacity="0.82"
              pointerEvents="none"
            />
          )}
          {hoveredBarIdx !== null && avgPoints[hoveredBarIdx] && (
            <circle
              cx={avgPoints[hoveredBarIdx].x}
              cy={avgPoints[hoveredBarIdx].y}
              r={3.5}
              fill="var(--accent)"
              stroke="var(--bg-surface)"
              strokeWidth="1.8"
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
    </section>
  );
});

// ============================================================================
// ISOLATED CHART 2: Subject Breakdown Donut Ring
// ============================================================================
const SubjectDonutBreakdown: React.FC<{
  items: SubjectBreakdownItem[];
  totalStudyMs: number;
  totalDays: number;
}> = React.memo(({ items, totalStudyMs, totalDays }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const segments = useMemo(() => {
    const circ = 2 * Math.PI * 46;
    let offset = 0;
    return items.map((item) => {
      const segLen = Math.max(0, item.shareRatio * circ - 2);
      const dashOffset = -offset;
      offset += item.shareRatio * circ;
      return { item, segLen, dashOffset, circ };
    });
  }, [items]);

  return (
    <div className="lg:col-span-6 flex flex-col gap-3">
      <h2 className="text-[13.5px] font-semibold">Phân bổ theo môn học</h2>
      {items.length === 0 ? (
        <div className="py-8 text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
          Chưa có dữ liệu học trong khoảng thời gian này.
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
          <div className="relative w-[138px] h-[138px] shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r="46"
                fill="none"
                stroke="var(--bg-hover)"
                strokeWidth="11"
              />
              {segments.map(({ item, segLen, dashOffset, circ }, idx) => {
                const isHov = hoveredIdx === idx;
                return (
                  <circle
                    key={item.subjectId ?? "none"}
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke={item.color}
                    strokeWidth={isHov ? "13.5" : "11"}
                    strokeDasharray={`${segLen} ${circ}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    opacity={hoveredIdx === null || isHov ? 1 : 0.35}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="font-mono-num text-[14.5px] font-semibold">
                {hoveredIdx !== null && items[hoveredIdx]
                  ? `${Math.round(items[hoveredIdx].shareRatio * 100)}%`
                  : formatHoursDecimal(totalStudyMs)}
              </span>
              <span
                className="text-[10px] truncate max-w-[80px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                {hoveredIdx !== null && items[hoveredIdx]
                  ? items[hoveredIdx].subjectName
                  : "Tổng kỳ"}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            {items.map((item, idx) => (
              <div
                key={item.subjectId ?? "none"}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="py-2 px-1.5 -mx-1.5 rounded-md flex items-center justify-between gap-3 transition-colors hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: item.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-[13px] truncate">{item.subjectName}</div>
                    <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      {item.sessionCount} phiên
                      {item.weeklyGoalMinutes
                        ? ` · mục tiêu ${formatMinutesCompact(item.weeklyGoalMinutes)}/tuần`
                        : ""}
                    </div>
                    {item.weeklyGoalMinutes && item.weeklyGoalMinutes > 0 && (
                      <div
                        className="mt-1.5 h-[3px] w-full max-w-[180px] rounded-full overflow-hidden"
                        style={{ background: "var(--bg-hover)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (item.studyMs /
                                  (item.weeklyGoalMinutes *
                                    60_000 *
                                    Math.max(1, (totalDays || 7) / 7))) *
                                  100
                              )
                            )}%`,
                            background: item.color,
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="text-[13px] font-medium">
                    {formatDurationCompact(item.studyMs)}
                  </div>
                  <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    {Math.round(item.shareRatio * 100)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

// ============================================================================
// ISOLATED CHART 3: 24-Hour Circadian Peak Focus Rhythm
// ============================================================================
const PeakFocusChart: React.FC<{ hours: number[] }> = React.memo(({ hours }) => {
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number | null>(null);

  const { maxHMs, totalHMs, peakHr } = useMemo(() => {
    const maxVal = Math.max(...hours, 60_000);
    const total = hours.reduce((a, b) => a + b, 0);
    let pk = -1;
    let pkVal = 0;
    hours.forEach((v, idx) => {
      if (v > pkVal) {
        pkVal = v;
        pk = idx;
      }
    });
    return { maxHMs: maxVal, totalHMs: total, peakHr: pk };
  }, [hours]);

  return (
    <section
      className="flex flex-col gap-3 pt-4 border-t"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="flex items-center justify-between gap-4 min-h-[34px]">
        <div>
          <h2 className="text-[13.5px] font-semibold">
            Nhịp tập trung theo khung giờ trong ngày
          </h2>
          <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
            Phân bổ thời gian học thực tế theo 24 giờ địa phương
            {peakHr >= 0 && totalHMs > 0
              ? ` · Khung giờ vàng: ${String(peakHr).padStart(2, "0")}:00–${String((peakHr + 1) % 24).padStart(2, "0")}:00`
              : ""}
          </p>
        </div>
        {hoveredHourIdx !== null && (
          <div className="font-mono-num text-[12px]" style={{ color: "var(--text-primary)" }}>
            {String(hoveredHourIdx).padStart(2, "0")}:00–
            {String((hoveredHourIdx + 1) % 24).padStart(2, "0")}:00 ·{" "}
            <span style={{ color: "var(--accent)" }}>
              {formatDurationCompact(hours[hoveredHourIdx])}
            </span>
          </div>
        )}
      </div>
      <div className="rounded-2xl px-5 py-4 ax-surface">
        <div className="h-[84px] flex items-end gap-1">
          {hours.map((ms, hr) => {
            const pct = ms > 0 ? Math.max(10, (ms / maxHMs) * 100) : 5;
            const isPeak = hr === peakHr && ms > 0;
            const isHov = hoveredHourIdx === hr;
            return (
              <div
                key={hr}
                className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer"
                onMouseEnter={() => setHoveredHourIdx(hr)}
                onMouseLeave={() => setHoveredHourIdx(null)}
              >
                <div
                  className="w-full rounded-t-[3px] transition-all duration-150"
                  style={{
                    height: `${pct}%`,
                    background: isPeak
                      ? "var(--accent)"
                      : ms > 0
                        ? "var(--accent-border)"
                        : "var(--bg-hover)",
                    opacity: hoveredHourIdx === null || isHov ? 1 : 0.38,
                    boxShadow:
                      isPeak || (isHov && ms > 0) ? "0 0 10px var(--accent-glow)" : "none",
                  }}
                />
              </div>
            );
          })}
        </div>
        <div
          className="mt-2 flex justify-between text-[10px] font-mono-num"
          style={{ color: "var(--text-tertiary)" }}
        >
          {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
            <span key={h}>{String(h).padStart(2, "0")}h</span>
          ))}
        </div>
      </div>
    </section>
  );
});

// ============================================================================
// ISOLATED CHART 4: 365-Day Architectural Activity Heatmap (Zero cross-view re-render!)
// ============================================================================
const HeatmapSvgGrid: React.FC<{
  weeks: Array<Array<HeatmapDay | null>>;
  monthCols: Array<{ col: number; label: string }>;
  onHover: (day: HeatmapDay | null) => void;
  onSelect: (date: string) => void;
}> = React.memo(({ weeks, monthCols, onHover, onSelect }) => (
  <svg
    viewBox={`0 0 ${28 + weeks.length * 14.5} 122`}
    className="w-full min-w-[680px] h-auto"
    onMouseLeave={() => onHover(null)}
  >
    {monthCols.map((mc) => (
      <text
        key={`${mc.col}-${mc.label}`}
        x={28 + mc.col * 14.5}
        y={11}
        fill="var(--text-tertiary)"
        fontSize="9.5"
      >
        {mc.label}
      </text>
    ))}
    {[
      [0, "T2"],
      [2, "T4"],
      [4, "T6"],
    ].map(([row, lbl]) => (
      <text
        key={lbl as string}
        x={0}
        y={28 + (row as number) * 14.2}
        fill="var(--text-tertiary)"
        fontSize="9"
      >
        {lbl as string}
      </text>
    ))}
    {weeks.map((week, wIdx) =>
      week.map((day, dIdx) => {
        if (!day) return null;
        return (
          <rect
            key={day.date}
            x={28 + wIdx * 14.5}
            y={19 + dIdx * 14.2}
            width={11.2}
            height={11.2}
            rx={2.2}
            fill={heatColor(day.level)}
            className="cursor-pointer transition-opacity hover:opacity-75"
            onMouseEnter={() => onHover(day)}
            onClick={() => onSelect(day.date)}
          />
        );
      })
    )}
  </svg>
));

const YearActivityHeatmap: React.FC<{
  heatmap: HeatmapDay[];
  year: number;
  onChangeYear: (delta: number) => void;
  onInspectDate: (date: string) => void;
}> = React.memo(({ heatmap, year, onChangeYear, onInspectDate }) => {
  const [hoveredHeat, setHoveredHeat] = useState<HeatmapDay | null>(null);

  const heatmapGrid = useMemo(() => {
    if (heatmap.length === 0) {
      return {
        weeks: [] as Array<Array<HeatmapDay | null>>,
        monthCols: [] as Array<{ col: number; label: string }>,
      };
    }
    const first = new Date(year, 0, 1);
    const startDow = (first.getDay() + 6) % 7;
    const cells: Array<HeatmapDay | null> = Array(startDow).fill(null).concat(heatmap);
    const weeks: Array<Array<HeatmapDay | null>> = [];
    for (let i = 0; i < cells.length; i += 7) {
      const w = cells.slice(i, i + 7);
      while (w.length < 7) w.push(null);
      weeks.push(w);
    }
    const monthCols: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    weeks.forEach((w, colIdx) => {
      const firstReal = w.find((d) => d !== null);
      if (firstReal) {
        const m = Number(firstReal.date.split("-")[1]);
        if (m !== lastMonth) {
          monthCols.push({ col: colIdx, label: `Th${m}` });
          lastMonth = m;
        }
      }
    });
    return { weeks, monthCols };
  }, [heatmap, year]);

  return (
    <section
      className="flex flex-col gap-3 pt-4 border-t"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="flex items-center justify-between gap-4 min-h-[26px]">
        <div className="flex items-center gap-3">
          <h2 className="text-[13.5px] font-semibold">Heatmap hoạt động học tập</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeYear(-1)}
              className="w-6 h-6 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
              aria-label="Năm trước"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="font-mono-num text-[12.5px] px-1">{year}</span>
            <button
              type="button"
              onClick={() => onChangeYear(1)}
              className="w-6 h-6 rounded ax-btn-ghost flex items-center justify-center cursor-pointer"
              aria-label="Năm sau"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="text-[12px] font-mono-num" style={{ color: "var(--text-secondary)" }}>
          {hoveredHeat ? (
            <span>
              {formatDateVietnamese(hoveredHeat.date, "full")} ·{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {formatDurationCompact(hoveredHeat.studyMs)}
              </strong>{" "}
              ({hoveredHeat.tierName})
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              Ít
              {[0, 1, 2, 3, 4].map((l) => (
                <span
                  key={l}
                  className="inline-block w-2.5 h-2.5 rounded-[2px]"
                  style={{ background: heatColor(l) }}
                />
              ))}
              Nhiều
            </span>
          )}
        </div>
      </div>

      <div className="rounded-2xl p-5 overflow-x-auto ax-surface">
        <HeatmapSvgGrid
          weeks={heatmapGrid.weeks}
          monthCols={heatmapGrid.monthCols}
          onHover={setHoveredHeat}
          onSelect={onInspectDate}
        />
      </div>
    </section>
  );
});

// ============================================================================
// ISOLATED SECTION 5: Auditable Session History (Search + Progressive Window)
// ============================================================================
const SessionHistorySection: React.FC<{
  sessions: StudySession[];
  subjectMap: Map<string, Subject>;
  onCreateManual: () => void;
  onEditSession: (s: StudySession) => void;
}> = React.memo(({ sessions, subjectMap, onCreateManual, onEditSession }) => {
  const [sessionSearch, setSessionSearch] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(60);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => {
      const subj = s.subjectId ? subjectMap.get(s.subjectId)?.name ?? "" : "";
      return (
        subj.toLowerCase().includes(q) ||
        s.note.toLowerCase().includes(q) ||
        endReasonLabel(s.endReason).toLowerCase().includes(q)
      );
    });
  }, [sessions, sessionSearch, subjectMap]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [sessionSearch, sessions.length]);

  const displayed = filteredSessions.slice(0, visibleLimit);

  return (
    <section
      className="flex flex-col gap-3 pt-4 border-t"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[13.5px] font-semibold">
          Lịch sử phiên học ({filteredSessions.length})
        </h2>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-tertiary)" }}
            />
            <input
              value={sessionSearch}
              onChange={(e) => setSessionSearch(e.target.value)}
              placeholder="Lọc theo môn học hoặc ghi chú…"
              className="ax-input h-8 pl-8 pr-3 text-[12.5px] w-[240px]"
            />
          </div>
          <button
            type="button"
            onClick={onCreateManual}
            className="ax-btn-subtle h-8 px-3 rounded-md text-[12px] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} /> Ghi thủ công
          </button>
        </div>
      </div>

      {filteredSessions.length === 0 ? (
        <div className="py-8 text-center text-[12.5px]" style={{ color: "var(--text-tertiary)" }}>
          Không có phiên học nào trong khoảng thời gian đã chọn.
        </div>
      ) : (
        <>
          <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            {displayed.map((s) => {
              const subj = s.subjectId ? subjectMap.get(s.subjectId) : null;
              const d = new Date(s.startedAtMs);
              const dateLbl = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
              return (
                <div
                  key={s.id}
                  onClick={() => onEditSession(s)}
                  className="group py-2.5 px-2 hover:bg-[var(--bg-hover)] rounded-md flex items-center justify-between gap-4 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="font-mono-num text-[12px] w-11 shrink-0"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {dateLbl}
                    </span>
                    <span
                      className="font-mono-num text-[12px] w-24 shrink-0"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {formatTimeHM(s.startedAtMs)}–{formatTimeHM(s.endedAtMs)}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: subj?.color ?? "var(--text-tertiary)" }}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] truncate">
                        {subj?.name ?? "Không phân môn"}
                      </div>
                      {s.note && (
                        <div
                          className="text-[11.5px] truncate"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {s.note}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {s.qualityRating && (
                      <span
                        className="text-[11.5px] font-mono-num"
                        style={{ color: "var(--accent)" }}
                      >
                        {s.qualityRating}/5
                      </span>
                    )}
                    <span
                      className="text-[11px] px-1.5 py-0.5 rounded"
                      style={{ background: "var(--bg-hover)", color: "var(--text-tertiary)" }}
                    >
                      {endReasonLabel(s.endReason)}
                    </span>
                    <span className="font-mono-num text-[13px] font-medium w-16 text-right">
                      {formatDurationCompact(s.totalActiveMs)}
                    </span>
                    <Pencil
                      size={12.5}
                      className="opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ color: "var(--text-tertiary)" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {filteredSessions.length > visibleLimit && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 80)}
                className="ax-btn-subtle h-8 px-4 rounded-lg text-[12px] cursor-pointer"
              >
                Hiển thị thêm ({filteredSessions.length - visibleLimit} phiên nữa)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
});

// ============================================================================
// MAIN ANALYTICS VIEW (Container orchestrator — zero hover state!)
// ============================================================================
export const AnalyticsView: React.FC<{ isActive?: boolean }> = React.memo(({ isActive = true }) => {
  const { subjects, standards, dataVersion } = useAppData();
  const { notify } = useUiShell();
  const [horizon, setHorizon] = useState<Horizon>("30d");
  const [customStart, setCustomStart] = useState(() => shiftDateISO(todayISO(), -13));
  const [customEnd, setCustomEnd] = useState(() => todayISO());
  const [subjectFilter, setSubjectFilter] = useState<string>("");
  const [heatmapYear, setHeatmapYear] = useState(() => new Date().getFullYear());
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);

  const dirtyRef = useRef(true);
  const lastLoadedVersionRef = useRef(-1);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const { startDate, endDate } = useMemo(() => {
    const today = todayISO();
    const [y, m] = today.split("-").map(Number);
    if (horizon === "7d") return { startDate: shiftDateISO(today, -6), endDate: today };
    if (horizon === "30d") return { startDate: shiftDateISO(today, -29), endDate: today };
    if (horizon === "month") {
      return { startDate: `${y}-${String(m).padStart(2, "0")}-01`, endDate: today };
    }
    if (horizon === "custom") {
      const s = customStart <= customEnd ? customStart : customEnd;
      const e = customStart <= customEnd ? customEnd : customStart;
      return { startDate: s, endDate: e };
    }
    return { startDate: `${y}-01-01`, endDate: today };
  }, [horizon, customStart, customEnd]);

  const loadAnalytics = useCallback(async () => {
    try {
      const [rep, hm, sess] = await Promise.all([
        api.getAnalyticsReport(startDate, endDate, subjectFilter || null),
        api.getYearHeatmap(heatmapYear),
        api.listSessions(startDate, endDate, subjectFilter || null),
      ]);
      setReport(rep);
      setHeatmap(hm);
      setSessions(sess);
      dirtyRef.current = false;
    } catch (err) {
      notify(String(err), "error");
    }
  }, [startDate, endDate, subjectFilter, heatmapYear, notify]);

  // Refetch when query parameters change while active (or mark dirty when hidden)
  useEffect(() => {
    dirtyRef.current = true;
    if (isActive) {
      lastLoadedVersionRef.current = dataVersion;
      loadAnalytics();
    }
  }, [loadAnalytics, isActive]);

  // Defer background dataVersion updates until tab becomes visible again
  useEffect(() => {
    if (dataVersion !== lastLoadedVersionRef.current) {
      dirtyRef.current = true;
      if (isActive) {
        lastLoadedVersionRef.current = dataVersion;
        loadAnalytics();
      }
    }
  }, [dataVersion, isActive, loadAnalytics]);

  const chartSeries = useMemo<ChartPoint[]>(() => {
    if (!report) return [];
    const pts = report.dailyPoints;
    if (pts.length <= 45) {
      return pts.map((p, idx) => {
        const wStart = Math.max(0, idx - 6);
        const slice = pts.slice(wStart, idx + 1);
        const avgMs = slice.reduce((a, b) => a + b.studyMs, 0) / slice.length;
        return {
          label: formatDateVietnamese(p.date, "short"),
          sublabel: formatDateVietnamese(p.date, "weekday"),
          date: p.date,
          studyMs: p.studyMs,
          plannedMs: p.plannedMinutes * 60_000,
          restMs: p.restMs,
          tierName: p.tierName,
          tierColor: p.tierColor,
          quality: p.qualityRating,
          avgMs,
        };
      });
    }
    const buckets: ChartPoint[] = [];
    for (let i = 0; i < pts.length; i += 7) {
      const chunk = pts.slice(i, i + 7);
      const studyMs = chunk.reduce((a, b) => a + b.studyMs, 0);
      const plannedMs = chunk.reduce((a, b) => a + b.plannedMinutes * 60_000, 0);
      const restMs = chunk.reduce((a, b) => a + b.restMs, 0);
      const metCount = chunk.filter((c) => c.isTargetMet).length;
      buckets.push({
        label: formatDateVietnamese(chunk[0].date, "short"),
        sublabel: `${chunk.length} ngày`,
        date: `${chunk[0].date} → ${chunk[chunk.length - 1].date}`,
        studyMs,
        plannedMs,
        restMs,
        tierName: `${metCount}/${chunk.length} ngày đạt mục tiêu`,
        tierColor: metCount >= Math.ceil(chunk.length / 2) ? "#0EA5E9" : "#38BDF8",
        quality: null,
        avgMs: studyMs,
      });
    }
    return buckets.map((b, i) => {
      const sl = buckets.slice(Math.max(0, i - 3), i + 1);
      return { ...b, avgMs: sl.reduce((a, x) => a + x.studyMs, 0) / sl.length };
    });
  }, [report]);

  const handleChangeYear = useCallback((delta: number) => {
    setHeatmapYear((y) => y + delta);
  }, []);

  const handleCreateManual = useCallback(() => {
    setEditingSession(null);
    setSessionModalOpen(true);
  }, []);

  const handleEditSession = useCallback((s: StudySession) => {
    setEditingSession(s);
    setSessionModalOpen(true);
  }, []);

  return (
    <div
      className="h-full overflow-y-auto"
      style={{ backgroundImage: "var(--bg-canvas-glow)" }}
    >
      <div className="max-w-[1320px] mx-auto px-8 xl:px-10 py-6 flex flex-col gap-7 pb-10">
        {/* Header + Controls */}
        <div
          className="pb-5 border-b flex flex-wrap items-center justify-between gap-4"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em]">Phân tích hiệu suất</h1>
            <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
              {startDate} → {endDate}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {standards.some((s) => s.startDate || s.endDate) && (
              <select
                value=""
                onChange={(e) => {
                  const found = standards.find((s) => s.id === e.target.value);
                  if (found) {
                    const today = todayISO();
                    setCustomStart(found.startDate ?? shiftDateISO(today, -29));
                    setCustomEnd(found.endDate ?? today);
                    setHorizon("custom");
                  }
                }}
                className="ax-input h-8 px-2.5 text-[12px]"
                title="Chọn nhanh khoảng thời gian theo giai đoạn"
              >
                <option value="">Nhảy tới giai đoạn…</option>
                {standards
                  .filter((s) => s.startDate || s.endDate)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            )}

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="ax-input h-8 px-2.5 text-[12.5px]"
            >
              <option value="">Tất cả môn học</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <div
              className="p-0.5 rounded-lg flex items-center gap-0.5"
              style={{ background: "var(--bg-surface)", border: "1px solid var(--border-hairline)" }}
            >
              {(
                [
                  ["7d", "7 ngày"],
                  ["30d", "30 ngày"],
                  ["month", "Tháng"],
                  ["year", "Năm"],
                  ["custom", "Tùy chỉnh"],
                ] as Array<[Horizon, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setHorizon(id)}
                  className="ax-segment-btn h-7 px-2.5 rounded-md text-[12px] cursor-pointer"
                  style={{
                    background: horizon === id ? "var(--bg-active)" : "transparent",
                    color: horizon === id ? "var(--text-primary)" : "var(--text-secondary)",
                    fontWeight: horizon === id ? 500 : 400,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {horizon === "custom" && (
              <div className="flex items-center gap-1.5 text-[12px]">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="ax-input h-8 px-2 font-mono-num text-[12px]"
                />
                <span style={{ color: "var(--text-tertiary)" }}>→</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="ax-input h-8 px-2 font-mono-num text-[12px]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Editorial KPI Ribbon */}
        {report && (
          <section
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 lg:gap-0 lg:divide-x pb-6 border-b"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div className="lg:pr-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em] flex items-center gap-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Clock size={11.5} /> Tổng thời gian
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {formatDurationCompact(report.totalStudyMs)}
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                {report.activeDays} ngày có học
              </div>
            </div>

            <div className="lg:px-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em]"
                style={{ color: "var(--text-tertiary)" }}
              >
                TB mỗi ngày
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {formatDurationCompact(report.avgDailyMs)}
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Ngày học: {formatDurationCompact(report.avgActiveDayMs)}
              </div>
            </div>

            <div className="lg:px-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em] flex items-center gap-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Target size={11.5} /> Đạt mục tiêu
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {Math.round(report.targetHitRate * 100)}%
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                {report.targetMetDays} ngày đạt ngưỡng
              </div>
            </div>

            <div className="lg:px-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em] flex items-center gap-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Flame size={11.5} /> Chuỗi hiện tại
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {report.currentStreakDays} ngày
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Đỉnh: {report.bestDayMs > 0 ? formatDurationCompact(report.bestDayMs) : "—"}
              </div>
            </div>

            <div className="lg:px-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em] flex items-center gap-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Sparkles size={11.5} /> Chất lượng TB
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {report.avgQuality !== null ? `${report.avgQuality.toFixed(1)}/5` : "—"}
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Tự đánh giá độc lập
              </div>
            </div>

            <div className="lg:pl-5">
              <div
                className="text-[11px] uppercase tracking-[0.06em] flex items-center gap-1"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Coffee size={11.5} /> Quỹ nghỉ ngơi
              </div>
              <div className="mt-1.5 text-[22px] font-medium font-mono-num">
                {formatDurationCompact(report.totalRestMs)}
              </div>
              <div className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                Trong kỳ chọn
              </div>
            </div>
          </section>
        )}

        <DurationTrendChart
          chartSeries={chartSeries}
          horizon={horizon}
          onInspectDate={setInspectedDate}
        />

        {report && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <SubjectDonutBreakdown
              items={report.subjectBreakdown}
              totalStudyMs={report.totalStudyMs}
              totalDays={report.totalDays}
            />

            <div
              className="lg:col-span-6 lg:pl-8 lg:border-l flex flex-col gap-6"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div>
                <h2 className="text-[13.5px] font-semibold mb-3">Phân bố mức đánh giá</h2>
                <div className="flex flex-col gap-2.5">
                  {report.tierDistribution.map((td) => (
                    <div key={td.tierName} className="flex items-center gap-3 text-[12.5px]">
                      <span className="w-28 truncate" style={{ color: "var(--text-secondary)" }}>
                        {td.tierName}
                      </span>
                      <div
                        className="flex-1 h-2 rounded-full overflow-hidden"
                        style={{ background: "var(--bg-hover)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, td.shareRatio * 100)}%`,
                            background: td.color,
                          }}
                        />
                      </div>
                      <span
                        className="w-16 text-right font-mono-num text-[12px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {td.daysCount} ngày
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-5 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                <h2 className="text-[13.5px] font-semibold mb-3">Kế hoạch vs Thực tế</h2>
                <div className="grid grid-cols-3 gap-3 text-[12.5px]">
                  <div>
                    <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      Đã lên lịch
                    </div>
                    <div className="font-mono-num text-[15px] font-medium mt-0.5">
                      {formatMinutesCompact(report.plannedTotalMinutes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      Thực tế học
                    </div>
                    <div className="font-mono-num text-[15px] font-medium mt-0.5">
                      {formatMinutesCompact(report.actualTotalMinutes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                      Tỷ lệ thực hiện
                    </div>
                    <div
                      className="font-mono-num text-[15px] font-medium mt-0.5"
                      style={{ color: "var(--accent)" }}
                    >
                      {report.plannedTotalMinutes > 0
                        ? `${Math.round((report.actualTotalMinutes / report.plannedTotalMinutes) * 100)}%`
                        : "—"}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {report && report.hourlyDistributionMs && report.hourlyDistributionMs.length === 24 && (
          <PeakFocusChart hours={report.hourlyDistributionMs} />
        )}

        <YearActivityHeatmap
          heatmap={heatmap}
          year={heatmapYear}
          onChangeYear={handleChangeYear}
          onInspectDate={setInspectedDate}
        />

        {report && report.phaseComparisons.length > 0 && (
          <section
            className="flex flex-col gap-3 pt-4 border-t"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <h2 className="text-[13.5px] font-semibold">Thống kê theo giai đoạn tiêu chuẩn</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr
                    className="border-b text-[11px] uppercase tracking-[0.05em]"
                    style={{ borderColor: "var(--border-hairline)", color: "var(--text-tertiary)" }}
                  >
                    <th className="py-2 font-medium">Giai đoạn</th>
                    <th className="py-2 font-medium">Khoảng ngày</th>
                    <th className="py-2 font-medium text-right">Ngày học</th>
                    <th className="py-2 font-medium text-right">Tổng giờ</th>
                    <th className="py-2 font-medium text-right">TB/ngày học</th>
                    <th className="py-2 font-medium text-right">Đạt mục tiêu</th>
                    <th className="py-2 font-medium text-right">Chất lượng TB</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
                  {report.phaseComparisons.map((pc) => (
                    <tr key={pc.standardId}>
                      <td className="py-2.5 font-medium">{pc.standardName}</td>
                      <td
                        className="py-2.5 font-mono-num text-[12px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {pc.dateRangeLabel}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">{pc.activeDays}</td>
                      <td className="py-2.5 text-right font-mono-num font-medium">
                        {formatHoursDecimal(pc.totalStudyMs)}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        {formatDurationCompact(pc.avgDailyMs)}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        {Math.round(pc.targetHitRate * 100)}%
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        {pc.avgQuality !== null ? `${pc.avgQuality.toFixed(1)}/5` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <SessionHistorySection
          sessions={sessions}
          subjectMap={subjectMap}
          onCreateManual={handleCreateManual}
          onEditSession={handleEditSession}
        />
      </div>

      <SessionEditModal
        open={sessionModalOpen}
        session={editingSession}
        onClose={() => setSessionModalOpen(false)}
        onSaved={loadAnalytics}
      />

      <DayInspectorDrawer
        date={inspectedDate}
        onClose={() => setInspectedDate(null)}
        onChanged={loadAnalytics}
      />
    </div>
  );
});

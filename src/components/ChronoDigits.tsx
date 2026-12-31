import React from "react";
import { formatClockHMS } from "@/lib/format";

interface ChronoDigitsProps {
  ms: number;
  running: boolean;
  minuteSweep: number; // 0..1 continuous sweep
  size?: "hero" | "zen" | "mini";
  onClick?: () => void;
  title?: string;
}

const DigitSlot: React.FC<{ char: string; muted?: boolean; weight?: number }> = ({
  char,
  muted,
  weight,
}) => (
  <span
    className="inline-flex justify-center overflow-hidden align-baseline"
    style={{
      width: "0.61em",
      color: muted ? "var(--text-secondary)" : "var(--text-primary)",
      fontWeight: weight,
    }}
  >
    <span key={char} className="ax-digit-roll">
      {char}
    </span>
  </span>
);

/**
 * Shallow 60-tick precision horological horizon arc (Leica / Braun chronometer inspired).
 * Hairline architectural graduations that softly illuminate sequentially as each second sweeps.
 */
const PrecisionHorizonArc: React.FC<{ running: boolean; minuteSweep: number; wide: boolean }> = ({
  running,
  minuteSweep,
  wide,
}) => {
  const width = wide ? 380 : 310;
  const height = 28;
  const ticks = 60;
  const activeTick = Math.floor(minuteSweep * ticks);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="mb-1.5 overflow-visible select-none pointer-events-none"
      aria-hidden="true"
    >
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const t = i / ticks; // 0..1
        // Gentle symmetric arch: highest in center, dipping 9px at edges
        const x = 8 + t * (width - 16);
        const arch = Math.pow(t - 0.5, 2) * 34;
        const isMajor = i % 5 === 0;
        const tickH = isMajor ? 8.5 : 4.5;
        const y1 = 4 + arch;
        const y2 = y1 + tickH;
        const lit = running && i <= activeTick;
        const isHead = running && i === activeTick;
        return (
          <line
            key={i}
            x1={x.toFixed(1)}
            x2={x.toFixed(1)}
            y1={y1.toFixed(1)}
            y2={y2.toFixed(1)}
            stroke={
              isHead
                ? "var(--accent-strong)"
                : lit
                  ? "var(--accent)"
                  : isMajor
                    ? "var(--border-strong)"
                    : "var(--border-hairline)"
            }
            strokeWidth={isHead ? 1.8 : isMajor ? 1.15 : 0.85}
            strokeLinecap="round"
            opacity={lit ? (isHead ? 1 : 0.75) : isMajor ? 0.65 : 0.45}
          />
        );
      })}
    </svg>
  );
};

export const ChronoDigits: React.FC<ChronoDigitsProps> = ({
  ms,
  running,
  minuteSweep,
  size = "hero",
  onClick,
  title,
}) => {
  const { h, m, s } = formatClockHMS(ms);
  const fontSize =
    size === "zen"
      ? "clamp(84px, 12vw, 128px)"
      : size === "mini"
        ? "19px"
        : "clamp(66px, 8.6vw, 98px)";

  return (
    <div className="relative flex flex-col items-center">
      {/* Ultra-minimal Swiss horological precision halo exclusively in Zen Focus Mode */}
      {size === "zen" && (
        <svg
          width="520"
          height="210"
          viewBox="0 0 520 210"
          className="pointer-events-none select-none absolute -top-9 left-1/2 -translate-x-1/2 opacity-65"
          aria-hidden="true"
        >
          <path
            d="M 48 188 A 218 218 0 0 1 472 188"
            fill="none"
            stroke="var(--border-hairline)"
            strokeWidth="1"
            strokeDasharray="2 6"
          />
          <path
            d="M 74 192 A 192 192 0 0 1 446 192"
            fill="none"
            stroke={running ? "var(--accent-border)" : "var(--border-hairline)"}
            strokeWidth="1"
          />
        </svg>
      )}

      {size !== "mini" && (
        <PrecisionHorizonArc
          running={running}
          minuteSweep={minuteSweep}
          wide={size === "zen"}
        />
      )}

      <button
        type="button"
        onClick={onClick}
        title={title}
        className="font-clock select-none leading-none tracking-[-0.03em] bg-transparent border-0 p-0 inline-flex items-baseline"
        style={{
          fontSize,
          cursor: onClick ? "pointer" : "default",
        }}
      >
        {h.split("").map((ch, i) => (
          <DigitSlot key={`h${i}`} char={ch} weight={500} />
        ))}
        <span
          className="mx-[0.04em] transition-colors duration-300"
          style={{
            color: running ? "var(--accent)" : "var(--text-tertiary)",
            fontWeight: 400,
          }}
        >
          :
        </span>
        {m.split("").map((ch, i) => (
          <DigitSlot key={`m${i}`} char={ch} weight={500} />
        ))}
        <span
          className="mx-[0.04em]"
          style={{
            color: "var(--text-tertiary)",
            opacity: 0.72,
            fontWeight: 300,
          }}
        >
          :
        </span>
        {s.split("").map((ch, i) => (
          <DigitSlot key={`s${i}`} char={ch} muted weight={400} />
        ))}
      </button>

      {/* Spring-Drive silky 60-second luminous filament */}
      {size !== "mini" && (
        <div
          className="mt-4 relative overflow-hidden rounded-full transition-opacity duration-500"
          style={{
            width: size === "zen" ? 268 : 212,
            height: 2,
            background: "var(--border-hairline)",
            opacity: running ? 1 : 0.25,
          }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.max(2, minuteSweep * 100)}%`,
              background: running
                ? "linear-gradient(90deg, transparent 0%, var(--accent-soft) 30%, var(--accent) 100%)"
                : "var(--border-subtle)",
              boxShadow: running ? "0 0 10px var(--accent)" : "none",
            }}
          />
        </div>
      )}
    </div>
  );
};

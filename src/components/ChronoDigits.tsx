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
 * Shallow 60-tick precision horizon arc bathed in glacial Water-Breathing cyan.
 */
const PrecisionHorizonArc: React.FC<{ running: boolean; minuteSweep: number; wide: boolean }> = ({
  running,
  minuteSweep,
  wide,
}) => {
  const width = wide ? 390 : 320;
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
        const t = i / ticks;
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
            strokeWidth={isHead ? 1.9 : isMajor ? 1.15 : 0.85}
            strokeLinecap="round"
            opacity={lit ? (isHead ? 1 : 0.82) : isMajor ? 0.65 : 0.45}
          />
        );
      })}
    </svg>
  );
};

/**
 * Restrained ukiyo-e Water-Breathing (Mizu no Kokyū) flowing ink-wave motif:
 * Twin sweeping calligraphic currents + delicate mist droplets behind the chronograph.
 */
const WaterBreathingBackdrop: React.FC<{ running: boolean; zen: boolean }> = ({ running, zen }) => (
  <svg
    viewBox="0 0 680 180"
    className={`pointer-events-none select-none absolute left-1/2 -translate-x-1/2 transition-opacity duration-700 ${
      running ? "animate-water-drift" : ""
    }`}
    style={{
      top: zen ? -24 : -12,
      width: zen ? 680 : 560,
      height: zen ? 196 : 162,
      opacity: running ? 0.92 : 0.52,
    }}
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="knyWaveStroke" x1="0%" y1="50%" x2="100%" y2="50%">
        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
        <stop offset="22%" stopColor="#38BDF8" stopOpacity="0.45" />
        <stop offset="50%" stopColor="#7DD3FC" stopOpacity="0.7" />
        <stop offset="78%" stopColor="#0EA5E9" stopOpacity="0.42" />
        <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="knyWaveFine" x1="0%" y1="50%" x2="100%" y2="50%">
        <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0" />
        <stop offset="30%" stopColor="#7DD3FC" stopOpacity="0.34" />
        <stop offset="70%" stopColor="#38BDF8" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
      </linearGradient>
    </defs>

    {/* Primary calligraphic water crest sweep */}
    <path
      d="M 24 128 C 102 128, 134 52, 214 58 C 276 63, 294 126, 360 124 C 428 122, 456 48, 536 56 C 594 62, 622 112, 660 110"
      stroke="url(#knyWaveStroke)"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
    {/* Secondary trailing foam ribbon */}
    <path
      d="M 46 140 C 122 138, 152 72, 224 76 C 288 80, 306 138, 374 136 C 444 134, 472 68, 548 74 C 600 78, 628 120, 656 120"
      stroke="url(#knyWaveFine)"
      strokeWidth="1.05"
      strokeLinecap="round"
    />
    {/* Stylized ukiyo-e curl accents at left & right flanks */}
    <path
      d="M 106 94 C 94 82, 104 66, 120 71 C 129 74, 130 85, 121 89"
      stroke="var(--wave-primary)"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <path
      d="M 564 82 C 578 70, 594 78, 588 92 C 584 100, 574 99, 572 91"
      stroke="var(--wave-primary)"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    {/* Floating crystal water spray droplets */}
    <circle cx="146" cy="50" r="2.1" fill="#7DD3FC" opacity="0.65" />
    <circle cx="164" cy="40" r="1.25" fill="#38BDF8" opacity="0.55" />
    <circle cx="92" cy="108" r="1.4" fill="#38BDF8" opacity="0.45" />
    <circle cx="516" cy="42" r="2.2" fill="#7DD3FC" opacity="0.65" />
    <circle cx="538" cy="34" r="1.2" fill="#38BDF8" opacity="0.5" />
    <circle cx="598" cy="104" r="1.6" fill="#7DD3FC" opacity="0.5" />
  </svg>
);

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
      {size !== "mini" && <WaterBreathingBackdrop running={running} zen={size === "zen"} />}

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
        className="relative font-clock select-none leading-none tracking-[-0.03em] bg-transparent border-0 p-0 inline-flex items-baseline"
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

      {/* Spring-Drive luminous Water-Current 60s filament */}
      {size !== "mini" && (
        <div
          className="mt-4 relative overflow-hidden rounded-full transition-opacity duration-500"
          style={{
            width: size === "zen" ? 268 : 212,
            height: 2.5,
            background: "var(--border-hairline)",
            opacity: running ? 1 : 0.3,
          }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.max(2, minuteSweep * 100)}%`,
              background: running
                ? "linear-gradient(90deg, transparent 0%, var(--accent-soft) 28%, var(--accent) 85%, #bae6fd 100%)"
                : "var(--border-subtle)",
              boxShadow: running ? "0 0 12px var(--accent)" : "none",
            }}
          />
        </div>
      )}
    </div>
  );
};

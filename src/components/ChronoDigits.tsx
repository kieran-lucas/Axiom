import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatClockHMS } from "@/lib/format";

interface ChronoDigitsProps {
  ms: number;
  running: boolean;
  sweepAnchorMs: number;
  sweepAnchorPerf: number;
  size?: "hero" | "zen" | "mini";
  onClick?: () => void;
  title?: string;
}

const DigitSlot: React.FC<{ char: string; muted?: boolean; weight?: number }> = React.memo(
  ({ char, muted, weight }) => (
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
  )
);

/**
 * Shallow 60-tick precision horizon arc bathed in glacial cyan.
 * Crisp static coordinates; 1Hz updates light each passing second cleanly without blinking or dots.
 */
const PrecisionHorizonArc: React.FC<{ running: boolean; second: number; wide: boolean }> =
  React.memo(({ running, second, wide }) => {
    const width = wide ? 420 : 344;
    const height = 28;
    const ticks = 60;

    const geometry = useMemo(() => {
      return Array.from({ length: ticks + 1 }, (_, i) => {
        const t = i / ticks;
        const x = (8 + t * (width - 16)).toFixed(1);
        const arch = Math.pow(t - 0.5, 2) * 34;
        const isMajor = i % 5 === 0;
        const tickH = isMajor ? 8.5 : 4.5;
        const y1 = (4 + arch).toFixed(1);
        const y2 = (4 + arch + tickH).toFixed(1);
        return { i, x, y1, y2, isMajor };
      });
    }, [width]);

    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="mb-1.5 overflow-visible select-none pointer-events-none"
        aria-hidden="true"
      >
        {geometry.map(({ i, x, y1, y2, isMajor }) => {
          const lit = running && i <= second;
          const isHead = running && i === second;
          return (
            <line
              key={i}
              x1={x}
              x2={x}
              y1={y1}
              y2={y2}
              stroke={
                isHead
                  ? "var(--accent-strong)"
                  : lit
                    ? "var(--accent)"
                    : isMajor
                      ? "var(--border-strong)"
                      : "var(--border-hairline)"
              }
              strokeWidth={isHead ? 2 : isMajor ? 1.15 : 0.85}
              strokeLinecap="round"
              opacity={lit ? (isHead ? 1 : 0.84) : isMajor ? 0.65 : 0.45}
            />
          );
        })}
      </svg>
    );
  });

export const ChronoDigits: React.FC<ChronoDigitsProps> = React.memo(
  ({ ms, running, sweepAnchorMs, sweepAnchorPerf, size = "hero", onClick, title }) => {
    const { h, m, s } = formatClockHMS(ms);
    const currentSec = parseInt(s, 10) || 0;
    const filamentRef = useRef<HTMLDivElement | null>(null);
    const prevRunningRef = useRef(running);
    const [pulseKey, setPulseKey] = useState(0);

    useEffect(() => {
      if (running && !prevRunningRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevRunningRef.current = running;
    }, [running]);

    // Pure-GPU Spring-Drive 60s filament — ZERO React re-renders!
    useEffect(() => {
      const el = filamentRef.current;
      if (!el || size === "mini") return;
      if (!running) {
        const staticRatio = Math.max(0.02, (sweepAnchorMs % 60_000) / 60_000);
        el.style.transform = `scaleX(${staticRatio.toFixed(4)})`;
        return;
      }

      let rafId = 0;
      const drive = () => {
        if (document.visibilityState === "visible" && filamentRef.current) {
          const liveMs = sweepAnchorMs + Math.max(0, performance.now() - sweepAnchorPerf);
          const ratio = Math.max(0.015, (liveMs % 60_000) / 60_000);
          filamentRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
        }
        rafId = window.requestAnimationFrame(drive);
      };
      rafId = window.requestAnimationFrame(drive);
      return () => window.cancelAnimationFrame(rafId);
    }, [running, sweepAnchorMs, sweepAnchorPerf, size]);

    const fontSize =
      size === "zen"
        ? "clamp(88px, 12vw, 136px)"
        : size === "mini"
          ? "19px"
          : "clamp(70px, 8.6vw, 108px)";

    return (
      <div className="relative flex flex-col items-center">
        {/* One-shot 100% compositor-only water-ring wave when starting a session */}
        {size !== "mini" && pulseKey > 0 && (
          <span
            key={pulseKey}
            className="ax-start-aura pointer-events-none select-none absolute top-1/2 left-1/2 rounded-full"
            aria-hidden="true"
          />
        )}

        {size === "zen" && (
          <svg
            width="540"
            height="214"
            viewBox="0 0 540 214"
            className="pointer-events-none select-none absolute -top-9 left-1/2 -translate-x-1/2 opacity-65"
            aria-hidden="true"
          >
            <path
              d="M 48 190 A 226 226 0 0 1 492 190"
              fill="none"
              stroke="var(--border-hairline)"
              strokeWidth="1"
              strokeDasharray="2 6"
            />
            <path
              d="M 74 194 A 200 200 0 0 1 466 194"
              fill="none"
              stroke={running ? "var(--accent-border)" : "var(--border-hairline)"}
              strokeWidth="1"
            />
          </svg>
        )}

        {size !== "mini" && (
          <PrecisionHorizonArc
            running={running}
            second={currentSec}
            wide={size === "zen"}
          />
        )}

        <button
          type="button"
          onClick={onClick}
          title={title}
          className="relative font-clock select-none leading-none tracking-[-0.03em] bg-transparent border-0 p-0 inline-flex items-baseline transition-transform duration-150 active:scale-[0.988]"
          style={{
            fontSize,
            cursor: onClick ? "pointer" : "default",
            textShadow: "0 2px 18px var(--bg-canvas)",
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

        {/* Pure-GPU Spring-Drive 60s filament (transform: scaleX only!) */}
        {size !== "mini" && (
          <div
            className="mt-4 relative overflow-hidden rounded-full transition-opacity duration-500"
            style={{
              width: size === "zen" ? 296 : 236,
              height: 2.5,
              background: "var(--border-hairline)",
              opacity: running ? 1 : 0.3,
            }}
          >
            <div
              ref={filamentRef}
              className="w-full h-full rounded-full origin-left"
              style={{
                transform: "scaleX(0.02)",
                willChange: "transform",
                background: running
                  ? "linear-gradient(90deg, transparent 0%, var(--accent-soft) 24%, var(--accent) 82%, #bae6fd 100%)"
                  : "var(--border-subtle)",
                boxShadow: running ? "0 0 12px var(--accent)" : "none",
              }}
            />
          </div>
        )}
      </div>
    );
  }
);

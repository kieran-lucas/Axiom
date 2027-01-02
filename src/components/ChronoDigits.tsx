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

/**
 * True silky dual-track mechanical odometer digit.
 * Outgoing digit glides upward and fades simultaneously as incoming digit rises into place —
 * 100% GPU compositor (transform + opacity only), zero DOM unmount snap, zero blur!
 */
const OdometerDigit: React.FC<{
  char: string;
  secondary?: boolean;
}> = React.memo(({ char, secondary = false }) => {
  const [slot, setSlot] = useState<{ cur: string; prev: string | null; seq: number }>({
    cur: char,
    prev: null,
    seq: 0,
  });

  useEffect(() => {
    setSlot((s) => {
      if (s.cur === char) return s;
      return { cur: char, prev: s.cur, seq: s.seq + 1 };
    });
  }, [char]);

  const cls = secondary ? "ax-chrono-digit-sec" : "ax-chrono-digit-main";

  return (
    <span
      className="relative inline-flex justify-center overflow-hidden align-baseline"
      style={{
        width: "0.605em",
        height: "1.06em",
        lineHeight: "1.06em",
      }}
    >
      {slot.prev !== null && (
        <span
          key={`out-${slot.seq}`}
          aria-hidden="true"
          className={`ax-odo-out ${cls} absolute inset-0 inline-flex items-center justify-center pointer-events-none`}
        >
          {slot.prev}
        </span>
      )}
      <span
        key={`in-${slot.seq}`}
        className={`${slot.seq > 0 ? "ax-odo-in" : ""} ${cls} inline-flex items-center justify-center w-full`}
      >
        {slot.cur}
      </span>
    </span>
  );
});

/**
 * Sculpted stacked micro-diamond horological separator (Honkai: Star Rail / Grand Seiko style).
 */
const DiamondColon: React.FC<{ running: boolean; subtle?: boolean }> = React.memo(
  ({ running, subtle = false }) => (
    <span
      aria-hidden="true"
      className="inline-flex flex-col items-center justify-center self-center mx-[0.09em] gap-[0.16em] transition-opacity duration-500"
      style={{
        opacity: subtle ? (running ? 0.62 : 0.34) : running ? 0.94 : 0.5,
        transform: subtle ? "translateY(0.06em)" : "translateY(-0.04em)",
      }}
    >
      <span
        className={`block rotate-45 rounded-[1px] transition-all duration-500 ${
          running && !subtle ? "ax-diamond-pulse" : ""
        }`}
        style={{
          width: subtle ? "0.075em" : "0.095em",
          height: subtle ? "0.075em" : "0.095em",
          background: running ? "var(--accent)" : "var(--text-tertiary)",
          boxShadow: running && !subtle ? "0 0 10px var(--accent)" : "none",
        }}
      />
      <span
        className={`block rotate-45 rounded-[1px] transition-all duration-500 ${
          running && !subtle ? "ax-diamond-pulse" : ""
        }`}
        style={{
          width: subtle ? "0.075em" : "0.095em",
          height: subtle ? "0.075em" : "0.095em",
          background: running ? "var(--accent)" : "var(--text-tertiary)",
          boxShadow: running && !subtle ? "0 0 10px var(--accent)" : "none",
          animationDelay: "180ms",
        }}
      />
    </span>
  )
);

/**
 * Celestial Water-Breathing Precision Astrolabe Arc.
 * Pure 120Hz GPU sweep along a quadratic Bézier horizon curve — ZERO React re-renders per frame.
 */
interface CelestialArcProps {
  wide: boolean;
  running: boolean;
  arcProgressRef: React.RefObject<SVGPathElement | null>;
  reticleRef: React.RefObject<SVGGElement | null>;
  arcPathLengthRef: React.MutableRefObject<number>;
}

const CelestialAstrolabeArc: React.FC<CelestialArcProps> = React.memo(
  ({ wide, running, arcProgressRef, reticleRef, arcPathLengthRef }) => {
    const w = wide ? 500 : 412;
    const h = 40;
    const x0 = 24;
    const x1 = w - 24;
    const xm = w / 2;
    const yEdge = 32;
    const yCtrl = 2; // Apex at t=0.5 is 0.25*32 + 0.5*2 + 0.25*32 = 17

    const mainArcD = `M ${x0} ${yEdge} Q ${xm} ${yCtrl} ${x1} ${yEdge}`;
    const upperHairlineD = `M ${x0 + 26} ${yEdge - 7} Q ${xm} ${yCtrl - 4.5} ${x1 - 26} ${yEdge - 7}`;

    const ticks = useMemo(() => {
      const out: {
        i: number;
        x: number;
        y: number;
        nx: number;
        ny: number;
        cardinal: boolean;
        major: boolean;
      }[] = [];
      const total = 60;
      for (let i = 0; i <= total; i++) {
        const t = i / total;
        const omt = 1 - t;
        const x = omt * omt * x0 + 2 * omt * t * xm + t * t * x1;
        const y = omt * omt * yEdge + 2 * omt * t * yCtrl + t * t * yEdge;
        // Tangent derivative of quadratic Bézier
        const dx = 2 * omt * (xm - x0) + 2 * t * (x1 - xm);
        const dy = 2 * omt * (yCtrl - yEdge) + 2 * t * (yEdge - yCtrl);
        const len = Math.hypot(dx, dy) || 1;
        // Outward normal (pointing upward)
        const nx = dy / len;
        const ny = -dx / len;
        out.push({
          i,
          x,
          y,
          nx,
          ny,
          cardinal: i % 15 === 0,
          major: i % 5 === 0,
        });
      }
      return out;
    }, [x0, x1, xm]);

    useEffect(() => {
      if (arcProgressRef.current) {
        try {
          const totalLen = arcProgressRef.current.getTotalLength();
          arcPathLengthRef.current = totalLen;
          arcProgressRef.current.style.strokeDasharray = `${totalLen.toFixed(2)}`;
        } catch {
          arcPathLengthRef.current = w - 48;
        }
      }
    }, [w, arcProgressRef, arcPathLengthRef]);

    return (
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="mb-1 overflow-visible select-none pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="axAstrolabeStroke" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.92" />
            <stop offset="100%" stopColor="var(--accent-strong)" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="axAstrolabeBase" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--border-subtle)" stopOpacity="0" />
            <stop offset="22%" stopColor="var(--border-strong)" stopOpacity="0.65" />
            <stop offset="50%" stopColor="var(--border-strong)" stopOpacity="0.88" />
            <stop offset="78%" stopColor="var(--border-strong)" stopOpacity="0.65" />
            <stop offset="100%" stopColor="var(--border-subtle)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Gossamer upper celestial hairline */}
        <path
          d={upperHairlineD}
          fill="none"
          stroke="url(#axAstrolabeBase)"
          strokeWidth="0.75"
          opacity={running ? 0.52 : 0.28}
        />

        {/* Base calibrated arc rail */}
        <path
          d={mainArcD}
          fill="none"
          stroke="url(#axAstrolabeBase)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />

        {/* Calibrated horological ticks & 5 cardinal diamond pips */}
        {ticks.map((tk) => {
          if (tk.cardinal) {
            return (
              <polygon
                key={tk.i}
                points="0,-3.2 2.4,0 0,3.2 -2.4,0"
                transform={`translate(${tk.x.toFixed(1)}, ${tk.y.toFixed(1)})`}
                fill={tk.i === 30 ? "var(--accent)" : "var(--border-strong)"}
                opacity={tk.i === 30 ? (running ? 0.95 : 0.55) : 0.72}
              />
            );
          }
          const hLen = tk.major ? 5.8 : 2.9;
          return (
            <line
              key={tk.i}
              x1={(tk.x - tk.nx * 1.2).toFixed(1)}
              y1={(tk.y - tk.ny * 1.2).toFixed(1)}
              x2={(tk.x + tk.nx * hLen).toFixed(1)}
              y2={(tk.y + tk.ny * hLen).toFixed(1)}
              stroke={tk.major ? "var(--border-strong)" : "var(--border-subtle)"}
              strokeWidth={tk.major ? "1.1" : "0.75"}
              strokeLinecap="round"
              opacity={tk.major ? 0.74 : 0.42}
            />
          );
        })}

        {/* 120Hz Luminous Spring-Drive progress arc (mutated directly on GPU ref) */}
        <path
          ref={arcProgressRef}
          d={mainArcD}
          fill="none"
          stroke="url(#axAstrolabeStroke)"
          strokeWidth="2.1"
          strokeLinecap="round"
          style={{
            opacity: running ? 1 : 0.32,
            transition: "opacity 420ms cubic-bezier(0.16, 1, 0.3, 1)",
            filter: running ? "drop-shadow(0 0 6px var(--accent))" : "none",
          }}
        />

        {/* Smooth 120Hz Gliding Starlight Diamond Reticle */}
        <g
          ref={reticleRef}
          style={{
            opacity: running ? 1 : 0.4,
            transition: "opacity 420ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          <circle r="7.5" fill="var(--accent)" opacity="0.22" />
          <polygon
            points="0,-4.4 3.4,0 0,4.4 -3.4,0"
            fill="#ffffff"
            stroke="var(--accent-strong)"
            strokeWidth="1.2"
          />
        </g>
      </svg>
    );
  }
);

export const ChronoDigits: React.FC<ChronoDigitsProps> = React.memo(
  ({ ms, running, sweepAnchorMs, sweepAnchorPerf, size = "hero", onClick, title }) => {
    const { h, m, s } = formatClockHMS(ms);
    const filamentRef = useRef<HTMLDivElement | null>(null);
    const sparkRef = useRef<HTMLSpanElement | null>(null);
    const arcProgressRef = useRef<SVGPathElement | null>(null);
    const reticleRef = useRef<SVGGElement | null>(null);
    const arcPathLengthRef = useRef<number>(364);
    const prevRunningRef = useRef(running);
    const [pulseKey, setPulseKey] = useState(0);

    const wide = size === "zen";
    const ribbonW = wide ? 340 : 272;
    const arcW = wide ? 500 : 412;

    useEffect(() => {
      if (running && !prevRunningRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevRunningRef.current = running;
    }, [running]);

    // Pure-GPU 120Hz Spring-Drive driver for BOTH Celestial Arc Reticle + Bottom Filament — ZERO React renders!
    useEffect(() => {
      if (size === "mini") return;

      const x0 = 24;
      const x1 = arcW - 24;
      const xm = arcW / 2;
      const yEdge = 32;
      const yCtrl = 2;

      const applyRatio = (rawRatio: number) => {
        const r = Math.max(0.008, Math.min(1, rawRatio));

        if (filamentRef.current) {
          filamentRef.current.style.transform = `scaleX(${r.toFixed(4)})`;
        }
        if (sparkRef.current) {
          sparkRef.current.style.transform = `translate3d(${(r * ribbonW).toFixed(2)}px, -50%, 0) rotate(45deg)`;
        }
        if (arcProgressRef.current) {
          const totalLen = arcPathLengthRef.current || arcW - 48;
          arcProgressRef.current.style.strokeDashoffset = (totalLen * (1 - r)).toFixed(2);
        }
        if (reticleRef.current) {
          const omt = 1 - r;
          const bx = omt * omt * x0 + 2 * omt * r * xm + r * r * x1;
          const by = omt * omt * yEdge + 2 * omt * r * yCtrl + r * r * yEdge;
          reticleRef.current.setAttribute(
            "transform",
            `translate(${bx.toFixed(2)}, ${by.toFixed(2)})`
          );
        }
      };

      if (!running) {
        applyRatio((sweepAnchorMs % 60_000) / 60_000);
        return;
      }

      let rafId = 0;
      const drive = () => {
        if (document.visibilityState === "visible") {
          const liveMs = sweepAnchorMs + Math.max(0, performance.now() - sweepAnchorPerf);
          applyRatio((liveMs % 60_000) / 60_000);
        }
        rafId = window.requestAnimationFrame(drive);
      };
      rafId = window.requestAnimationFrame(drive);
      return () => window.cancelAnimationFrame(rafId);
    }, [running, sweepAnchorMs, sweepAnchorPerf, size, arcW, ribbonW]);

    if (size === "mini") {
      return (
        <span className="font-clock tabular-nums text-[19px] font-semibold">
          {h}:{m}:{s}
        </span>
      );
    }

    const fontSize = wide ? "clamp(90px, 12vw, 136px)" : "clamp(72px, 8.6vw, 108px)";

    return (
      <div className="ax-chrono-stage relative flex flex-col items-center px-10 py-2">
        {/* Whisper-soft luminous radial sanctuary halo for effortless numeral legibility over vivid KnY water */}
        <div
          aria-hidden="true"
          className="ax-chrono-sanctuary pointer-events-none select-none absolute inset-x-[-28px] inset-y-[-14px] rounded-[48px] transition-opacity duration-500"
          style={{ opacity: running ? 1 : 0.86 }}
        />

        {/* One-shot 100% compositor-only Water-Breathing Start Ring */}
        {pulseKey > 0 && (
          <span
            key={pulseKey}
            className="ax-start-aura pointer-events-none select-none absolute top-1/2 left-1/2 rounded-full"
            aria-hidden="true"
          />
        )}

        {/* Celestial Astrolabe Precision Arc (120Hz smooth sweep) */}
        <CelestialAstrolabeArc
          wide={wide}
          running={running}
          arcProgressRef={arcProgressRef}
          reticleRef={reticleRef}
          arcPathLengthRef={arcPathLengthRef}
        />

        {/* Main Chronograph Readout flanked by Star-Rail / WuWa Architectural Brackets */}
        <div className="relative flex items-center justify-center">
          {/* Left Precision Architectural Bracket */}
          <svg
            width="24"
            height="76"
            viewBox="0 0 24 76"
            aria-hidden="true"
            className="pointer-events-none select-none mr-3 sm:mr-5 transition-all duration-500"
            style={{
              transform: running ? "translate3d(-4px, 0, 0)" : "translate3d(0, 0, 0)",
              opacity: running ? 0.92 : 0.44,
            }}
          >
            <path
              d="M 18 4 L 7 15 L 7 61 L 18 72"
              fill="none"
              stroke={running ? "var(--accent)" : "var(--border-strong)"}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon
              points="7,34 10.5,38 7,42 3.5,38"
              fill={running ? "var(--accent)" : "var(--border-strong)"}
            />
            <line
              x1="12"
              y1="20"
              x2="12"
              y2="56"
              stroke="var(--border-subtle)"
              strokeWidth="0.75"
              opacity="0.6"
            />
          </svg>

          <button
            type="button"
            onClick={onClick}
            title={title}
            className="ax-chrono-readout relative font-clock select-none leading-none tracking-[-0.032em] bg-transparent border-0 p-0 inline-flex items-baseline transition-transform duration-200 active:scale-[0.988]"
            style={{
              fontSize,
              cursor: onClick ? "pointer" : "default",
            }}
          >
            {/* Hours */}
            <span className="inline-flex items-baseline font-semibold">
              {h.split("").map((ch, i) => (
                <OdometerDigit key={`h${i}`} char={ch} />
              ))}
            </span>

            <DiamondColon running={running} />

            {/* Minutes */}
            <span className="inline-flex items-baseline font-semibold">
              {m.split("").map((ch, i) => (
                <OdometerDigit key={`m${i}`} char={ch} />
              ))}
            </span>

            <DiamondColon running={running} subtle />

            {/* Seconds Sub-Register (refined horological scale) */}
            <span
              className="inline-flex items-baseline font-medium"
              style={{
                fontSize: "0.72em",
                transform: "translateY(-0.02em)",
              }}
            >
              {s.split("").map((ch, i) => (
                <OdometerDigit key={`s${i}`} char={ch} secondary />
              ))}
            </span>
          </button>

          {/* Right Precision Architectural Bracket */}
          <svg
            width="24"
            height="76"
            viewBox="0 0 24 76"
            aria-hidden="true"
            className="pointer-events-none select-none ml-3 sm:ml-5 transition-all duration-500"
            style={{
              transform: running ? "translate3d(4px, 0, 0)" : "translate3d(0, 0, 0)",
              opacity: running ? 0.92 : 0.44,
            }}
          >
            <path
              d="M 6 4 L 17 15 L 17 61 L 6 72"
              fill="none"
              stroke={running ? "var(--accent)" : "var(--border-strong)"}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon
              points="17,34 20.5,38 17,42 13.5,38"
              fill={running ? "var(--accent)" : "var(--border-strong)"}
            />
            <line
              x1="12"
              y1="20"
              x2="12"
              y2="56"
              stroke="var(--border-subtle)"
              strokeWidth="0.75"
              opacity="0.6"
            />
          </svg>
        </div>

        {/* Pure-GPU 120Hz Spring-Drive Luminous Horizon Ribbon with Starlight Tip */}
        <div
          className="mt-4 flex items-center gap-2.5 transition-opacity duration-500"
          style={{ opacity: running ? 1 : 0.45 }}
        >
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rotate-45 shrink-0"
            style={{
              border: `1px solid ${running ? "var(--accent)" : "var(--border-strong)"}`,
            }}
          />
          <div
            className="relative"
            style={{
              width: ribbonW,
              height: 3,
            }}
          >
            <div
              className="absolute inset-0 rounded-full overflow-hidden"
              style={{ background: "var(--border-subtle)" }}
            >
              <div
                ref={filamentRef}
                className="w-full h-full rounded-full origin-left"
                style={{
                  transform: "scaleX(0.01)",
                  willChange: "transform",
                  background: running
                    ? "linear-gradient(90deg, transparent 0%, var(--accent-soft) 18%, var(--accent) 78%, #e0f2fe 100%)"
                    : "var(--border-strong)",
                  boxShadow: running ? "0 0 12px var(--accent)" : "none",
                }}
              />
            </div>
            <span
              ref={sparkRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-0 w-[6px] h-[6px] -ml-[3px] rounded-[1px]"
              style={{
                transform: "translate3d(2px, -50%, 0) rotate(45deg)",
                willChange: "transform",
                background: running ? "#ffffff" : "var(--border-strong)",
                boxShadow: running
                  ? "0 0 0 1.5px var(--accent), 0 0 12px var(--accent-strong)"
                  : "none",
              }}
            />
          </div>
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rotate-45 shrink-0"
            style={{
              border: `1px solid ${running ? "var(--accent)" : "var(--border-strong)"}`,
            }}
          />
        </div>
      </div>
    );
  }
);

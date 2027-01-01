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
 * Shallow 60-tick precision horizon arc bathed in glacial Water-Breathing cyan,
 * paired with a continuous Spring-Drive luminous bead gliding smoothly across the arc.
 */
const PrecisionHorizonArc: React.FC<{
  running: boolean;
  second: number;
  wide: boolean;
  sweepDotRef: React.RefObject<SVGGElement | null>;
}> = React.memo(({ running, second, wide, sweepDotRef }) => {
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
      <defs>
        <radialGradient id="axSweepBeadGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent-strong)" stopOpacity="0.95" />
          <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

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

      {/* Smooth continuous Spring-Drive second bead gliding along the 60-tick horizon */}
      <g
        ref={sweepDotRef}
        style={{
          opacity: running ? 1 : 0.28,
          transition: "opacity 320ms ease",
          willChange: "transform",
        }}
      >
        <circle cx="0" cy="0" r="7.5" fill="url(#axSweepBeadGlow)" />
        <circle cx="0" cy="0" r="2.2" fill="var(--accent-strong)" />
      </g>
    </svg>
  );
});

const TIME_MOTES = [
  { left: "14%", top: "76%", size: 2.5, dx: "22px", dur: "11.5s", delay: "-1.2s", op: 0.34 },
  { left: "23%", top: "68%", size: 2, dx: "18px", dur: "13.2s", delay: "-5.4s", op: 0.28 },
  { left: "31%", top: "82%", size: 3, dx: "28px", dur: "10.4s", delay: "-8.1s", op: 0.36 },
  { left: "41%", top: "74%", size: 2, dx: "16px", dur: "14.0s", delay: "-3.0s", op: 0.26 },
  { left: "52%", top: "84%", size: 2.5, dx: "24px", dur: "12.0s", delay: "-9.5s", op: 0.32 },
  { left: "63%", top: "72%", size: 2, dx: "20px", dur: "11.0s", delay: "-2.2s", op: 0.28 },
  { left: "72%", top: "80%", size: 3, dx: "26px", dur: "13.6s", delay: "-6.8s", op: 0.34 },
  { left: "82%", top: "70%", size: 2, dx: "18px", dur: "10.8s", delay: "-4.5s", op: 0.26 },
  { left: "88%", top: "78%", size: 2.5, dx: "22px", dur: "12.6s", delay: "-10.1s", op: 0.3 },
];

/**
 * Restrained ukiyo-e Water-Breathing (Mizu no Kokyū) flowing ink-wave motif
 * enhanced with gentle continuous light-currents and tranquil drifting time-motes.
 */
const WaterBreathingBackdrop: React.FC<{ running: boolean; zen: boolean }> = React.memo(
  ({ running, zen }) => (
    <>
      <svg
        viewBox="0 0 680 180"
        className={`pointer-events-none select-none absolute left-1/2 -translate-x-1/2 transition-opacity duration-500 ${
          running ? "animate-water-drift" : ""
        }`}
        style={{
          top: zen ? -24 : -14,
          width: zen ? 720 : 590,
          height: zen ? 204 : 168,
          opacity: running ? 0.96 : 0.52,
        }}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="knyWaveStroke" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
            <stop offset="22%" stopColor="#38BDF8" stopOpacity="0.48" />
            <stop offset="50%" stopColor="#7DD3FC" stopOpacity="0.72" />
            <stop offset="78%" stopColor="#0EA5E9" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="knyWaveFine" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0" />
            <stop offset="30%" stopColor="#7DD3FC" stopOpacity="0.36" />
            <stop offset="70%" stopColor="#38BDF8" stopOpacity="0.36" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="knyTimeFlow" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
            <stop offset="18%" stopColor="#7DD3FC" stopOpacity="0.75" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.95" />
            <stop offset="82%" stopColor="#38BDF8" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path
          d="M 24 128 C 102 128, 134 52, 214 58 C 276 63, 294 126, 360 124 C 428 122, 456 48, 536 56 C 594 62, 622 112, 660 110"
          stroke="url(#knyWaveStroke)"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M 46 140 C 122 138, 152 72, 224 76 C 288 80, 306 138, 374 136 C 444 134, 472 68, 548 74 C 600 78, 628 120, 656 120"
          stroke="url(#knyWaveFine)"
          strokeWidth="1.05"
          strokeLinecap="round"
        />

        {/* Luminous time-current pulses drifting continuously forward along the water curves */}
        <path
          d="M 24 128 C 102 128, 134 52, 214 58 C 276 63, 294 126, 360 124 C 428 122, 456 48, 536 56 C 594 62, 622 112, 660 110"
          pathLength={760}
          stroke="url(#knyTimeFlow)"
          strokeWidth="2.1"
          strokeLinecap="round"
          className="ax-time-stream"
          style={{
            opacity: running ? 0.72 : 0.24,
            animationDuration: running ? "6.2s" : "13.5s",
            transition: "opacity 500ms ease",
          }}
        />
        <path
          d="M 46 140 C 122 138, 152 72, 224 76 C 288 80, 306 138, 374 136 C 444 134, 472 68, 548 74 C 600 78, 628 120, 656 120"
          pathLength={760}
          stroke="url(#knyTimeFlow)"
          strokeWidth="1.45"
          strokeLinecap="round"
          className="ax-time-stream-slow"
          style={{
            opacity: running ? 0.52 : 0.16,
            animationDuration: running ? "9.4s" : "18s",
            transition: "opacity 500ms ease",
          }}
        />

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
        <circle cx="146" cy="50" r="2.1" fill="#7DD3FC" opacity="0.68" />
        <circle cx="164" cy="40" r="1.25" fill="#38BDF8" opacity="0.58" />
        <circle cx="92" cy="108" r="1.4" fill="#38BDF8" opacity="0.48" />
        <circle cx="516" cy="42" r="2.2" fill="#7DD3FC" opacity="0.68" />
        <circle cx="538" cy="34" r="1.2" fill="#38BDF8" opacity="0.52" />
        <circle cx="598" cy="104" r="1.6" fill="#7DD3FC" opacity="0.52" />
      </svg>

      {/* Whisper-light drifting time-mist motes (calmly flowing even at rest, fuller while studying) */}
      <div
        className="pointer-events-none select-none absolute left-1/2 -translate-x-1/2 overflow-hidden transition-opacity duration-700"
        style={{
          top: zen ? -28 : -16,
          width: zen ? 660 : 540,
          height: zen ? 210 : 172,
          opacity: running ? 1 : 0.36,
        }}
        aria-hidden="true"
      >
        {TIME_MOTES.map((m, idx) => (
          <span
            key={idx}
            className="ax-time-mote absolute rounded-full"
            style={
              {
                left: m.left,
                top: m.top,
                width: m.size,
                height: m.size,
                background: "var(--accent-strong)",
                boxShadow: "0 0 6px var(--accent)",
                "--mote-dx": m.dx,
                "--mote-dur": m.dur,
                "--mote-delay": m.delay,
                "--mote-op": m.op,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </>
  )
);

export const ChronoDigits: React.FC<ChronoDigitsProps> = React.memo(
  ({ ms, running, sweepAnchorMs, sweepAnchorPerf, size = "hero", onClick, title }) => {
    const { h, m, s } = formatClockHMS(ms);
    const currentSec = parseInt(s, 10) || 0;
    const filamentRef = useRef<HTMLDivElement | null>(null);
    const sweepDotRef = useRef<SVGGElement | null>(null);
    const prevRunningRef = useRef(running);
    const [pulseKey, setPulseKey] = useState(0);

    useEffect(() => {
      if (running && !prevRunningRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevRunningRef.current = running;
    }, [running]);

    // Pure-GPU Spring-Drive driver for BOTH the 60s filament & horizon sweep bead — ZERO React re-renders!
    useEffect(() => {
      const el = filamentRef.current;
      const dot = sweepDotRef.current;
      if ((!el && !dot) || size === "mini") return;

      const arcW = size === "zen" ? 420 : 344;
      const applyRatio = (rawRatio: number) => {
        const clamped = Math.max(0, Math.min(1, rawRatio));
        if (el) {
          el.style.transform = `scaleX(${Math.max(0.015, clamped).toFixed(4)})`;
        }
        if (dot) {
          const x = 8 + clamped * (arcW - 16);
          const y = 4 + Math.pow(clamped - 0.5, 2) * 34 + 3.5;
          dot.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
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
    }, [running, sweepAnchorMs, sweepAnchorPerf, size]);

    const fontSize =
      size === "zen"
        ? "clamp(88px, 12vw, 136px)"
        : size === "mini"
          ? "19px"
          : "clamp(70px, 8.6vw, 108px)";

    return (
      <div className="relative flex flex-col items-center">
        {size !== "mini" && <WaterBreathingBackdrop running={running} zen={size === "zen"} />}

        {/* One-shot 100% compositor-only Water-Breathing start aura ring */}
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
            sweepDotRef={sweepDotRef}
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
          }}
        >
          {h.split("").map((ch, i) => (
            <DigitSlot key={`h${i}`} char={ch} weight={500} />
          ))}
          <span
            className={`mx-[0.04em] transition-colors duration-300 ${running ? "ax-colon-pulse" : ""}`}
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
            className={`mx-[0.04em] ${running ? "ax-colon-pulse" : ""}`}
            style={{
              color: running ? "var(--accent)" : "var(--text-tertiary)",
              opacity: running ? 0.86 : 0.72,
              fontWeight: 300,
            }}
          >
            :
          </span>
          {s.split("").map((ch, i) => (
            <DigitSlot key={`s${i}`} char={ch} muted weight={400} />
          ))}
        </button>

        {/* Pure-GPU Spring-Drive Water-Current 60s filament (transform: scaleX only!) */}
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

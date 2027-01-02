import React, { useEffect, useRef, useState } from "react";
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
 * Silky dual-track GPU odometer digit.
 * Outgoing digit glides gently upward as incoming digit settles into place —
 * 100% GPU transform + opacity, zero layout shift, zero blur.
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
        height: "1.08em",
        lineHeight: "1.08em",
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
 * Organic water-pearl colon separator (soft translucent droplets instead of harsh blocks).
 */
const PearlColon: React.FC<{ running: boolean; subtle?: boolean }> = React.memo(
  ({ running, subtle = false }) => (
    <span
      aria-hidden="true"
      className="inline-flex flex-col items-center justify-center self-center mx-[0.075em] gap-[0.17em] transition-opacity duration-500"
      style={{
        opacity: subtle ? (running ? 0.66 : 0.46) : running ? 0.92 : 0.68,
        transform: subtle ? "translateY(0.04em)" : "translateY(-0.04em)",
      }}
    >
      <span
        className={`block rounded-full transition-all duration-500 ${
          running && !subtle ? "ax-pearl-breathe" : ""
        }`}
        style={{
          width: subtle ? "0.068em" : "0.084em",
          height: subtle ? "0.068em" : "0.084em",
          background: running ? "var(--chrono-colon-active)" : "var(--chrono-colon-idle)",
          boxShadow: running && !subtle ? "0 0 10px var(--chrono-colon-glow)" : "none",
        }}
      />
      <span
        className={`block rounded-full transition-all duration-500 ${
          running && !subtle ? "ax-pearl-breathe" : ""
        }`}
        style={{
          width: subtle ? "0.068em" : "0.084em",
          height: subtle ? "0.068em" : "0.084em",
          background: running ? "var(--chrono-colon-active)" : "var(--chrono-colon-idle)",
          boxShadow: running && !subtle ? "0 0 10px var(--chrono-colon-glow)" : "none",
          animationDelay: "260ms",
        }}
      />
    </span>
  )
);

/**
 * Single pure, gossamer 120Hz Water-Horizon Spring-Drive Arc cradling the clock.
 * Echoes the fluid curvature of KnY water waves without clutter — ZERO React renders per frame!
 */
interface HydroHorizonArcProps {
  wide: boolean;
  running: boolean;
  arcProgressRef: React.RefObject<SVGPathElement | null>;
  pearlRef: React.RefObject<SVGGElement | null>;
  arcLenRef: React.MutableRefObject<number>;
}

const HydroHorizonArc: React.FC<HydroHorizonArcProps> = React.memo(
  ({ wide, running, arcProgressRef, pearlRef, arcLenRef }) => {
    const w = wide ? 440 : 356;
    const h = 24;
    const x0 = 16;
    const x1 = w - 16;
    const xm = w / 2;
    const yEdge = 6;
    const yCtrl = 22; // Gentle serene basin curve cradling the numerals (apex y = 14)

    const d = `M ${x0} ${yEdge} Q ${xm} ${yCtrl} ${x1} ${yEdge}`;

    // 5 whisper-subtle quarter pearl markers (0s, 15s, 30s, 45s, 60s)
    const quarters = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const omt = 1 - t;
      return {
        t,
        x: omt * omt * x0 + 2 * omt * t * xm + t * t * x1,
        y: omt * omt * yEdge + 2 * omt * t * yCtrl + t * t * yEdge,
      };
    });

    useEffect(() => {
      if (arcProgressRef.current) {
        try {
          const len = arcProgressRef.current.getTotalLength();
          arcLenRef.current = len;
          arcProgressRef.current.style.strokeDasharray = `${len.toFixed(2)}`;
        } catch {
          arcLenRef.current = w - 32;
        }
      }
    }, [w, arcProgressRef, arcLenRef]);

    return (
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="mt-2.5 overflow-visible select-none pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="axHydroRail" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--chrono-colon-active)" stopOpacity="0" />
            <stop offset="16%" stopColor="var(--chrono-colon-active)" stopOpacity="0.28" />
            <stop offset="50%" stopColor="var(--chrono-colon-active)" stopOpacity="0.44" />
            <stop offset="84%" stopColor="var(--chrono-colon-active)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--chrono-colon-active)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="axHydroFlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6ab8e0" stopOpacity="0.2" />
            <stop offset="52%" stopColor="#2781bf" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#5cc9f5" stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Gossamer translucent base curve */}
        <path d={d} fill="none" stroke="url(#axHydroRail)" strokeWidth="1.65" strokeLinecap="round" />

        {/* Quarter horizon pearls */}
        {quarters.map((q) => (
          <circle
            key={q.t}
            cx={q.x.toFixed(1)}
            cy={q.y.toFixed(1)}
            r={q.t === 0.5 ? 2.2 : 1.5}
            fill="var(--chrono-colon-active)"
            opacity={q.t === 0.5 ? (running ? 0.72 : 0.48) : 0.36}
          />
        ))}

        {/* 120Hz Luminous Hydro Flow Ribbon */}
        <path
          ref={arcProgressRef}
          d={d}
          fill="none"
          stroke="url(#axHydroFlow)"
          strokeWidth="2.4"
          strokeLinecap="round"
          style={{
            opacity: running ? 1 : 0.42,
            transition: "opacity 480ms cubic-bezier(0.16, 1, 0.3, 1)",
            filter: running ? "drop-shadow(0 0 6px rgba(39, 129, 191, 0.55))" : "none",
          }}
        />

        {/* Smooth 120Hz Gliding Luminous Water-Pearl Bead */}
        <g
          ref={pearlRef}
          style={{
            opacity: running ? 1 : 0.52,
            transition: "opacity 480ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          <circle r="8.5" fill="var(--chrono-colon-active)" opacity="0.2" />
          <circle r="4.2" fill="#2d91d4" opacity="0.65" />
          <circle r="2.4" fill="#ffffff" />
        </g>
      </svg>
    );
  }
);

export const ChronoDigits: React.FC<ChronoDigitsProps> = React.memo(
  ({ ms, running, sweepAnchorMs, sweepAnchorPerf, size = "hero", onClick, title }) => {
    const { h, m, s } = formatClockHMS(ms);
    const arcProgressRef = useRef<SVGPathElement | null>(null);
    const pearlRef = useRef<SVGGElement | null>(null);
    const arcLenRef = useRef<number>(324);
    const prevRunningRef = useRef(running);
    const [pulseKey, setPulseKey] = useState(0);

    const wide = size === "zen";
    const arcW = wide ? 440 : 356;

    useEffect(() => {
      if (running && !prevRunningRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevRunningRef.current = running;
    }, [running]);

    // Pure-GPU 120Hz continuous Spring-Drive glide along the serene water arc — ZERO React renders!
    useEffect(() => {
      if (size === "mini") return;

      const x0 = 16;
      const x1 = arcW - 16;
      const xm = arcW / 2;
      const yEdge = 6;
      const yCtrl = 22;

      const applyRatio = (rawRatio: number) => {
        const r = Math.max(0.006, Math.min(1, rawRatio));
        if (arcProgressRef.current) {
          const len = arcLenRef.current || arcW - 32;
          arcProgressRef.current.style.strokeDashoffset = (len * (1 - r)).toFixed(2);
        }
        if (pearlRef.current) {
          const omt = 1 - r;
          const bx = omt * omt * x0 + 2 * omt * r * xm + r * r * x1;
          const by = omt * omt * yEdge + 2 * omt * r * yCtrl + r * r * yEdge;
          pearlRef.current.setAttribute(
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
    }, [running, sweepAnchorMs, sweepAnchorPerf, size, arcW]);

    if (size === "mini") {
      return (
        <span className="font-clock tabular-nums text-[19px] font-semibold">
          {h}:{m}:{s}
        </span>
      );
    }

    const fontSize = wide ? "clamp(92px, 12.2vw, 140px)" : "clamp(74px, 8.8vw, 112px)";

    return (
      <div className="ax-chrono-stage relative flex flex-col items-center px-8 py-1">
        {/* Soft invisible-edge mist aura for effortless contrast over vivid KnY waves */}
        <div
          aria-hidden="true"
          className="ax-chrono-sanctuary pointer-events-none select-none absolute inset-x-[-40px] inset-y-[-18px] rounded-full transition-opacity duration-500"
          style={{ opacity: running ? 1 : 0.85 }}
        />

        {/* One-shot 100% compositor-only Water-Breathing Start Ring */}
        {pulseKey > 0 && (
          <span
            key={pulseKey}
            className="ax-start-aura pointer-events-none select-none absolute top-1/2 left-1/2 rounded-full"
            aria-hidden="true"
          />
        )}

        {/* Effortless Sculpted Chronograph Numerals */}
        <button
          type="button"
          onClick={onClick}
          title={title}
          className="ax-chrono-readout relative font-clock select-none leading-none tracking-[-0.036em] bg-transparent border-0 p-0 inline-flex items-baseline transition-transform duration-200 active:scale-[0.988]"
          style={{
            fontSize,
            cursor: onClick ? "pointer" : "default",
          }}
        >
          <span className="inline-flex items-baseline font-medium">
            {h.split("").map((ch, i) => (
              <OdometerDigit key={`h${i}`} char={ch} />
            ))}
          </span>

          <PearlColon running={running} />

          <span className="inline-flex items-baseline font-medium">
            {m.split("").map((ch, i) => (
              <OdometerDigit key={`m${i}`} char={ch} />
            ))}
          </span>

          <PearlColon running={running} subtle />

          <span
            className="inline-flex items-baseline font-normal"
            style={{
              fontSize: "0.78em",
              transform: "translateY(-0.015em)",
            }}
          >
            {s.split("").map((ch, i) => (
              <OdometerDigit key={`s${i}`} char={ch} secondary />
            ))}
          </span>
        </button>

        {/* Single Pure 120Hz Water-Horizon Spring-Drive Arc */}
        <HydroHorizonArc
          wide={wide}
          running={running}
          arcProgressRef={arcProgressRef}
          pearlRef={pearlRef}
          arcLenRef={arcLenRef}
        />
      </div>
    );
  }
);

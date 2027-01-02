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
 * Silky dual-track GPU odometer digit (zero blur, zero layout shift, locked 120Hz).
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
 * Luminous Water-Breathing droplet colon separator.
 */
const WaterPearlColon: React.FC<{ running: boolean; subtle?: boolean }> = React.memo(
  ({ running, subtle = false }) => (
    <span
      aria-hidden="true"
      className="inline-flex flex-col items-center justify-center self-center mx-[0.08em] gap-[0.17em] transition-opacity duration-500"
      style={{
        opacity: subtle ? (running ? 0.72 : 0.48) : running ? 0.98 : 0.7,
        transform: subtle ? "translateY(0.04em)" : "translateY(-0.04em)",
      }}
    >
      <span
        className={`block rounded-full transition-all duration-500 ${
          running && !subtle ? "ax-pearl-breathe" : ""
        }`}
        style={{
          width: subtle ? "0.072em" : "0.088em",
          height: subtle ? "0.072em" : "0.088em",
          background: running ? "var(--chrono-colon-active)" : "var(--chrono-colon-idle)",
          boxShadow: running ? "0 0 12px var(--chrono-colon-glow)" : "none",
        }}
      />
      <span
        className={`block rounded-full transition-all duration-500 ${
          running && !subtle ? "ax-pearl-breathe" : ""
        }`}
        style={{
          width: subtle ? "0.072em" : "0.088em",
          height: subtle ? "0.072em" : "0.088em",
          background: running ? "var(--chrono-colon-active)" : "var(--chrono-colon-idle)",
          boxShadow: running ? "0 0 12px var(--chrono-colon-glow)" : "none",
          animationDelay: "260ms",
        }}
      />
    </span>
  )
);

/**
 * Authentic Ufotable Kimetsu no Yaiba — Water Breathing (水の呼吸) Calligraphic Water-Slash Crest.
 * Combines sumi-e ink brush strokes, vibrant electric cyan-azure water ribbon, crisp white foam curl,
 * and a pure-GPU 120Hz gliding luminous water-spirit orb tracing each 60s cycle (ZERO React renders!).
 */
interface WaterBreathingCrestProps {
  wide: boolean;
  running: boolean;
  arcProgressRef: React.RefObject<SVGPathElement | null>;
  foamTrailRef: React.RefObject<SVGPathElement | null>;
  orbRef: React.RefObject<SVGGElement | null>;
  arcLenRef: React.MutableRefObject<number>;
}

const WaterBreathingCrest: React.FC<WaterBreathingCrestProps> = React.memo(
  ({ wide, running, arcProgressRef, foamTrailRef, orbRef, arcLenRef }) => {
    const w = wide ? 500 : 412;
    const h = 38;
    const x0 = 26;
    const x1 = w - 26;
    const xm = w / 2;
    const yEdge = 9;
    const yCtrl = 32; // Sweeping calligraphic slash arc cradling the clock (apex y = 20.5)

    const d = `M ${x0} ${yEdge} Q ${xm} ${yCtrl} ${x1} ${yEdge}`;
    const inkUnderD = `M ${x0 + 10} ${yEdge + 3.2} Q ${xm} ${yCtrl + 3.8} ${x1 - 10} ${yEdge + 3.2}`;
    const curlLeftD = `M ${x0 + 6} ${yEdge + 1.5} C ${x0 - 8} ${yEdge - 2}, ${x0 - 14} ${yEdge - 10}, ${x0 - 4} ${yEdge - 11}`;
    const curlRightD = `M ${x1 - 6} ${yEdge + 1.5} C ${x1 + 8} ${yEdge - 2}, ${x1 + 14} ${yEdge - 10}, ${x1 + 4} ${yEdge - 11}`;

    useEffect(() => {
      if (arcProgressRef.current) {
        try {
          const len = arcProgressRef.current.getTotalLength();
          arcLenRef.current = len;
          arcProgressRef.current.style.strokeDasharray = `${len.toFixed(2)}`;
          if (foamTrailRef.current) {
            foamTrailRef.current.style.strokeDasharray = `${len.toFixed(2)}`;
          }
        } catch {
          arcLenRef.current = w - 52;
        }
      }
    }, [w, arcProgressRef, foamTrailRef, arcLenRef]);

    return (
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="mt-2 overflow-visible select-none pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="axKnyInkArc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--kny-ink)" stopOpacity="0" />
            <stop offset="16%" stopColor="var(--kny-ink)" stopOpacity="0.46" />
            <stop offset="50%" stopColor="var(--kny-ink)" stopOpacity="0.62" />
            <stop offset="84%" stopColor="var(--kny-ink)" stopOpacity="0.46" />
            <stop offset="100%" stopColor="var(--kny-ink)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="axKnyBaseWater" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1e84f0" stopOpacity="0.06" />
            <stop offset="22%" stopColor="#1e84f0" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#38d2ff" stopOpacity="0.46" />
            <stop offset="78%" stopColor="#1e84f0" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#1e84f0" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="axKnySlashFlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1558c4" stopOpacity="0.28" />
            <stop offset="46%" stopColor="#1b96ff" stopOpacity="0.96" />
            <stop offset="86%" stopColor="#5ce6ff" stopOpacity="1" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="axKnyFoamCrest" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="68%" stopColor="#bef6ff" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        {/* Sumi-e Indigo Ukiyo-e Ink Understroke */}
        <path
          d={inkUnderD}
          fill="none"
          stroke="url(#axKnyInkArc)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />

        {/* Stylized Ukiyo-e wave-curl flourishes at left & right tips */}
        <path
          d={curlLeftD}
          fill="none"
          stroke="var(--kny-ink)"
          strokeWidth="1.45"
          strokeLinecap="round"
          opacity={running ? 0.62 : 0.34}
        />
        <path
          d={curlRightD}
          fill="none"
          stroke="var(--kny-ink)"
          strokeWidth="1.45"
          strokeLinecap="round"
          opacity={running ? 0.62 : 0.34}
        />
        <circle cx={x0 - 11} cy={yEdge - 13} r="1.5" fill="#38d2ff" opacity={running ? 0.85 : 0.42} />
        <circle cx={x1 + 11} cy={yEdge - 13} r="1.5" fill="#38d2ff" opacity={running ? 0.85 : 0.42} />

        {/* Base Water Breathing Rail */}
        <path
          d={d}
          fill="none"
          stroke="url(#axKnyBaseWater)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* 120Hz Electric Ufotable Water Slash Flow Ribbon */}
        <path
          ref={arcProgressRef}
          d={d}
          fill="none"
          stroke="url(#axKnySlashFlow)"
          strokeWidth="3.6"
          strokeLinecap="round"
          style={{
            opacity: running ? 1 : 0.48,
            transition: "opacity 450ms cubic-bezier(0.16, 1, 0.3, 1)",
            filter: running ? "drop-shadow(0 0 8px rgba(40, 198, 255, 0.78))" : "none",
          }}
        />

        {/* Inner Pure White Foam Specular Thread */}
        <path
          ref={foamTrailRef}
          d={d}
          fill="none"
          stroke="url(#axKnyFoamCrest)"
          strokeWidth="1.25"
          strokeLinecap="round"
          style={{
            opacity: running ? 0.95 : 0.35,
            transition: "opacity 450ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />

        {/* 120Hz Gliding Luminous Water-Breathing Spirit Bead */}
        <g
          ref={orbRef}
          style={{
            opacity: running ? 1 : 0.62,
            transition: "opacity 450ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          <circle r="11" fill="#38d2ff" opacity="0.24" />
          <circle r="5.6" fill="#1b96ff" opacity="0.65" />
          <circle r="3.1" fill="#ffffff" />
        </g>
      </svg>
    );
  }
);

export const ChronoDigits: React.FC<ChronoDigitsProps> = React.memo(
  ({ ms, running, sweepAnchorMs, sweepAnchorPerf, size = "hero", onClick, title }) => {
    const { h, m, s } = formatClockHMS(ms);
    const arcProgressRef = useRef<SVGPathElement | null>(null);
    const foamTrailRef = useRef<SVGPathElement | null>(null);
    const orbRef = useRef<SVGGElement | null>(null);
    const arcLenRef = useRef<number>(360);
    const prevRunningRef = useRef(running);
    const [pulseKey, setPulseKey] = useState(0);

    const wide = size === "zen";
    const arcW = wide ? 500 : 412;

    useEffect(() => {
      if (running && !prevRunningRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevRunningRef.current = running;
    }, [running]);

    // Pure-GPU 120Hz Water-Breathing Spring-Drive Sweep (ZERO React renders!)
    useEffect(() => {
      if (size === "mini") return;

      const x0 = 26;
      const x1 = arcW - 26;
      const xm = arcW / 2;
      const yEdge = 9;
      const yCtrl = 32;

      const applyRatio = (rawRatio: number) => {
        const r = Math.max(0.008, Math.min(1, rawRatio));
        const len = arcLenRef.current || arcW - 52;
        const dashOffset = (len * (1 - r)).toFixed(2);
        if (arcProgressRef.current) {
          arcProgressRef.current.style.strokeDashoffset = dashOffset;
        }
        if (foamTrailRef.current) {
          foamTrailRef.current.style.strokeDashoffset = dashOffset;
        }
        if (orbRef.current) {
          const omt = 1 - r;
          const bx = omt * omt * x0 + 2 * omt * r * xm + r * r * x1;
          const by = omt * omt * yEdge + 2 * omt * r * yCtrl + r * r * yEdge;
          orbRef.current.setAttribute("transform", `translate(${bx.toFixed(2)}, ${by.toFixed(2)})`);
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

    const fontSize = wide ? "clamp(92px, 12.2vw, 140px)" : "clamp(76px, 9vw, 114px)";

    return (
      <div className="ax-chrono-stage relative flex flex-col items-center px-8 py-1">
        {/* Luminous Ufotable Water-Breathing Atmospheric Cushion */}
        <div
          aria-hidden="true"
          className="ax-chrono-sanctuary pointer-events-none select-none absolute inset-x-[-44px] inset-y-[-22px] rounded-full transition-opacity duration-500"
          style={{ opacity: running ? 1 : 0.86 }}
        />

        {/* Eleventh Form: Dead Calm (凪) Twin Expanding Ripple Rings on Start/Resume */}
        {pulseKey > 0 && (
          <React.Fragment key={pulseKey}>
            <span
              className="ax-start-aura pointer-events-none select-none absolute top-1/2 left-1/2 rounded-full"
              aria-hidden="true"
            />
            <span
              className="ax-start-aura ax-start-aura-echo pointer-events-none select-none absolute top-1/2 left-1/2 rounded-full"
              aria-hidden="true"
            />
          </React.Fragment>
        )}

        {/* Crisp Anime-Grade Sculpted Chronograph Numerals */}
        <button
          type="button"
          onClick={onClick}
          title={title}
          data-running={running ? "true" : "false"}
          className="ax-chrono-readout relative font-clock select-none leading-none tracking-[-0.036em] bg-transparent border-0 p-0 inline-flex items-baseline transition-transform duration-200 active:scale-[0.988]"
          style={{
            fontSize,
            cursor: onClick ? "pointer" : "default",
          }}
        >
          <span className="inline-flex items-baseline font-semibold">
            {h.split("").map((ch, i) => (
              <OdometerDigit key={`h${i}`} char={ch} />
            ))}
          </span>

          <WaterPearlColon running={running} />

          <span className="inline-flex items-baseline font-semibold">
            {m.split("").map((ch, i) => (
              <OdometerDigit key={`m${i}`} char={ch} />
            ))}
          </span>

          <WaterPearlColon running={running} subtle />

          <span
            className="inline-flex items-baseline font-medium"
            style={{
              fontSize: "0.76em",
              transform: "translateY(-0.015em)",
            }}
          >
            {s.split("").map((ch, i) => (
              <OdometerDigit key={`s${i}`} char={ch} secondary />
            ))}
          </span>
        </button>

        {/* Sweeping Ufotable Water Breathing Calligraphic Slash Crest (120Hz GPU) */}
        <WaterBreathingCrest
          wide={wide}
          running={running}
          arcProgressRef={arcProgressRef}
          foamTrailRef={foamTrailRef}
          orbRef={orbRef}
          arcLenRef={arcLenRef}
        />
      </div>
    );
  }
);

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
    <div className="flex flex-col items-center">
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
            width: size === "zen" ? 260 : 204,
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

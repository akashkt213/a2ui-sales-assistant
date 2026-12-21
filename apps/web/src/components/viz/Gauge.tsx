import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { cn } from "@/lib/utils";

export type GaugeTone = "good" | "warn" | "bad";

export type GaugeProps = {
  label: string;
  /** 0–100. Values outside are drawn at the end of the arc but shown as given. */
  value: number | null;
  tone?: GaugeTone;
  className?: string;
};

const TONES = {
  good: { color: "var(--status-good)", text: "On track", Icon: CircleCheck },
  warn: { color: "var(--status-warn)", text: "Needs attention", Icon: CircleAlert },
  bad: { color: "var(--status-bad)", text: "Behind", Icon: CircleX },
} as const;

// Half circle of radius 40, centred at (50, 50): drawn as a 0–100 path so the
// dash length is the value itself.
const ARC = "M 10 50 A 40 40 0 0 1 90 50";

export function Gauge({ label, value, tone = "good", className }: GaugeProps) {
  const known = typeof value === "number" && Number.isFinite(value);
  const filled = known ? Math.min(100, Math.max(0, value)) : 0;
  const { color, text, Icon } = TONES[tone];

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={known ? value : undefined}
      aria-valuetext={known ? `${Math.round(value)}%, ${text.toLowerCase()}` : "No data"}
      className={cn("flex flex-col items-center gap-1 rounded-xl border bg-card p-4 text-card-foreground", className)}
    >
      <div className="text-sm text-muted-foreground">{label}</div>
      <svg viewBox="0 0 100 56" className="w-36" aria-hidden="true">
        <path d={ARC} pathLength={100} fill="none" stroke="var(--muted)" strokeWidth={10} strokeLinecap="round" />
        {known && filled > 0 ? (
          <path
            d={ARC}
            pathLength={100}
            fill="none"
            stroke={color}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${filled} 100`}
            data-testid="gauge-fill"
          />
        ) : null}
      </svg>
      <div className="-mt-6 font-heading text-2xl font-semibold tabular-nums">{known ? `${Math.round(value)}%` : "—"}</div>
      {known ? (
        <div className="flex items-center gap-1 text-xs">
          <Icon aria-hidden="true" className="size-3.5" style={{ color }} />
          {text}
        </div>
      ) : null}
    </div>
  );
}

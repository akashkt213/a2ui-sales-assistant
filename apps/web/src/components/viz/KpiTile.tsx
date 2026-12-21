import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCountUp } from "@/hooks/useCountUp";
import { formatChange, formatFigure, type FigureFormat } from "./format";
import { Sparkline, type TrendPoint } from "./Sparkline";

export type KpiTileProps = {
  label: string;
  value: number | null;
  format?: FigureFormat;
  /** Percentage change against the comparison period. */
  change?: number | null;
  /** Which direction counts as good; decides the badge colour. */
  goodWhen?: "up" | "down";
  note?: string;
  trend?: TrendPoint[];
  className?: string;
};

export function KpiTile({ label, value, format = "number", change, goodWhen = "up", note, trend, className }: KpiTileProps) {
  const shown = useCountUp(value);
  const finalText = formatFigure(value, format);

  return (
    <div className={cn("flex flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground", className)}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className="font-heading text-2xl font-semibold whitespace-nowrap tabular-nums tracking-tight">
          {/* The count-up is visual only; screen readers get the final value once. */}
          <span aria-hidden="true">{formatFigure(shown, format)}</span>
          <span className="sr-only">{finalText}</span>
        </div>
        {trend ? <Sparkline data={trend} /> : null}
      </div>
      {change !== undefined && change !== null ? <ChangeBadge change={change} goodWhen={goodWhen} /> : null}
      {note ? <div className="text-xs text-muted-foreground">{note}</div> : null}
    </div>
  );
}

function ChangeBadge({ change, goodWhen }: { change: number; goodWhen: "up" | "down" }) {
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const tone = direction === "flat" ? "neutral" : direction === goodWhen ? "good" : "bad";
  const Icon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : Minus;
  return (
    <div className="flex items-center gap-1 text-xs" data-testid="kpi-change" data-tone={tone}>
      {/* Colour sits on the icon; the text keeps the normal ink and says it in words for screen readers. */}
      <Icon
        aria-hidden="true"
        className={cn(
          "size-4",
          tone === "good" && "text-status-good",
          tone === "bad" && "text-status-bad",
          tone === "neutral" && "text-muted-foreground",
        )}
      />
      <span className="font-medium tabular-nums">{formatChange(change)}</span>
      <span className="sr-only">{tone === "good" ? "(an improvement)" : tone === "bad" ? "(a decline)" : "(no change)"}</span>
    </div>
  );
}

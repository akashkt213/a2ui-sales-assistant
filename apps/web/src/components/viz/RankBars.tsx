import { cn } from "@/lib/utils";
import { formatFigure, type FigureFormat } from "./format";

export type RankItem = { label: string; value: number; note?: string };

export type RankBarsProps = {
  items: RankItem[];
  format?: FigureFormat;
  /** Shown when there is nothing to rank. */
  empty?: string;
  className?: string;
};

// Plain HTML rather than a chart library: horizontal bars with text labels
// read well at any width and need no hover layer to show their values.
export function RankBars({ items, format = "number", empty = "No data.", className }: RankBarsProps) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  // A stable sort keeps the agent's order for ties.
  const ranked = [...items].sort((a, b) => b.value - a.value);
  const max = Math.max(...ranked.map((i) => i.value), 0);

  return (
    <ol className={cn("flex flex-col gap-3", className)}>
      {ranked.map((item) => {
        const pct = max > 0 ? Math.max(0, (item.value / max) * 100) : 0;
        return (
          <li key={item.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">
                {item.label}
                {item.note ? <span className="ml-2 text-xs text-muted-foreground">{item.note}</span> : null}
              </span>
              <span className="shrink-0 font-medium tabular-nums">{formatFigure(item.value, format)}</span>
            </div>
            <div className="h-2 rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-series-1 motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${pct}%` }} data-testid="rank-bar" />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

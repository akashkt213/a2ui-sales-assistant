import { Cell, Pie, PieChart } from "recharts";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { formatFigure, type FigureFormat } from "./format";
import { MAX_SERIES, seriesColor } from "./palette";
import { SrDataTable } from "./SrDataTable";

export type ShareItem = { label: string; value: number };

export type ShareDonutProps = {
  items: ShareItem[];
  /** Says what the centre total is, e.g. "revenue". */
  totalLabel: string;
  format?: FigureFormat;
  className?: string;
};

const SIZE = 176;

// More slices than the palette has colours would force a repeat; the tail
// folds into "Other" instead.
export function foldItems(items: ShareItem[]): ShareItem[] {
  if (items.length <= MAX_SERIES) return items;
  const head = items.slice(0, MAX_SERIES - 1);
  const rest = items.slice(MAX_SERIES - 1).reduce((sum, i) => sum + i.value, 0);
  return [...head, { label: "Other", value: rest }];
}

export function sharePercents(items: ShareItem[]): number[] {
  const total = items.reduce((sum, i) => sum + Math.max(0, i.value), 0);
  return items.map((i) => (total > 0 ? (Math.max(0, i.value) / total) * 100 : 0));
}

export function ShareDonut({ items, totalLabel, format = "number", className }: ShareDonutProps) {
  const reduced = useReducedMotion();
  const folded = foldItems(items);
  const total = folded.reduce((sum, i) => sum + Math.max(0, i.value), 0);
  if (folded.length === 0 || total <= 0) return <p className="text-sm text-muted-foreground">No data.</p>;
  const shares = sharePercents(folded);
  const totalText = formatFigure(total, format);

  return (
    <figure className={cn("flex flex-wrap items-center gap-6", className)}>
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }} aria-hidden="true">
        <PieChart width={SIZE} height={SIZE}>
          <Pie
            data={folded}
            dataKey="value"
            nameKey="label"
            innerRadius={SIZE * 0.34}
            outerRadius={SIZE / 2 - 2}
            startAngle={90}
            endAngle={-270}
            // A thin surface-coloured edge keeps neighbouring slices apart.
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={!reduced}
          >
            {folded.map((item, i) => (
              <Cell key={item.label} fill={seriesColor(i)} />
            ))}
          </Pie>
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-heading text-lg font-semibold tabular-nums" data-testid="donut-total">{totalText}</span>
          <span className="text-xs text-muted-foreground">{totalLabel}</span>
        </div>
      </div>
      <ul className="flex min-w-40 flex-1 flex-col gap-1.5 text-sm" aria-label={`Share of ${totalLabel}`}>
        {folded.map((item, i) => (
          <li key={item.label} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0 rounded-[2px]" style={{ background: seriesColor(i) }} />
            <span className="min-w-0 flex-1">{item.label}</span>
            <span className="tabular-nums text-muted-foreground">{shares[i]!.toFixed(shares[i]! < 10 ? 1 : 0)}%</span>
          </li>
        ))}
      </ul>
      <SrDataTable
        caption={`${totalLabel}: ${totalText} in total`}
        columns={["Item", "Value", "Share"]}
        rows={folded.map((item, i) => [item.label, formatFigure(item.value, format), `${shares[i]!.toFixed(1)}%`])}
      />
    </figure>
  );
}

import { Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import { formatFigure, formatTick, type FigureFormat } from "./format";
import { GHOST_COLOR, seriesColor } from "./palette";
import { SrDataTable } from "./SrDataTable";

export type TrendSeries = { key: string; label: string; ghost?: boolean };
export type TrendDatum = { label: string } & Record<string, string | number | null>;

export type TrendChartProps = {
  data: TrendDatum[];
  series: TrendSeries[];
  kind?: "area" | "line" | "bar";
  format?: FigureFormat;
  ariaLabel: string;
  className?: string;
};

const STAGGER_MS = 350;

export function TrendChart({ data, series, kind = "area", format = "number", ariaLabel, className }: TrendChartProps) {
  const reduced = useReducedMotion();
  if (data.length === 0 || series.length === 0) return <p className="text-sm text-muted-foreground">No data.</p>;

  // Ghost series get no slot, so real series keep the same colours either way.
  let slot = 0;
  const colors = series.map((s) => (s.ghost ? GHOST_COLOR : seriesColor(slot++)));
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: colors[i] }]));
  const lastIndex = data.length - 1;

  return (
    <figure className={cn("min-w-0", className)}>
      <ChartContainer config={config} role="img" aria-label={ariaLabel} className="aspect-auto h-56 w-full min-w-0">
        <ComposedChart data={data} margin={{ top: 20, right: 12, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 8, right: 8 }} />
          <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatTick(v, format)} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={(value, name, item) => (
                  <div className="flex w-full items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2.5 rounded-[2px]" style={{ background: item.color }} />
                      {config[String(name)]?.label ?? name}
                    </span>
                    <span className="font-medium tabular-nums text-foreground">{formatFigure(Number(value), format)}</span>
                  </div>
                )}
              />
            }
          />
          {/* itemSorter null: keep series order; recharts sorts by name by default. */}
          {series.length >= 2 ? <ChartLegend itemSorter={null} content={<ChartLegendContent />} /> : null}
          {series.map((s, i) => {
            const common = {
              dataKey: s.key,
              name: s.key,
              isAnimationActive: !reduced,
              // Series draw in one after another.
              animationBegin: i * STAGGER_MS,
              animationDuration: 600,
            };
            const color = colors[i]!;
            const lastLabel = s.ghost ? null : (
              <LabelList
                dataKey={s.key}
                content={(props) => {
                  if (props.index !== lastIndex || props.value === null || props.value === undefined) return null;
                  return (
                    // Anchored at its end so the label stays inside the plot on narrow screens.
                    <text
                      x={Number(props.x) + (kind === "bar" ? Number(props.width ?? 0) : 0)}
                      y={Number(props.y) - 8}
                      textAnchor="end"
                      className="fill-foreground text-xs font-medium"
                    >
                      {formatFigure(Number(props.value), format)}
                    </text>
                  );
                }}
              />
            );
            if (s.ghost) {
              return <Line key={s.key} {...common} type="monotone" stroke={color} strokeWidth={2} strokeDasharray="4 4" dot={false} />;
            }
            if (kind === "bar") {
              return (
                <Bar key={s.key} {...common} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {lastLabel}
                </Bar>
              );
            }
            if (kind === "line") {
              return (
                <Line key={s.key} {...common} type="monotone" stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4 }}>
                  {lastLabel}
                </Line>
              );
            }
            return (
              <Area key={s.key} {...common} type="monotone" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} activeDot={{ r: 4 }}>
                {lastLabel}
              </Area>
            );
          })}
        </ComposedChart>
      </ChartContainer>
      <SrDataTable
        caption={ariaLabel}
        columns={["Period", ...series.map((s) => s.label)]}
        rows={data.map((d) => [d.label, ...series.map((s) => formatFigure(d[s.key] as number | null, format))])}
      />
    </figure>
  );
}

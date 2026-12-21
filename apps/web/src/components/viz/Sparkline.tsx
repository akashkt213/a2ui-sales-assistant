import { Line, LineChart, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";

export type TrendPoint = { label: string; value: number };

// Decorative: the tile states the value in text, so the sparkline is hidden
// from assistive tech rather than described twice.
export function Sparkline({ data, width = 96, height = 32 }: { data: TrendPoint[]; width?: number; height?: number }) {
  const reduced = useReducedMotion();
  if (data.length < 2) return null;
  return (
    <div aria-hidden="true" data-testid="sparkline">
      <LineChart width={width} height={height} data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Line
          type="monotone"
          dataKey="value"
          stroke="var(--series-1)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={!reduced}
        />
      </LineChart>
    </div>
  );
}

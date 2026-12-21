// How each catalog component looks. Props arrive already resolved and
// checked against the catalog's zod schemas (packages/a2ui/src/catalog.ts),
// so these views are thin wrappers over the plain UI components.
import { Fragment, type ReactNode } from "react";
import { Link as RouterLink } from "@tanstack/react-router";
import type { CatalogComponentName, CatalogProps, ComponentAction } from "@brightleaf/a2ui";
import { Button as UiButton } from "@/components/ui/button";
import { Card as UiCard, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Table as UiTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChoiceChip } from "@/components/chat/ChoiceChip";
import { SuggestionChip } from "@/components/chat/SuggestionChip";
import { Gauge as GaugeView } from "@/components/viz/Gauge";
import { KpiTile } from "@/components/viz/KpiTile";
import { RankBars as RankBarsView } from "@/components/viz/RankBars";
import { ShareDonut } from "@/components/viz/ShareDonut";
import { TrendChart } from "@/components/viz/TrendChart";
import { formatFigure, type FigureFormat } from "@/components/viz/format";
import { cn } from "@/lib/utils";

export type ViewArgs<P> = {
  id: string;
  props: P;
  renderChild: (id: string) => ReactNode;
  emit: (action: ComponentAction) => void;
  busy: boolean;
};

type Views = { [N in CatalogComponentName]: (args: ViewArgs<CatalogProps<N>>) => ReactNode };

/** Renders children in order; keyed by position since an id may repeat. */
export function renderChildren(ids: readonly string[], renderChild: (id: string) => ReactNode) {
  return ids.map((childId, i) => <Fragment key={`${i}:${childId}`}>{renderChild(childId)}</Fragment>);
}

const SKELETON_HEIGHT: Record<string, string> = {
  Text: "h-5",
  Kpi: "h-24",
  Donut: "h-44",
  Trend: "h-56",
  RankBars: "h-32",
  Table: "h-32",
  Gauge: "h-32",
  Chips: "h-8",
  Button: "h-8",
};
export const skeletonHeight = (type?: string) => SKELETON_HEIGHT[type ?? ""] ?? "h-12";

/** The catalog says "inr"; the UI kit says "currency". */
const figure = (format?: "number" | "inr" | "percent"): FigureFormat => (format === "inr" ? "currency" : (format ?? "number"));

const GAP = { sm: "gap-2", md: "gap-4", lg: "gap-6" } as const;
const NoData = () => <p className="a2ui-muted text-sm text-muted-foreground">No data.</p>;

export const catalogViews: Views = {
  Column: ({ props, renderChild }) => (
    <div className={cn("flex min-w-0 flex-col", GAP[props.gap ?? "md"])}>{renderChildren(props.children, renderChild)}</div>
  ),

  Row: ({ props, renderChild }) => (
    <div
      className={cn("grid min-w-0", GAP[props.gap ?? "md"])}
      // min(100%, …) lets a child narrower than minWidth still fit on a phone.
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${props.minWidth ?? 12}rem), 1fr))` }}
    >
      {renderChildren(props.children, renderChild)}
    </div>
  ),

  Card: ({ props, renderChild }) => (
    <UiCard className="a2ui-card min-w-0 gap-3">
      {props.title || props.subtitle ? (
        <CardHeader>
          {props.title ? <CardTitle>{props.title}</CardTitle> : null}
          {props.subtitle ? <CardDescription>{props.subtitle}</CardDescription> : null}
        </CardHeader>
      ) : null}
      <CardContent className="min-w-0">{renderChild(props.child)}</CardContent>
    </UiCard>
  ),

  Text: ({ props }) => {
    const variant = props.variant ?? "body";
    const className = cn(
      "a2ui-text",
      variant === "heading" && "font-heading text-base font-semibold",
      variant === "body" && "text-sm leading-relaxed",
      variant === "caption" && "text-xs text-muted-foreground",
    );
    return variant === "heading" ? (
      <h3 className={className} data-variant={variant}>{props.text}</h3>
    ) : (
      <p className={className} data-variant={variant}>{props.text}</p>
    );
  },

  Divider: () => <Separator />,

  Kpi: ({ props }) => (
    <KpiTile
      label={props.label}
      value={props.value}
      format={figure(props.format)}
      change={props.change}
      goodWhen={props.goodWhen}
      note={props.note}
      trend={props.trend}
    />
  ),

  Donut: ({ props }) => <ShareDonut items={props.items} totalLabel={props.totalLabel} format={figure(props.format)} />,

  Trend: ({ props }) => (
    <TrendChart ariaLabel={props.label} data={props.data} series={props.series} kind={props.kind} format={figure(props.format)} />
  ),

  RankBars: ({ props }) => (
    <div className="flex flex-col gap-2">
      <span className="sr-only">{props.label}</span>
      <RankBarsView items={props.items} format={figure(props.format)} />
    </div>
  ),

  Gauge: ({ props }) => <GaugeView label={props.label} value={props.value} tone={props.tone} />,

  Table: ({ props }) => {
    if (props.rows.length === 0) return <NoData />;
    const cell = (value: unknown, format?: "number" | "inr" | "percent") => {
      if (value === null || value === undefined) return "—";
      if (typeof value === "number") return formatFigure(value, figure(format));
      return String(value);
    };
    return (
      <UiTable className="a2ui-table">
        <TableHeader>
          <TableRow>
            {props.columns.map((c) => (
              <TableHead key={c.key} className={cn(c.format && "text-right")}>{c.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.rows.map((row, i) => (
            <TableRow key={i}>
              {props.columns.map((c) => (
                <TableCell key={c.key} className={cn(c.format && "text-right tabular-nums")}>{cell(row[c.key], c.format)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </UiTable>
    );
  },

  KeyValue: ({ props }) => {
    if (props.items.length === 0) return <NoData />;
    return (
      <dl className="a2ui-kv grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        {props.items.map((item, i) => (
          <Fragment key={i}>
            <dt className="text-muted-foreground">{item.label}</dt>
            <dd className="tabular-nums">{item.value === null ? "—" : typeof item.value === "number" ? formatFigure(item.value) : item.value}</dd>
          </Fragment>
        ))}
      </dl>
    );
  },

  Button: ({ props, emit, busy }) => (
    <UiButton
      type="button"
      variant={props.variant === "borderless" ? "ghost" : "default"}
      disabled={busy}
      onClick={() => emit(props.action)}
      className="self-start"
    >
      {props.label}
    </UiButton>
  ),

  Chips: ({ props, emit, busy }) => {
    if (props.options.length === 0) return <NoData />;
    const choice = props.selected !== undefined;
    return (
      <div className="flex flex-wrap gap-2" role={choice ? "group" : undefined}>
        {props.options.map((option, i) =>
          choice && option.value !== undefined ? (
            <ChoiceChip key={i} selected={option.value === props.selected} disabled={busy} onClick={() => emit(option.action)}>
              {option.label}
            </ChoiceChip>
          ) : (
            <SuggestionChip key={i} disabled={busy} onClick={() => emit(option.action)}>
              {option.label}
            </SuggestionChip>
          ),
        )}
      </div>
    );
  },

  Link: ({ props }) => (
    <RouterLink
      to={props.to}
      search={props.search as never}
      className="a2ui-link inline-flex items-center gap-1 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {props.label} →
    </RouterLink>
  ),
};

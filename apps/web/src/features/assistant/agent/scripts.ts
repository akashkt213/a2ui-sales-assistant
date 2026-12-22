// The local agent's answers. Each answer is a list of steps in realistic
// streaming order: lead text, createSurface, the layout (with root), the data
// piece by piece, then follow-up chips. Everything that is data is bound with
// { "@path" }, so the layout shows as skeletons before the numbers arrive.
import { CATALOG_ID, type A2uiAction, type AgentEvent, type ComponentAction } from "@brightleaf/a2ui";
import type { CategorySales, SalesSnapshot } from "@brightleaf/fixtures";
import { formatFigure, inrShort } from "@/components/viz/format";
import { findCategory, findUnknownTerm, matchIntent } from "./intents";

export type Step = { delay: number; event: AgentEvent };
type Component = { id: string; component: string } & Record<string, unknown>;

const V = "1.0";
const WORDS_PER_CHUNK = 3;
const DELAY = { word: 45, surface: 120, layout: 150, data: 120, chips: 150 } as const;

// ---------------------------------------------------------------------------
// Step builders

function lead(text: string): Step[] {
  const words = text.split(/\s+/).filter(Boolean);
  const steps: Step[] = [];
  for (let i = 0; i < words.length; i += WORDS_PER_CHUNK) {
    const chunk = words.slice(i, i + WORDS_PER_CHUNK).join(" ");
    const last = i + WORDS_PER_CHUNK >= words.length;
    steps.push({ delay: DELAY.word, event: { type: "text", delta: last ? chunk : `${chunk} ` } });
  }
  return steps;
}

const a2ui = (message: unknown, delay: number): Step => ({ delay, event: { type: "a2ui", message } });
const bind = (path: string) => ({ "@path": path });

type SurfacePlan = {
  surfaceId: string;
  components: Component[];
  data: [path: string, value: unknown][];
  /** Sent last, as its own update; the root already lists its id. */
  followUps?: Component;
};

function surfaceSteps({ surfaceId, components, data, followUps }: SurfacePlan): Step[] {
  return [
    a2ui({ version: V, createSurface: { surfaceId, catalogId: CATALOG_ID } }, DELAY.surface),
    a2ui({ version: V, updateComponents: { surfaceId, components } }, DELAY.layout),
    ...data.map(([path, value]) => a2ui({ version: V, updateDataModel: { surfaceId, path, value } }, DELAY.data)),
    ...(followUps ? [a2ui({ version: V, updateComponents: { surfaceId, components: [followUps] } }, DELAY.chips)] : []),
  ];
}

const ask = (question: string): { label: string; action: ComponentAction } => ({
  label: question,
  action: { event: { name: "ask", context: { question }, userMessage: question } },
});

const chips = (id: string, questions: string[]): Component => ({ id, component: "Chips", options: questions.map(ask) });

// ---------------------------------------------------------------------------
// Figures

const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const byRevenue = (cs: readonly CategorySales[]) => [...cs].sort((a, b) => b.revenue - a.revenue);
const largest = (s: SalesSnapshot) => byRevenue(s.categories)[0];

const isEmpty = (s: SalesSnapshot) =>
  s.categories.length === 0 && s.months.length === 0 && s.stores.length === 0 && s.revenue.value === 0;

// Unrounded, so the lead and the KPI each round once: rounding the KPI's
// 43.5 again would make the sentence say 44% when the change is 43.46%.
function changePct(recent: number, previous: number | null): number | null {
  return previous === null || previous <= 0 ? null : ((recent - previous) / previous) * 100;
}
const roundChange = (c: number | null) => (c === null ? null : round1(c));

/** The last (up to) three months against the (up to) three before them. */
function periods<T>(values: readonly T[]) {
  const recent = values.slice(-3);
  const previous = values.slice(Math.max(0, values.length - 6), Math.max(0, values.length - 3));
  return { recent, previous: previous.length > 0 ? previous : null };
}

const SPAN = ["", "last month", "last two months", "last three months"];
const plural = (n: number, one: string, many: string) => `${formatFigure(n)} ${n === 1 ? one : many}`;
const movement = (change: number | null, against: string) =>
  change === null ? "" : Math.round(change) === 0 ? `, level with ${against}` : `, ${change > 0 ? "up" : "down"} ${Math.abs(Math.round(change))}% on ${against}`;

const targetTone = (p: number) => (p >= 90 ? "good" : p >= 70 ? "warn" : "bad");

// ---------------------------------------------------------------------------
// Answers

type Ctx = { snapshot: SalesSnapshot; surfaceId: string };

function salesAnswer({ snapshot: s, surfaceId }: Ctx): Step[] {
  const top = largest(s);
  const text =
    `You took ${plural(s.figures.orders, "order", "orders")} worth ${inrShort(s.revenue.value)} across ` +
    `${plural(s.categories.length, "category", "categories")}.` +
    (top ? ` ${top.name} bring in the most.` : "");
  const followUps = ["Show my top products", "Break down sales by category"];
  if (top) followUps.push(`How did ${top.name.toLowerCase()} do this quarter?`);
  // No target set for the month: leave the gauge out rather than show 0%.
  const target = s.figures.target_pct;

  return [
    ...lead(text),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["kpis", "category_card", "follow_ups"], gap: "lg" },
        { id: "kpis", component: "Row", children: ["kpi_revenue", "kpi_orders", "kpi_aov", "kpi_returns", ...(target === null ? [] : ["target"])], minWidth: 10 },
        { id: "kpi_revenue", component: "Kpi", label: "Revenue", value: bind("/kpis/revenue"), format: "inr" },
        { id: "kpi_orders", component: "Kpi", label: "Orders", value: bind("/kpis/orders"), format: "number" },
        { id: "kpi_aov", component: "Kpi", label: "Avg order value", value: bind("/kpis/aov"), format: "inr" },
        { id: "kpi_returns", component: "Kpi", label: "Return rate", value: bind("/kpis/return_rate"), format: "percent", goodWhen: "down" },
        ...(target === null ? [] : [{ id: "target", component: "Gauge", label: "Monthly target", value: bind("/target/value"), tone: bind("/target/tone") }]),
        { id: "category_card", component: "Card", title: "Revenue by category", child: "by_category" },
        { id: "by_category", component: "RankBars", label: "Revenue by category", items: bind("/categories"), format: "inr" },
      ],
      data: [
        ["/kpis/revenue", s.revenue.value],
        ["/kpis/orders", s.figures.orders],
        ["/kpis/aov", s.figures.orders > 0 ? Math.round(s.revenue.value / s.figures.orders) : null],
        ["/kpis/return_rate", s.figures.return_rate_pct],
        ...(target === null ? [] : [["/target", { value: target, tone: targetTone(target) }] as [string, unknown]]),
        ["/categories", byRevenue(s.categories).map((c) => ({ label: c.name, value: c.revenue }))],
      ],
      followUps: chips("follow_ups", followUps),
    }),
  ];
}

function productsAnswer({ snapshot: s, surfaceId }: Ctx): Step[] {
  const top = largest(s);
  const best = s.topProducts[0];
  const text =
    (top ? `${top.name} lead with ${inrShort(top.revenue)} in sales.` : "Here are your sales by category.") +
    (best ? ` Your best seller is the ${best.name} at ${inrShort(best.revenue)}.` : "");

  return [
    ...lead(text),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["table_card", "best_card", "open_products"], gap: "lg" },
        { id: "table_card", component: "Card", title: "Sales by category", child: "sales_table" },
        {
          id: "sales_table",
          component: "Table",
          columns: [
            { key: "category", label: "Category" },
            { key: "units", label: "Units", format: "number" },
            { key: "revenue", label: "Revenue", format: "inr" },
            { key: "share", label: "Share", format: "percent" },
          ],
          rows: bind("/categories"),
        },
        { id: "best_card", component: "Card", title: "Best sellers", child: "best_sellers" },
        { id: "best_sellers", component: "RankBars", label: "Best sellers", items: bind("/top_products"), format: "inr" },
        { id: "open_products", component: "Link", label: "Open products", to: "/products" },
      ],
      data: [
        [
          "/categories",
          byRevenue(s.categories).map((c) => ({
            category: c.name,
            units: c.units,
            revenue: c.revenue,
            share: round1(pct(c.revenue, s.revenue.value)),
          })),
        ],
        ["/top_products", s.topProducts.map((p) => ({ label: p.name, value: p.revenue, note: p.category }))],
      ],
    }),
  ];
}

function performanceAnswer({ snapshot: s, surfaceId }: Ctx, question: string): Step[] {
  if (s.months.length === 0) return noHistoryAnswer(surfaceId);

  const category = findCategory(question, s.categories);
  const unknownTerm = category ? undefined : findUnknownTerm(question);
  const revenueSeries = category ? category.monthly : s.months.map((m) => m.revenue);

  const revenue = periods(revenueSeries);
  const returns = periods(s.months.map((m) => m.returns));
  const orders = periods(s.months.map((m) => m.orders));
  const recentRevenue = sum(revenue.recent);
  const revenueChange = changePct(recentRevenue, revenue.previous && sum(revenue.previous));
  const allRecentRevenue = sum(periods(s.months.map((m) => m.revenue)).recent);
  const span = SPAN[revenue.recent.length]!;

  const subject = category ? `${category.name} brought in` : "Revenue was";
  const text =
    (unknownTerm ? `I don't track ${unknownTerm} separately, so here are all your sales. ` : "") +
    `${subject} ${inrShort(recentRevenue)} over the ${span}${movement(revenueChange, `the ${revenue.recent.length === 1 ? "month" : "months"} before`)}.`;

  const bestIndex = revenueSeries.indexOf(Math.max(...revenueSeries));
  const summary = `${s.months[bestIndex]!.label} was the strongest month${category ? ` for ${category.name.toLowerCase()}` : ""} at ${inrShort(revenueSeries[bestIndex]!)}.`;
  const sparkline = (values: number[]) => values.map((value, i) => ({ label: s.months[i]!.label, value }));
  const scope = category ? ", all categories" : "";
  const title = category ? `Monthly sales · ${category.name}` : "Monthly sales";
  const top = largest(s);

  return [
    ...lead(text),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["kpis", "chart_card", "summary", "follow_ups"], gap: "lg" },
        { id: "kpis", component: "Row", children: ["kpi_revenue", "kpi_returns", "kpi_aov"], minWidth: 12 },
        {
          id: "kpi_revenue",
          component: "Kpi",
          label: category ? `${category.name} revenue` : "Revenue",
          value: bind("/kpis/revenue/value"),
          change: bind("/kpis/revenue/change"),
          trend: bind("/kpis/revenue/trend"),
          format: "inr",
          note: `vs the previous ${revenue.recent.length === 1 ? "month" : "months"}`,
        },
        {
          id: "kpi_returns",
          component: "Kpi",
          label: `Returns${scope}`,
          value: bind("/kpis/returns/value"),
          change: bind("/kpis/returns/change"),
          trend: bind("/kpis/returns/trend"),
          format: "inr",
          goodWhen: "down",
        },
        { id: "kpi_aov", component: "Kpi", label: `Avg order value${scope}`, value: bind("/kpis/aov"), format: "inr", note: span },
        { id: "chart_card", component: "Card", title, child: "chart" },
        {
          id: "chart",
          component: "Trend",
          label: title,
          data: bind("/monthly"),
          series: category ? [{ key: "revenue", label: `${category.name} revenue` }] : [{ key: "revenue", label: "Revenue" }, { key: "returns", label: "Returns" }],
          kind: "area",
          format: "inr",
        },
        { id: "summary", component: "Text", text: bind("/summary"), variant: "caption" },
      ],
      data: [
        ["/kpis/revenue", { value: recentRevenue, change: roundChange(revenueChange), trend: sparkline(revenueSeries) }],
        [
          "/kpis/returns",
          {
            value: sum(returns.recent),
            change: roundChange(changePct(sum(returns.recent), returns.previous && sum(returns.previous))),
            trend: sparkline(s.months.map((m) => m.returns)),
          },
        ],
        ["/kpis/aov", sum(orders.recent) > 0 ? Math.round(allRecentRevenue / sum(orders.recent)) : null],
        [
          "/monthly",
          s.months.map((m, i) => (category ? { label: m.label, revenue: revenueSeries[i]! } : { label: m.label, revenue: m.revenue, returns: m.returns })),
        ],
        ["/summary", summary],
      ],
      followUps: chips("follow_ups", [
        "Break down sales by category",
        "Show my top products",
        category || !top ? "How much did we sell?" : `How did ${top.name.toLowerCase()} do this quarter?`,
      ]),
    }),
  ];
}

type Metric = "revenue" | "units";

function donutData(s: SalesSnapshot, metric: Metric): [string, unknown][] {
  return [
    ["/donut/items", s.categories.map((c) => ({ label: c.name, value: metric === "units" ? c.units : c.revenue }))],
    ["/donut/totalLabel", metric === "units" ? "units sold" : "revenue"],
    ["/donut/format", metric === "units" ? "number" : "inr"],
    ["/metric", metric],
  ];
}

const metricChip = (label: string, metric: Metric) => ({
  label,
  value: metric,
  action: { event: { name: "breakdown.metric", context: { metric } } },
});

function breakdownAnswer({ snapshot: s, surfaceId }: Ctx): Step[] {
  const top = largest(s);
  const topUnits = [...s.categories].sort((a, b) => b.units - a.units)[0];
  const bigStore = [...s.stores].sort((a, b) => b.revenue - a.revenue)[0];
  const text =
    (top ? `${top.name} make up ${Math.round(pct(top.revenue, s.revenue.value))}% of your revenue.` : "Here is how your sales split.") +
    (bigStore ? ` ${bigStore.name} is your biggest store at ${inrShort(bigStore.revenue)}.` : "");
  const insight =
    top && topUnits && top !== topUnits
      ? `${topUnits.name} sell the most units, but ${top.name.toLowerCase()} bring in the most revenue.`
      : top
        ? `${top.name} lead on both revenue and units.`
        : "No category figures yet.";

  return [
    ...lead(text),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["metric", "split", "insight"], gap: "lg" },
        { id: "metric", component: "Chips", options: [metricChip("By revenue", "revenue"), metricChip("By units", "units")], selected: bind("/metric") },
        { id: "split", component: "Row", children: ["category_card", "store_card"], minWidth: 18 },
        { id: "category_card", component: "Card", title: "By category", child: "donut" },
        { id: "donut", component: "Donut", items: bind("/donut/items"), totalLabel: bind("/donut/totalLabel"), format: bind("/donut/format") },
        { id: "store_card", component: "Card", title: "Revenue by store", child: "stores" },
        { id: "stores", component: "RankBars", label: "Revenue by store", items: bind("/stores"), format: "inr" },
        { id: "insight", component: "Text", text: bind("/insight"), variant: "caption" },
      ],
      data: [
        ...donutData(s, "revenue"),
        ["/stores", s.stores.map((x) => ({ label: x.name, value: x.revenue, note: x.city ?? "Online" }))],
        ["/insight", insight],
      ],
    }),
  ];
}

/** Toggling the breakdown changes its surface in place: data only, no text. */
function breakdownMetric(s: SalesSnapshot, surfaceId: string, metric: Metric): Step[] {
  return donutData(s, metric).map(([path, value]) => a2ui({ version: V, updateDataModel: { surfaceId, path, value } }, DELAY.data));
}

const SUGGESTIONS = ["How much did we sell?", "Show my top products", "How did electronics do this quarter?", "Break down sales by category"];

function helpAnswer(surfaceId: string): Step[] {
  return [
    ...lead("I can answer questions about your sales: what sold, where, and how it changed. Try one of these:"),
    ...surfaceSteps({
      surfaceId,
      components: [{ id: "root", component: "Column", children: ["suggestions"] }, chips("suggestions", SUGGESTIONS)],
      data: [],
    }),
  ];
}

function noSalesAnswer(surfaceId: string): Step[] {
  return [
    ...lead("I can't find any sales yet, so there's nothing to show. Once orders come in, they'll appear on the Sales page."),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["open_sales"] },
        { id: "open_sales", component: "Link", label: "Open sales", to: "/sales" },
      ],
      data: [],
    }),
  ];
}

function noHistoryAnswer(surfaceId: string): Step[] {
  return [
    ...lead("I don't have monthly figures yet, so I can't show how sales changed. Here's what I can show:"),
    ...surfaceSteps({
      surfaceId,
      components: [
        { id: "root", component: "Column", children: ["suggestions"] },
        chips("suggestions", ["How much did we sell?", "Show my top products", "Break down sales by category"]),
      ],
      data: [],
    }),
  ];
}

// ---------------------------------------------------------------------------
// Entry points

export function answerQuestion(question: string, snapshot: SalesSnapshot, nextSurfaceId: () => string): Step[] {
  const intent = matchIntent(question);
  const surfaceId = nextSurfaceId();
  if (intent === "help") return helpAnswer(surfaceId);
  if (isEmpty(snapshot)) return noSalesAnswer(surfaceId);
  const ctx = { snapshot, surfaceId };
  switch (intent) {
    case "sales":
      return salesAnswer(ctx);
    case "products":
      return productsAnswer(ctx);
    case "performance":
      return performanceAnswer(ctx, question);
    case "breakdown":
      return breakdownAnswer(ctx);
  }
}

export function answerAction(action: A2uiAction, snapshot: SalesSnapshot, nextSurfaceId: () => string): Step[] {
  const question = action.context.question;
  if (action.name === "ask" && typeof question === "string" && question.trim()) {
    return answerQuestion(question, snapshot, nextSurfaceId);
  }
  const metric = action.context.metric;
  if (action.name === "breakdown.metric" && (metric === "revenue" || metric === "units")) {
    return breakdownMetric(snapshot, action.surfaceId, metric);
  }
  return helpAnswer(nextSurfaceId());
}

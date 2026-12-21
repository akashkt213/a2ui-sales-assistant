// Our custom A2UI catalog: the only components an agent may use. Each schema
// describes a component's props *after* bindings resolve; the wire form (where
// any prop may be a { "@path" } binding) is derived from it. React-free, so the
// server can serve catalog.json and, later, check its agent's output.
import { z } from "zod";
import { Binding, ComponentAction, Identifier } from "./protocol.ts";

export const CATALOG_ID = "https://brightleaf.example/a2ui/catalogs/sales/v1/catalog.json";

export const LINK_ROUTES = ["/sales", "/products", "/stores", "/reports"] as const;

const Format = z.enum(["number", "inr", "percent"]).describe("How numbers are shown: plain, ₹ in lakh/crore, or a percentage.");
const Gap = z.enum(["sm", "md", "lg"]);
const Children = z.array(Identifier).describe("Ids of the child components, in order.");
const LabelValue = z.object({ label: z.string(), value: z.number() }).strict();

export const catalogSchemas = {
  Column: z
    .object({ children: Children, gap: Gap.optional() })
    .strict()
    .describe("Stacks children vertically. Use as the root of every answer."),
  Row: z
    .object({
      children: Children,
      gap: Gap.optional(),
      minWidth: z.number().positive().max(60).optional().describe("Minimum child width in rem before the row wraps. Default 12."),
    })
    .strict()
    .describe("Lays children side by side in a grid that wraps on narrow screens. Use for a set of KPIs or two charts."),
  Card: z
    .object({ title: z.string().optional(), subtitle: z.string().optional(), child: Identifier })
    .strict()
    .describe("A titled panel around one child, usually a chart or table."),
  Text: z
    .object({ text: z.union([z.string(), z.number()]), variant: z.enum(["heading", "body", "caption"]).optional() })
    .strict()
    .describe("A line of text. Use caption for a one-sentence insight under a chart."),
  Divider: z.object({}).strict().describe("A horizontal rule between sections."),
  Kpi: z
    .object({
      label: z.string(),
      value: z.number().nullable(),
      format: Format.optional(),
      change: z.number().nullable().optional().describe("Percentage change against the comparison period."),
      goodWhen: z.enum(["up", "down"]).optional().describe("Which direction is good. Use down for returns and costs."),
      note: z.string().optional(),
      trend: z.array(LabelValue).optional().describe("Points for a small sparkline, oldest first."),
    })
    .strict()
    .describe("One headline number, optionally with its change and a sparkline."),
  Donut: z
    .object({ items: z.array(LabelValue), totalLabel: z.string().describe("What the centre total is, e.g. revenue."), format: Format.optional() })
    .strict()
    .describe("Shares of a whole, up to about 8 items. Use for a breakdown by category."),
  Trend: z
    .object({
      label: z.string().describe("What the chart shows; also its accessible name."),
      data: z.array(z.object({ label: z.string() }).catchall(z.number().nullable())).describe("One row per period, oldest first."),
      series: z
        .array(z.object({ key: z.string(), label: z.string(), ghost: z.boolean().optional() }).strict())
        .min(1)
        .describe("Which keys of each row to plot. A ghost series is drawn dashed, as context."),
      kind: z.enum(["area", "line", "bar"]).optional(),
      format: Format.optional(),
    })
    .strict()
    .describe("Values over time. Use for monthly sales."),
  RankBars: z
    .object({
      label: z.string(),
      items: z.array(z.object({ label: z.string(), value: z.number(), note: z.string().optional() }).strict()),
      format: Format.optional(),
    })
    .strict()
    .describe("Items ranked by value as horizontal bars. Use for stores or best sellers."),
  Gauge: z
    .object({ label: z.string(), value: z.number().nullable().describe("0–100."), tone: z.enum(["good", "warn", "bad"]).optional() })
    .strict()
    .describe("Progress towards a goal, such as a monthly target."),
  Table: z
    .object({
      columns: z.array(z.object({ key: z.string(), label: z.string(), format: Format.optional() }).strict()).min(1),
      rows: z.array(z.record(z.string(), z.unknown())),
    })
    .strict()
    .describe("Exact figures in rows and columns, when the reader needs the numbers themselves."),
  KeyValue: z
    .object({ items: z.array(z.object({ label: z.string(), value: z.union([z.string(), z.number(), z.null()]) }).strict()) })
    .strict()
    .describe("A short list of labelled facts."),
  Button: z
    .object({ label: z.string(), action: ComponentAction, variant: z.enum(["primary", "borderless"]).optional() })
    .strict()
    .describe("Sends an action to the agent when pressed."),
  Chips: z
    .object({
      options: z.array(z.object({ label: z.string(), value: z.string().optional(), action: ComponentAction }).strict()),
      selected: z.string().optional().describe("The value of the chosen option, when the chips are a choice."),
    })
    .strict()
    .describe(
      "Follow-up questions (action name ask, context { question }), or a choice between views when selected is set.",
    ),
  Link: z
    .object({
      label: z.string(),
      to: z.enum(LINK_ROUTES),
      search: z.record(z.string(), z.string()).optional(),
    })
    .strict()
    .describe("A link to another page of the app. Only these routes are allowed."),
} as const;

export type CatalogComponentName = keyof typeof catalogSchemas;
export type CatalogProps<N extends CatalogComponentName> = z.infer<(typeof catalogSchemas)[N]>;

export const isCatalogComponent = (name: string): name is CatalogComponentName => Object.hasOwn(catalogSchemas, name);

// Child references are structure, not data, so they can't be bound.
const UNBINDABLE = new Set(["children", "child"]);

/** The wire form of a component: the envelope plus props that may be bound. */
export function wireSchema(name: CatalogComponentName) {
  const shape = catalogSchemas[name].shape as Record<string, z.ZodType>;
  const props = Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => {
      const optional = schema instanceof z.ZodOptional;
      const inner = optional ? (schema as z.ZodOptional<z.ZodType>).unwrap() : schema;
      const wire = UNBINDABLE.has(key) ? inner : z.union([inner, Binding]);
      return [key, optional ? wire.optional() : wire];
    }),
  );
  return z.object({ id: Identifier, component: z.literal(name), ...props }).strict();
}

const INSTRUCTIONS = `Answer every question with one surface: a short lead sentence as text first, then createSurface with this catalogId, then updateComponents, then updateDataModel.
- Use only the components in this catalog. Component ids are snake_case identifiers; exactly one component is "root", and it should be a Column.
- Bind every piece of data with { "@path": "/json/pointer" } and send the values in updateDataModel, so the layout can show before the numbers arrive. Literal values are fine for labels and fixed options.
- Money is in rupees; use format "inr". Percentages are numbers like 4.8 with format "percent".
- Kpi: one headline figure. Put several in a Row. Set goodWhen "down" for returns.
- Gauge: progress towards a target, 0–100, with tone good (90+), warn (70–89) or bad.
- Trend: monthly figures over time, inside a Card. Plot measures with the same unit on one chart; never use two scales.
- Donut: shares of a whole (up to 8 items). RankBars: ranked items such as stores or best sellers.
- Table: when exact figures matter. KeyValue: a few labelled facts.
- Chips: end each answer with 2–3 follow-up questions, each { label, action: { event: { name: "ask", context: { question } } } }. For a choice between views, give each option a value and set selected.
- Link: only to ${LINK_ROUTES.join(", ")}.
- When there is no data, say so in the lead and keep the surface small.`;

const toJson = (schema: z.ZodType) => {
  const { $schema: _drop, ...json } = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  return json;
};

// Every bindable prop would repeat the binding schema inline; point them all
// at one definition instead.
function shareBinding(node: unknown, binding: string): unknown {
  if (JSON.stringify(node) === binding) return { $ref: "#/$defs/DataBinding" };
  if (Array.isArray(node)) return node.map((n) => shareBinding(n, binding));
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, shareBinding(v, binding)]));
  }
  return node;
}

/** The catalog document given to an agent. Regenerate with `pnpm catalog:generate`. */
export function buildCatalogJson() {
  const bindingJson = toJson(Binding);
  const binding = JSON.stringify(bindingJson);
  const components = Object.fromEntries(
    (Object.keys(catalogSchemas) as CatalogComponentName[]).map((name) => [
      name,
      { description: catalogSchemas[name].description, ...(shareBinding(toJson(wireSchema(name)), binding) as object) },
    ]),
  );
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: CATALOG_ID,
    protocolVersion: "1.0",
    title: "Brightleaf sales assistant catalog",
    description: "Components for answering questions about retail sales: KPIs, charts, tables and follow-up chips.",
    instructions: INSTRUCTIONS,
    components,
    $defs: { DataBinding: { description: "Reads the value at a JSON Pointer in the surface's data model.", ...bindingJson } },
  };
}


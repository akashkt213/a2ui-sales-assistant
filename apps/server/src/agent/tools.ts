// The sales tools the agent may call. Their inputs are zod schemas so a
// model's arguments are checked before any data is read; their outputs are
// slices of the shared SalesSnapshot, so a real data source only has to meet
// that one contract. Definitions only: no handlers yet.
import { z } from "zod";
import type { CategorySales, MonthSales, SalesSnapshot, StoreSales, TopProduct } from "@brightleaf/fixtures";

const NoInput = z.object({}).strict();

export const salesToolInputs = {
  get_summary: NoInput.describe("Headline figures: revenue, orders, units, new customers, return rate and progress against this month's target."),
  get_monthly: z
    .object({ months: z.number().int().min(1).max(24).describe("How many recent months to return, newest last.") })
    .strict()
    .describe("Revenue, returns and orders per month, oldest first."),
  get_categories: NoInput.describe("Revenue and units for each product category, with a monthly revenue series."),
  list_stores: NoInput.describe("Orders, revenue and return rate for each store; the online store has no city."),
  list_top_products: z
    .object({ n: z.number().int().min(1).max(20).describe("How many products to return.") })
    .strict()
    .describe("The best-selling products by revenue, highest first."),
} as const;

export type SalesToolName = keyof typeof salesToolInputs;
export type SalesToolInput<N extends SalesToolName> = z.infer<(typeof salesToolInputs)[N]>;

export type SalesToolOutputs = {
  get_summary: Pick<SalesSnapshot, "company" | "figures" | "revenue">;
  get_monthly: MonthSales[];
  get_categories: CategorySales[];
  list_stores: StoreSales[];
  list_top_products: TopProduct[];
};

/** What a data source implements to back the tools. */
export type SalesTools = {
  [N in SalesToolName]: (input: SalesToolInput<N>, signal: AbortSignal) => Promise<SalesToolOutputs[N]>;
};

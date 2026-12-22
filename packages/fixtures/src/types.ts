import { z } from "zod";

// The schema doubles as the contract a real sales API adapter will have to
// meet later; the fixture is checked against it too.
const Money = z.number().finite().nonnegative();
const Count = z.number().int().nonnegative();

export const SalesSnapshot = z.object({
  company: z.object({ id: z.number().int(), name: z.string().min(1) }),
  figures: z.object({
    orders: Count,
    units: Count,
    new_customers_30d: Count,
    /** returns ÷ revenue × 100 */
    return_rate_pct: z.number().finite().nonnegative(),
    /** share of this month's revenue target reached; null when no target is set */
    target_pct: z.number().finite().nonnegative().nullable(),
  }),
  revenue: z.object({ value: Money, orders: Count }),
  /** `monthly` holds one value per entry in `months`, oldest first. */
  categories: z.array(z.object({ name: z.string().min(1), units: Count, revenue: Money, monthly: z.array(Money) })),
  /** Oldest first. `month` is YYYY-MM. */
  months: z.array(
    z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), label: z.string().min(1), revenue: Money, returns: Money, orders: Count }),
  ),
  /** `city` is null for the online store. */
  stores: z.array(
    z.object({ name: z.string().min(1), city: z.string().min(1).nullable(), orders: Count, revenue: Money, return_rate_pct: z.number().finite().nonnegative() }),
  ),
  /** By revenue, highest first. */
  topProducts: z.array(z.object({ id: z.number().int(), name: z.string().min(1), category: z.string().min(1), units: Count, revenue: Money })),
});

export type SalesSnapshot = z.infer<typeof SalesSnapshot>;
export type CategorySales = SalesSnapshot["categories"][number];
export type MonthSales = SalesSnapshot["months"][number];
export type StoreSales = SalesSnapshot["stores"][number];
export type TopProduct = SalesSnapshot["topProducts"][number];

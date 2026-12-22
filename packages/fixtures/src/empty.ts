import type { SalesSnapshot } from "./types.ts";

/** A store with no sales yet; every assistant answer has to cope with it. */
export const emptySnapshot: SalesSnapshot = {
  company: { id: 1, name: "Brightleaf Stores" },
  figures: { orders: 0, units: 0, new_customers_30d: 0, return_rate_pct: 0, target_pct: null },
  revenue: { value: 0, orders: 0 },
  categories: [],
  months: [],
  stores: [],
  topProducts: [],
};

// Cleans a snapshot from any source before the assistant sees it. Pure, so
// the real API adapter can reuse it unchanged.
import type { SalesSnapshot } from "./types.ts";

export function normalizeSnapshot(snapshot: SalesSnapshot): SalesSnapshot {
  return {
    ...snapshot,
    // An empty category or store would only add a zero bar to every chart.
    categories: snapshot.categories.filter((c) => c.units > 0 || c.revenue > 0),
    stores: snapshot.stores.filter((s) => s.orders > 0 || s.revenue > 0),
    // Answers read "top products" as "first n", so the order must be right.
    topProducts: [...snapshot.topProducts].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
  };
}

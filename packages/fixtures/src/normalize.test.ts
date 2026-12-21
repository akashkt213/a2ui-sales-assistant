import { brightleafSnapshot } from "./brightleaf.ts";
import { emptySnapshot } from "./empty.ts";
import { normalizeSnapshot } from "./normalize.ts";
import type { SalesSnapshot } from "./types.ts";

const base: SalesSnapshot = {
  ...emptySnapshot,
  categories: [
    { name: "Toys", units: 0, revenue: 0, monthly: [] },
    { name: "Garden", units: 3, revenue: 0, monthly: [] },
    { name: "Books", units: 0, revenue: 500, monthly: [] },
  ],
  stores: [
    { name: "Closed", city: "Pune", orders: 0, revenue: 0, return_rate_pct: 0 },
    { name: "Open", city: "Pune", orders: 2, revenue: 100, return_rate_pct: 1 },
  ],
  topProducts: [
    { id: 1, name: "B", category: "Books", units: 1, revenue: 10 },
    { id: 2, name: "A", category: "Books", units: 1, revenue: 30 },
    { id: 3, name: "C", category: "Books", units: 1, revenue: 10 },
  ],
};

test("drops categories with no units and no revenue", () => {
  expect(normalizeSnapshot(base).categories.map((c) => c.name)).toEqual(["Garden", "Books"]);
});

test("drops stores with no orders and no revenue", () => {
  expect(normalizeSnapshot(base).stores.map((x) => x.name)).toEqual(["Open"]);
});

test("sorts top products by revenue, ties by name", () => {
  expect(normalizeSnapshot(base).topProducts.map((p) => p.name)).toEqual(["A", "B", "C"]);
});

test("doesn't mutate its input", () => {
  const copy = structuredClone(base);
  normalizeSnapshot(base);
  expect(base).toEqual(copy);
});

test("leaves the Brightleaf fixture and an empty snapshot unchanged", () => {
  expect(normalizeSnapshot(brightleafSnapshot)).toEqual(brightleafSnapshot);
  expect(normalizeSnapshot(emptySnapshot)).toEqual(emptySnapshot);
});

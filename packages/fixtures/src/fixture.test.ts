import { brightleafSnapshot as s } from "./brightleaf.ts";
import { emptySnapshot } from "./empty.ts";
import { SalesSnapshot } from "./types.ts";

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const FIVE_CRORE = 50_000_000;

test("matches the SalesSnapshot schema", () => {
  expect(SalesSnapshot.parse(s)).toEqual(s);
  expect(SalesSnapshot.parse(emptySnapshot)).toEqual(emptySnapshot);
});

test("categories, months and stores each total ₹5 Cr", () => {
  expect(sum(s.categories.map((c) => c.revenue))).toBe(FIVE_CRORE);
  expect(sum(s.months.map((m) => m.revenue))).toBe(FIVE_CRORE);
  expect(sum(s.stores.map((x) => x.revenue))).toBe(FIVE_CRORE);
  expect(s.revenue.value).toBe(FIVE_CRORE);
});

test("months and stores each total 54,000 orders", () => {
  expect(sum(s.months.map((m) => m.orders))).toBe(54_000);
  expect(sum(s.stores.map((x) => x.orders))).toBe(54_000);
  expect(s.figures.orders).toBe(54_000);
  expect(s.revenue.orders).toBe(54_000);
});

test("category units total 23,990", () => {
  expect(sum(s.categories.map((c) => c.units))).toBe(23_990);
  expect(s.figures.units).toBe(23_990);
});

test("returns are ₹24 L, a 4.8% return rate", () => {
  const returns = sum(s.months.map((m) => m.returns));
  expect(returns).toBe(2_400_000);
  expect((returns / FIVE_CRORE) * 100).toBeCloseTo(s.figures.return_rate_pct, 10);
});

test("each category's monthly split adds up to its revenue", () => {
  for (const c of s.categories) {
    expect(c.monthly, c.name).toHaveLength(s.months.length);
    expect(sum(c.monthly), c.name).toBe(c.revenue);
  }
});

test("each month's categories add up to that month's revenue", () => {
  s.months.forEach((m, i) => {
    expect(sum(s.categories.map((c) => c.monthly[i]!)), m.label).toBe(m.revenue);
  });
});

test("electronics, apparel and home & kitchen peak in Oct and Nov", () => {
  const oct = s.months.findIndex((m) => m.label === "Oct");
  const nov = s.months.findIndex((m) => m.label === "Nov");
  for (const name of ["Electronics", "Apparel", "Home & kitchen"]) {
    const monthly = s.categories.find((c) => c.name === name)!.monthly;
    const topTwo = monthly.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, i]) => i);
    expect(topTwo.sort(), name).toEqual([oct, nov].sort());
  }
});

test("top products are sorted by revenue and belong to known categories", () => {
  const revenues = s.topProducts.map((p) => p.revenue);
  expect(revenues).toEqual([...revenues].sort((a, b) => b - a));
  const names = new Set(s.categories.map((c) => c.name));
  for (const p of s.topProducts) expect(names.has(p.category), p.name).toBe(true);
});

test("the online store is the only one without a city", () => {
  expect(s.stores.filter((x) => x.city === null).map((x) => x.name)).toEqual(["Online store"]);
});

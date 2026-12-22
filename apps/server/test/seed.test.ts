import { generateSeed, istInstant } from "../src/db/seed/generate.ts";
import { CATEGORIES, STORES } from "../src/db/seed/catalog.ts";

const data = generateSeed({ endDate: "2026-12-21", scale: 0.2 });
const istKey = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 7);

test("the same options give the same rows", () => {
  expect(generateSeed({ endDate: "2026-12-21", scale: 0.2 })).toEqual(data);
  expect(generateSeed({ endDate: "2026-12-21", scale: 0.2, seed: 7 }).orders.length).not.toBe(data.orders.length);
});

test("rejects a malformed end date", () => {
  expect(() => generateSeed({ endDate: "21/12/2026" })).toThrow(/YYYY-MM-DD/);
});

test("every store, category and product is created", () => {
  expect(data.stores.map((s) => s.name)).toEqual(STORES.map((s) => s.name));
  expect(data.categories.map((c) => c.name)).toEqual(CATEGORIES.map((c) => c.name));
  expect(data.products).toHaveLength(CATEGORIES.reduce((n, c) => n + c.products.length, 0));
});

test("orders fall in the six months up to the end date, India time", () => {
  const keys = new Set(data.orders.map((o) => istKey(o.placedAt)));
  expect([...keys].sort()).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  const last = Math.max(...data.orders.map((o) => o.placedAt.getTime()));
  expect(last).toBeLessThan(istInstant(2026, 12, 22).getTime());
});

test("rows reference rows that exist, and every order has items", () => {
  const ids = (rows: { id: number }[]) => new Set(rows.map((r) => r.id));
  const [stores, customers, products, orders, items] = [data.stores, data.customers, data.products, data.orders, data.orderItems].map(ids);
  expect(data.orders.every((o) => stores!.has(o.storeId) && customers!.has(o.customerId))).toBe(true);
  expect(data.orderItems.every((i) => orders!.has(i.orderId) && products!.has(i.productId))).toBe(true);
  expect(new Set(data.orderItems.map((i) => i.orderId)).size).toBe(data.orders.length);
  expect(data.returns.every((r) => items!.has(r.orderItemId))).toBe(true);
});

test("a return never exceeds its item, refunds what was charged, and comes after the sale", () => {
  const items = new Map(data.orderItems.map((i) => [i.id, i]));
  const orders = new Map(data.orders.map((o) => [o.id, o]));
  for (const r of data.returns) {
    const item = items.get(r.orderItemId)!;
    expect(r.quantity).toBeGreaterThan(0);
    expect(r.quantity).toBeLessThanOrEqual(item.quantity);
    expect(r.refundInr).toBe(r.quantity * item.unitPriceInr);
    expect(r.returnedAt.getTime()).toBeGreaterThan(orders.get(item.orderId)!.placedAt.getTime());
    expect(r.returnedAt.getTime()).toBeLessThan(istInstant(2026, 12, 22).getTime());
  }
});

test("the festive season shows: November outsells July", () => {
  const revenue = (key: string) => {
    const orderIds = new Set(data.orders.filter((o) => istKey(o.placedAt) === key).map((o) => o.id));
    return data.orderItems.filter((i) => orderIds.has(i.orderId)).reduce((s, i) => s + i.quantity * i.unitPriceInr, 0);
  };
  expect(revenue("2026-11")).toBeGreaterThan(revenue("2026-07") * 1.4);
});

test("one target per month, on the first, in whole ₹50,000s", () => {
  expect(data.monthlyTargets.map((t) => t.month)).toEqual(["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"]);
  expect(data.monthlyTargets.every((t) => t.revenueTargetInr % 50_000 === 0 && t.revenueTargetInr > 0)).toBe(true);
});

test("a short history crosses the year boundary correctly", () => {
  const early = generateSeed({ endDate: "2027-02-10", months: 3, scale: 0.05 });
  expect(early.monthlyTargets.map((t) => t.month)).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
});

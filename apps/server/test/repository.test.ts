// The SQL is checked against a plain JavaScript calculation over the same
// generated rows: two independent routes to every figure must agree.
import { SalesSnapshot } from "@brightleaf/fixtures";
import { schema, type Db } from "../src/db/client.ts";
import { generateSeed, istInstant, type SeedData } from "../src/db/seed/generate.ts";
import { replaceAll } from "../src/db/seed/insert.ts";
import { createSalesRepository } from "../src/sales/repository.ts";
import { createTestDb } from "./helpers/db.ts";

const signal = new AbortController().signal;
const istKey = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 7);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The expected snapshot, computed without SQL. */
function expected(data: SeedData) {
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const productById = new Map(data.products.map((p) => [p.id, p]));
  const itemById = new Map(data.orderItems.map((i) => [i.id, i]));
  const lines = data.orderItems.map((i) => {
    const order = orderById.get(i.orderId)!;
    const product = productById.get(i.productId)!;
    return { ...i, month: istKey(order.placedAt), storeId: order.storeId, categoryId: product.categoryId, value: i.quantity * i.unitPriceInr };
  });
  const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
  const revenue = sum(lines, (l) => l.value);
  const refundsByStore = new Map<number, number>();
  for (const r of data.returns) {
    const storeId = orderById.get(itemById.get(r.orderItemId)!.orderId)!.storeId;
    refundsByStore.set(storeId, (refundsByStore.get(storeId) ?? 0) + r.refundInr);
  }
  return {
    revenue,
    orders: data.orders.length,
    units: sum(lines, (l) => l.quantity),
    returnRate: round1((sum(data.returns, (r) => r.refundInr) / revenue) * 100),
    months: months.map((key) => ({
      month: key,
      revenue: sum(lines.filter((l) => l.month === key), (l) => l.value),
      orders: data.orders.filter((o) => istKey(o.placedAt) === key).length,
      returns: sum(data.returns.filter((r) => istKey(r.returnedAt) === key), (r) => r.refundInr),
    })),
    categories: data.categories.map((c) => ({
      name: c.name,
      revenue: sum(lines.filter((l) => l.categoryId === c.id), (l) => l.value),
      units: sum(lines.filter((l) => l.categoryId === c.id), (l) => l.quantity),
      monthly: months.map((key) => sum(lines.filter((l) => l.categoryId === c.id && l.month === key), (l) => l.value)),
    })),
    stores: data.stores.map((s) => {
      const mine = lines.filter((l) => l.storeId === s.id);
      const storeRevenue = sum(mine, (l) => l.value);
      return {
        name: s.name,
        city: s.city,
        orders: data.orders.filter((o) => o.storeId === s.id).length,
        revenue: storeRevenue,
        return_rate_pct: round1(((refundsByStore.get(s.id) ?? 0) / storeRevenue) * 100),
      };
    }),
    products: data.products
      .map((p) => {
        const mine = lines.filter((l) => l.productId === p.id);
        return { id: p.id, name: p.name, units: sum(mine, (l) => l.quantity), revenue: sum(mine, (l) => l.value) };
      })
      .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    newCustomers: (() => {
      const asOf = Math.max(...data.orders.map((o) => o.placedAt.getTime()));
      const first = new Map<number, number>();
      for (const o of data.orders) first.set(o.customerId, Math.min(first.get(o.customerId) ?? Infinity, o.placedAt.getTime()));
      return [...first.values()].filter((t) => t > asOf - 30 * 86_400_000).length;
    })(),
  };
}

describe("against generated data", () => {
  let db: Db;
  let close: () => Promise<void>;
  const data = generateSeed({ endDate: "2026-12-21", scale: 0.05 });
  const want = expected(data);

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await replaceAll(db, data);
  });
  afterAll(() => close());

  const repo = () => createSalesRepository(db, 1);

  test("the snapshot is a valid SalesSnapshot", async () => {
    expect(SalesSnapshot.safeParse(await repo().snapshot()).success).toBe(true);
  });

  test("summary figures match", async () => {
    const s = await repo().get_summary({}, signal);
    expect(s.company).toEqual({ id: 1, name: "Brightleaf Stores" });
    expect(s.revenue).toEqual({ value: want.revenue, orders: want.orders });
    expect(s.figures).toMatchObject({ orders: want.orders, units: want.units, return_rate_pct: want.returnRate, new_customers_30d: want.newCustomers });
  });

  test("this month's target progress is month-to-date revenue over the target", async () => {
    const s = await repo().get_summary({}, signal);
    const target = data.monthlyTargets.at(-1)!.revenueTargetInr;
    expect(s.figures.target_pct).toBe(Math.round((want.months.at(-1)!.revenue / target) * 100));
  });

  test("months match, oldest first, with labels", async () => {
    const months = await repo().get_monthly({ months: 6 }, signal);
    expect(months.map(({ month, revenue, orders, returns }) => ({ month, revenue, orders, returns }))).toEqual(want.months);
    expect(months.map((m) => m.label)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  test("asking for more months than there is data pads with zeros", async () => {
    const months = await repo().get_monthly({ months: 8 }, signal);
    expect(months.map((m) => m.month)).toEqual(["2026-05", "2026-06", ...want.months.map((m) => m.month)]);
    expect(months.slice(0, 2).every((m) => m.revenue === 0 && m.orders === 0)).toBe(true);
  });

  test("categories match, each monthly series summing to its revenue", async () => {
    const cats = await repo().get_categories({}, signal);
    const byName = (rows: { name: string }[]) => [...rows].sort((a, b) => a.name.localeCompare(b.name));
    expect(byName(cats)).toEqual(byName(want.categories));
    for (const c of cats) expect(c.monthly.reduce((a, b) => a + b, 0)).toBe(c.revenue);
  });

  test("stores match, highest revenue first", async () => {
    const stores = await repo().list_stores({}, signal);
    expect(stores).toEqual([...want.stores].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)));
    expect(stores.find((s) => s.name === "Online store")?.city).toBeNull();
  });

  test("top products match, by revenue", async () => {
    const top = await repo().list_top_products({ n: 3 }, signal);
    expect(top.map(({ id, name, units, revenue }) => ({ id, name, units, revenue }))).toEqual(want.products.slice(0, 3));
    expect(top[0]?.category).toBeTruthy();
  });

  test("the parts of the snapshot agree with each other", async () => {
    const s = await repo().snapshot();
    const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
    expect(total(s.months.map((m) => m.revenue))).toBe(s.revenue.value);
    expect(total(s.categories.map((c) => c.revenue))).toBe(s.revenue.value);
    expect(total(s.stores.map((x) => x.revenue))).toBe(s.revenue.value);
    expect(total(s.months.map((m) => m.orders))).toBe(s.figures.orders);
    expect(s.topProducts).toHaveLength(5);
  });

  test("an aborted signal stops before querying", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(repo().get_summary({}, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  test("an unknown company is an error, not empty data", async () => {
    await expect(createSalesRepository(db, 99).snapshot()).rejects.toThrow(/Company 99 does not exist/);
  });
});

describe("hand-made data", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    await db.insert(schema.companies).values({ id: 1, name: "Brightleaf Stores" });
    await db.insert(schema.stores).values({ id: 1, companyId: 1, name: "Bandra", city: "Mumbai" });
    await db.insert(schema.categories).values({ id: 1, companyId: 1, name: "Groceries" });
    await db.insert(schema.products).values({ id: 1, categoryId: 1, name: "Toor dal 1 kg", priceInr: 179 });
    await db.insert(schema.customers).values([
      { id: 1, companyId: 1, name: "A" },
      { id: 2, companyId: 1, name: "B" },
    ]);
  });
  afterEach(() => close());

  const order = async (id: number, customerId: number, placedAt: Date, amount: number) => {
    await db.insert(schema.orders).values({ id, storeId: 1, customerId, placedAt });
    await db.insert(schema.orderItems).values({ id, orderId: id, productId: 1, quantity: 1, unitPriceInr: amount });
  };

  test("months are India-time months: 01:30 IST on 1 Aug is August", async () => {
    await order(1, 1, istInstant(2026, 7, 31, 23, 30), 100);
    await order(2, 1, istInstant(2026, 8, 1, 1, 30), 200); // 20:00 UTC on 31 Jul
    const months = await createSalesRepository(db, 1).get_monthly({ months: 2 }, signal);
    expect(months).toEqual([
      { month: "2026-07", label: "Jul", revenue: 100, returns: 0, orders: 1 },
      { month: "2026-08", label: "Aug", revenue: 200, returns: 0, orders: 1 },
    ]);
  });

  test("a customer is new only if their first order ever is in the last 30 days", async () => {
    await order(1, 1, istInstant(2026, 6, 1, 12), 100); // A: long-standing
    await order(2, 1, istInstant(2026, 12, 15, 12), 100);
    await order(3, 2, istInstant(2026, 12, 10, 12), 100); // B: new
    const s = await createSalesRepository(db, 1).get_summary({}, signal);
    expect(s.figures.new_customers_30d).toBe(1);
  });

  test("with no target for the month, target progress is null", async () => {
    await order(1, 1, istInstant(2026, 12, 10, 12), 100);
    const s = await createSalesRepository(db, 1).get_summary({}, signal);
    expect(s.figures.target_pct).toBeNull();
  });

  test("a company with no orders gets an empty, valid snapshot", async () => {
    const s = await createSalesRepository(db, 1).snapshot();
    expect(SalesSnapshot.safeParse(s).success).toBe(true);
    expect(s).toMatchObject({ months: [], stores: [], topProducts: [], revenue: { value: 0, orders: 0 } });
    expect(s.figures.target_pct).toBeNull();
  });

  test("another company's orders are never counted", async () => {
    await db.insert(schema.companies).values({ id: 2, name: "Other" });
    await db.insert(schema.stores).values({ id: 2, companyId: 2, name: "Elsewhere", city: "Delhi" });
    await db.insert(schema.customers).values({ id: 3, companyId: 2, name: "C" });
    await order(1, 1, istInstant(2026, 12, 10, 12), 100);
    await db.insert(schema.orders).values({ id: 2, storeId: 2, customerId: 3, placedAt: istInstant(2026, 12, 11, 12) });
    await db.insert(schema.orderItems).values({ id: 2, orderId: 2, productId: 1, quantity: 5, unitPriceInr: 9_999 });
    const s = await createSalesRepository(db, 1).snapshot();
    expect(s.revenue.value).toBe(100);
    expect(s.stores.map((x) => x.name)).toEqual(["Bandra"]);
  });

  test("the database refuses impossible rows", async () => {
    await expect(db.insert(schema.products).values({ categoryId: 1, name: "Free", priceInr: 0 })).rejects.toThrow();
    await expect(db.insert(schema.monthlyTargets).values({ companyId: 1, month: "2026-12-15", revenueTargetInr: 1 })).rejects.toThrow();
  });
});

test("reseeding replaces the data and keeps ids usable", async () => {
  const { db, close } = await createTestDb();
  try {
    await replaceAll(db, generateSeed({ endDate: "2026-12-21", scale: 0.02 }));
    const small = generateSeed({ endDate: "2026-12-21", scale: 0.01, seed: 3 });
    await replaceAll(db, small);
    // TRUNCATE … RESTART IDENTITY: the new data starts again at id 1.
    const [first] = await db.select({ id: schema.orders.id }).from(schema.orders).orderBy(schema.orders.id).limit(1);
    expect(first?.id).toBe(1);
    // The serial sequence moved past the seeded ids, so a plain insert works.
    const [row] = await db.insert(schema.customers).values({ companyId: 1, name: "Walk-in" }).returning({ id: schema.customers.id });
    expect(row!.id).toBe(small.customers.length + 1);
  } finally {
    await close();
  }
});

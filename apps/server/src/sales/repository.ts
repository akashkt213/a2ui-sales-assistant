// Every sales figure, computed by SQL from orders, items and returns. This is
// the real data source behind GET /sales and the agent's tools.
//
// Definitions, so the numbers mean the same thing everywhere:
// - The period is the six calendar months (India time) up to the latest order,
//   so seeded data reads the same whenever it is viewed.
// - Revenue is what was charged: quantity × unit price, before returns.
// - A month's returns are refunds *processed* that month (money going out).
// - Return rates compare refunds on orders *placed* in the period with those
//   orders' revenue, so a December return of a November sale counts against
//   November's sales.
import { and, asc, countDistinct, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { SalesSnapshot } from "@brightleaf/fixtures";
import { schema, type Db } from "../db/client.ts";
import type { SalesToolInput, SalesToolOutputs, SalesTools } from "../agent/tools.ts";

const { categories, companies, customers, monthlyTargets, orderItems, orders, products, returns, stores } = schema;

const SNAPSHOT_MONTHS = 6;
const TOP_PRODUCTS = 5;
const IST_OFFSET_MS = 330 * 60_000;
const LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A month in India time, with its bounds as UTC instants. */
type Month = { key: string; label: string; start: Date; end: Date };
type Period = { months: Month[]; start: Date; end: Date; asOf: Date };

const istMonthStart = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);

function monthsEndingAt(asOf: Date, count: number): Month[] {
  const ist = new Date(asOf.getTime() + IST_OFFSET_MS);
  const [y, m] = [ist.getUTCFullYear(), ist.getUTCMonth() + 1];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - count + i, 1));
    const [my, mm] = [d.getUTCFullYear(), d.getUTCMonth() + 1];
    return {
      key: `${my}-${String(mm).padStart(2, "0")}`,
      label: LABELS[mm - 1]!,
      start: istMonthStart(my, mm),
      end: istMonthStart(mm === 12 ? my + 1 : my, mm === 12 ? 1 : mm + 1),
    };
  });
}

// Bucketing happens in India time: an order at 01:30 IST on 1 Aug is
// 20:00 UTC on 31 Jul, and belongs to August.
const istMonth = (column: typeof orders.placedAt | typeof returns.returnedAt) =>
  sql<string>`to_char(${column} at time zone 'Asia/Kolkata', 'YYYY-MM')`;
const revenue = sql<number>`coalesce(sum(${orderItems.quantity} * ${orderItems.unitPriceInr}), 0)`.mapWith(Number);
const units = sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number);
const refunds = sql<number>`coalesce(sum(${returns.refundInr}), 0)`.mapWith(Number);

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : 0);

export type SalesRepository = SalesTools & {
  /** Everything the assistant needs in one object; the contract of GET /sales. */
  snapshot(signal?: AbortSignal): Promise<SalesSnapshot>;
};

export function createSalesRepository(db: Db, companyId: number): SalesRepository {
  const ofCompany = eq(stores.companyId, companyId);
  const placedIn = (from: Date, to: Date) => and(ofCompany, gte(orders.placedAt, from), lt(orders.placedAt, to));

  async function company() {
    const [row] = await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.id, companyId));
    if (!row) throw new Error(`Company ${companyId} does not exist; run pnpm db:seed`);
    return row;
  }

  /** Null when the company has no orders yet. */
  async function period(months: number): Promise<Period | null> {
    const [row] = await db
      .select({ asOf: sql<Date | null>`max(${orders.placedAt})`.mapWith((v: unknown) => (v === null ? null : new Date(v as string))) })
      .from(orders)
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .where(ofCompany);
    if (!row?.asOf) return null;
    const list = monthsEndingAt(row.asOf, months);
    return { months: list, start: list[0]!.start, end: list.at(-1)!.end, asOf: row.asOf };
  }

  async function monthly(p: Period | null): Promise<SalesToolOutputs["get_monthly"]> {
    if (!p) return [];
    const month = istMonth(orders.placedAt);
    const sales = await db
      .select({ month, revenue, orders: countDistinct(orders.id) })
      .from(orders)
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(placedIn(p.start, p.end))
      .groupBy(month);
    const returnMonth = istMonth(returns.returnedAt);
    const refunded = await db
      .select({ month: returnMonth, refunds })
      .from(returns)
      .innerJoin(orderItems, eq(returns.orderItemId, orderItems.id))
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .where(and(ofCompany, gte(returns.returnedAt, p.start), lt(returns.returnedAt, p.end)))
      .groupBy(returnMonth);
    const salesBy = new Map(sales.map((r) => [r.month, r]));
    const refundsBy = new Map(refunded.map((r) => [r.month, r.refunds]));
    return p.months.map((m) => ({
      month: m.key,
      label: m.label,
      revenue: salesBy.get(m.key)?.revenue ?? 0,
      returns: refundsBy.get(m.key) ?? 0,
      orders: salesBy.get(m.key)?.orders ?? 0,
    }));
  }

  async function categoryTotals(p: Period | null): Promise<SalesToolOutputs["get_categories"]> {
    const all = await db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.companyId, companyId))
      .orderBy(asc(categories.name));
    if (!p) return all.map((c) => ({ name: c.name, units: 0, revenue: 0, monthly: [] }));
    const month = istMonth(orders.placedAt);
    const rows = await db
      .select({ categoryId: products.categoryId, month, revenue, units })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(products, eq(orderItems.productId, products.id))
      .where(placedIn(p.start, p.end))
      .groupBy(products.categoryId, month);
    return all.map((c) => {
      const mine = rows.filter((r) => r.categoryId === c.id);
      const byMonth = new Map(mine.map((r) => [r.month, r.revenue]));
      return {
        name: c.name,
        units: mine.reduce((s, r) => s + r.units, 0),
        revenue: mine.reduce((s, r) => s + r.revenue, 0),
        monthly: p.months.map((m) => byMonth.get(m.key) ?? 0),
      };
    });
  }

  async function storeTotals(p: Period | null): Promise<SalesToolOutputs["list_stores"]> {
    if (!p) return [];
    const sales = await db
      .select({ id: stores.id, name: stores.name, city: stores.city, orders: countDistinct(orders.id), revenue })
      .from(stores)
      .innerJoin(orders, eq(orders.storeId, stores.id))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(placedIn(p.start, p.end))
      .groupBy(stores.id)
      .orderBy(desc(revenue), asc(stores.name));
    const refunded = await db
      .select({ id: stores.id, refunds })
      .from(returns)
      .innerJoin(orderItems, eq(returns.orderItemId, orderItems.id))
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .where(placedIn(p.start, p.end))
      .groupBy(stores.id);
    const refundsBy = new Map(refunded.map((r) => [r.id, r.refunds]));
    return sales.map((s) => ({
      name: s.name,
      city: s.city,
      orders: s.orders,
      revenue: s.revenue,
      return_rate_pct: pct(refundsBy.get(s.id) ?? 0, s.revenue),
    }));
  }

  async function topProducts(p: Period | null, n: number): Promise<SalesToolOutputs["list_top_products"]> {
    if (!p) return [];
    return db
      .select({ id: products.id, name: products.name, category: categories.name, units, revenue })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(products, eq(orderItems.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(placedIn(p.start, p.end))
      .groupBy(products.id, categories.name)
      .orderBy(desc(revenue), asc(products.name))
      .limit(n);
  }

  async function summary(p: Period | null): Promise<SalesToolOutputs["get_summary"]> {
    const { id, name } = await company();
    if (!p) {
      return {
        company: { id, name },
        figures: { orders: 0, units: 0, new_customers_30d: 0, return_rate_pct: 0, target_pct: null },
        revenue: { value: 0, orders: 0 },
      };
    }
    const [totals] = await db
      .select({ orders: countDistinct(orders.id), units, revenue })
      .from(orders)
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(placedIn(p.start, p.end));
    const [refunded] = await db
      .select({ refunds })
      .from(returns)
      .innerJoin(orderItems, eq(returns.orderItemId, orderItems.id))
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .where(placedIn(p.start, p.end));

    // A new customer is one whose first order ever falls in the last 30 days.
    const since = new Date(p.asOf.getTime() - 30 * 86_400_000);
    const firstOrders = db
      .select({ first: sql<Date>`min(${orders.placedAt})`.as("first") })
      .from(orders)
      .innerJoin(customers, eq(orders.customerId, customers.id))
      .where(eq(customers.companyId, companyId))
      .groupBy(orders.customerId)
      .as("first_orders");
    const [fresh] = await db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(firstOrders)
      .where(sql`${firstOrders.first} > ${since.toISOString()}`);

    const current = p.months.at(-1)!;
    const [target] = await db
      .select({ value: monthlyTargets.revenueTargetInr })
      .from(monthlyTargets)
      .where(and(eq(monthlyTargets.companyId, companyId), eq(monthlyTargets.month, `${current.key}-01`)));
    const [thisMonth] = await db
      .select({ revenue })
      .from(orders)
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(placedIn(current.start, current.end));

    const t = totals ?? { orders: 0, units: 0, revenue: 0 };
    return {
      company: { id, name },
      figures: {
        orders: t.orders,
        units: t.units,
        new_customers_30d: fresh?.count ?? 0,
        return_rate_pct: pct(refunded?.refunds ?? 0, t.revenue),
        target_pct: target && target.value > 0 ? Math.round(((thisMonth?.revenue ?? 0) / target.value) * 100) : null,
      },
      revenue: { value: t.revenue, orders: t.orders },
    };
  }

  return {
    async get_summary(_input: SalesToolInput<"get_summary">, signal) {
      signal.throwIfAborted();
      return summary(await period(SNAPSHOT_MONTHS));
    },
    async get_monthly({ months }, signal) {
      signal.throwIfAborted();
      return monthly(await period(months));
    },
    async get_categories(_input, signal) {
      signal.throwIfAborted();
      return categoryTotals(await period(SNAPSHOT_MONTHS));
    },
    async list_stores(_input, signal) {
      signal.throwIfAborted();
      return storeTotals(await period(SNAPSHOT_MONTHS));
    },
    async list_top_products({ n }, signal) {
      signal.throwIfAborted();
      return topProducts(await period(SNAPSHOT_MONTHS), n);
    },
    async snapshot(signal) {
      signal?.throwIfAborted();
      const p = await period(SNAPSHOT_MONTHS);
      // One period for every part, so the parts agree with each other.
      const [head, months, cats, storeRows, top] = await Promise.all([
        summary(p),
        monthly(p),
        categoryTotals(p),
        storeTotals(p),
        topProducts(p, TOP_PRODUCTS),
      ]);
      return { ...head, months, categories: cats, stores: storeRows, topProducts: top };
    },
  };
}

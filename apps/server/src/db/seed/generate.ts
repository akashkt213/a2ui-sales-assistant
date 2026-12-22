// Generates six months of Brightleaf trading as plain rows: orders, the items
// on them, returns and monthly targets. Pure and seeded, so the same options
// always give the same rows, and tests can check SQL against them.
import type { schema } from "../client.ts";
import {
  CATEGORIES,
  DISCOUNTED_CATEGORIES,
  FESTIVE_DISCOUNT,
  FESTIVE_MONTHS,
  FIRST_NAMES,
  LAST_NAMES,
  MONTH_FACTOR,
  STORES,
  WEEKDAY_FACTOR,
} from "./catalog.ts";

type Insert<T extends { $inferInsert: unknown }> = Required<Pick<T["$inferInsert"], keyof T["$inferInsert"]>>;

export type SeedData = {
  companies: Insert<typeof schema.companies>[];
  stores: Insert<typeof schema.stores>[];
  categories: Insert<typeof schema.categories>[];
  products: Insert<typeof schema.products>[];
  customers: Insert<typeof schema.customers>[];
  orders: Insert<typeof schema.orders>[];
  orderItems: Insert<typeof schema.orderItems>[];
  returns: Insert<typeof schema.returns>[];
  monthlyTargets: Insert<typeof schema.monthlyTargets>[];
};

export type SeedOptions = {
  /** Last trading day, as YYYY-MM-DD in India time. */
  endDate: string;
  /** Months of history, ending with endDate's month. */
  months?: number;
  /** Scales order volume; tests use a small fraction. */
  scale?: number;
  seed?: number;
};

export const COMPANY_NAME = "Brightleaf Stores";

/** India has no daylight saving, so a fixed offset is exact. */
const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** A UTC instant for a wall-clock time in India. */
export const istInstant = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(Date.UTC(y, m - 1, d, h, min) - IST_OFFSET_MS);

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** mulberry32: small, fast and good enough for synthetic data. */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const weighted = <T>(items: readonly T[], weight: (item: T) => number) => {
    const total = items.reduce((sum, item) => sum + weight(item), 0);
    let r = next() * total;
    for (const item of items) {
      r -= weight(item);
      if (r < 0) return item;
    }
    return items[items.length - 1]!;
  };
  /** Poisson-ish count around a mean, without a long tail. */
  const around = (mean: number) => Math.max(0, Math.round(mean * (0.85 + next() * 0.3)));
  return { next, int, weighted, around };
}

export function generateSeed({ endDate, months = 6, scale = 1, seed = 42 }: SeedOptions): SeedData {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate);
  if (!match) throw new Error(`endDate must be YYYY-MM-DD, got "${endDate}"`);
  const [endY, endM, endD] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const end = istInstant(endY, endM, endD + 1); // exclusive: the end of endDate
  const rng = random(seed);

  const companyId = 1;
  const data: SeedData = {
    companies: [{ id: companyId, name: COMPANY_NAME }],
    stores: STORES.map((s, i) => ({ id: i + 1, companyId, name: s.name, city: s.city })),
    categories: CATEGORIES.map((c, i) => ({ id: i + 1, companyId, name: c.name })),
    products: [],
    customers: [],
    orders: [],
    orderItems: [],
    returns: [],
    monthlyTargets: [],
  };

  const productsByCategory = CATEGORIES.map((category, ci) =>
    category.products.map((p) => {
      const row = { id: data.products.length + 1, categoryId: ci + 1, name: p.name, priceInr: p.price };
      data.products.push(row);
      return { ...row, popularity: p.popularity };
    }),
  );

  const newCustomer = () => {
    const id = data.customers.length + 1;
    const name = `${FIRST_NAMES[rng.int(0, FIRST_NAMES.length - 1)]} ${LAST_NAMES[rng.int(0, LAST_NAMES.length - 1)]}`;
    data.customers.push({ id, companyId, name });
    return id;
  };

  // Month list, oldest first, ending with the end date's month.
  const monthList: { y: number; m: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(endY, endM - 1 - i, 1));
    monthList.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 });
  }
  const revenueByMonth = new Map<string, number>();

  for (const { y, m } of monthList) {
    const lastDay = y === endY && m === endM ? endD : daysInMonth(y, m);
    const festive = FESTIVE_MONTHS.has(m);
    const key = `${y}-${String(m).padStart(2, "0")}`;
    let monthRevenue = 0;

    for (let d = 1; d <= lastDay; d++) {
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      for (const [si, store] of STORES.entries()) {
        const online = store.city === null;
        // The online store is busy every day; shops follow the weekend.
        const dayFactor = online ? 1 : WEEKDAY_FACTOR[weekday]!;
        const count = rng.around(store.dailyOrders * MONTH_FACTOR[m]! * dayFactor * scale);

        for (let o = 0; o < count; o++) {
          // Repeat customers are common, but a third of orders bring someone new.
          const customerId = data.customers.length === 0 || rng.next() < 0.32 ? newCustomer() : rng.int(1, data.customers.length);
          const placedAt = online
            ? istInstant(y, m, d, rng.int(7, 23), rng.int(0, 59))
            : istInstant(y, m, d, rng.int(10, 21), rng.int(0, 59));
          const orderId = data.orders.length + 1;
          data.orders.push({ id: orderId, storeId: si + 1, customerId, placedAt });

          const lines = rng.weighted([1, 2, 3, 4], (n) => [50, 30, 15, 5][n - 1]!);
          for (let l = 0; l < lines; l++) {
            const ci = CATEGORIES.indexOf(
              rng.weighted(CATEGORIES, (c) => c.share * (festive ? c.festive : 1) * (online && c.name === "Electronics" ? 1.5 : 1)),
            );
            const category = CATEGORIES[ci]!;
            const product = rng.weighted(productsByCategory[ci]!, (p) => p.popularity);
            const quantity = rng.int(1, category.maxQuantity);
            const discount = festive && DISCOUNTED_CATEGORIES.has(category.name) ? FESTIVE_DISCOUNT : 0;
            const unitPriceInr = Math.round(product.priceInr * (1 - discount));
            const itemId = data.orderItems.length + 1;
            data.orderItems.push({ id: itemId, orderId, productId: product.id, quantity, unitPriceInr });
            monthRevenue += quantity * unitPriceInr;

            if (rng.next() < category.returnRate * store.returnFactor) {
              const returnedAt = new Date(placedAt.getTime() + rng.int(2, 20) * DAY_MS + rng.int(0, 8) * 3_600_000);
              // Nothing is returned after the data ends.
              if (returnedAt < end) {
                const returned = rng.int(1, quantity);
                data.returns.push({ id: data.returns.length + 1, orderItemId: itemId, quantity: returned, refundInr: returned * unitPriceInr, returnedAt });
              }
            }
          }
        }
      }
    }
    revenueByMonth.set(key, monthRevenue);
  }

  // Targets are set ahead of each month, so they're near what the month went
  // on to do but not equal to it: some months beat theirs, some miss. The
  // current month's target is against its projected full-month revenue.
  for (const { y, m } of monthList) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const elapsed = y === endY && m === endM ? endD : daysInMonth(y, m);
    const projected = (revenueByMonth.get(key)! * daysInMonth(y, m)) / elapsed;
    const stretch = 0.94 + rng.next() * 0.14;
    data.monthlyTargets.push({
      companyId,
      month: `${key}-01`,
      revenueTargetInr: Math.max(50_000, Math.round((projected * stretch) / 50_000) * 50_000),
    });
  }

  return data;
}

// The sales database. Every figure the assistant shows is computed from these
// rows (see src/sales/repository.ts), never stored pre-aggregated, so a chart
// can always be traced back to orders.
//
// Money is whole rupees in integer columns: shelf prices here are whole
// rupees, and integers keep sums exact where floats would drift.
import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
});

export const stores = pgTable(
  "stores",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    /** Null for the online store. */
    city: text("city"),
  },
  (t) => [uniqueIndex("stores_company_name_idx").on(t.companyId, t.name)],
);

export const categories = pgTable(
  "categories",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("categories_company_name_idx").on(t.companyId, t.name)],
);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    /** Current shelf price; what a sale actually charged is on its order item. */
    priceInr: integer("price_inr").notNull(),
  },
  (t) => [index("products_category_idx").on(t.categoryId), check("products_price_positive", sql`${t.priceInr} > 0`)],
);

export const customers = pgTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
  },
  (t) => [index("customers_company_idx").on(t.companyId)],
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    storeId: integer("store_id")
      .notNull()
      .references(() => stores.id),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("orders_placed_at_idx").on(t.placedAt),
    index("orders_store_idx").on(t.storeId),
    index("orders_customer_idx").on(t.customerId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    /** The price charged, which can differ from today's shelf price. */
    unitPriceInr: integer("unit_price_inr").notNull(),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_product_idx").on(t.productId),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
    check("order_items_price_nonnegative", sql`${t.unitPriceInr} >= 0`),
  ],
);

export const returns = pgTable(
  "returns",
  {
    id: serial("id").primaryKey(),
    orderItemId: integer("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    refundInr: integer("refund_inr").notNull(),
    returnedAt: timestamp("returned_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("returns_order_item_idx").on(t.orderItemId),
    index("returns_returned_at_idx").on(t.returnedAt),
    check("returns_quantity_positive", sql`${t.quantity} > 0`),
    check("returns_refund_nonnegative", sql`${t.refundInr} >= 0`),
  ],
);

/** The revenue a company aims for in a month; `month` is its first day. */
export const monthlyTargets = pgTable(
  "monthly_targets",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    month: date("month").notNull(),
    revenueTargetInr: integer("revenue_target_inr").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.month] }),
    check("monthly_targets_first_of_month", sql`extract(day from ${t.month}) = 1`),
  ],
);

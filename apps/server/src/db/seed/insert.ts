import { sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { schema, type Db } from "../client.ts";
import type { SeedData } from "./generate.ts";

// Postgres allows 65,535 bind parameters per statement; 1,000 rows of at
// most six columns stays well inside that.
const BATCH = 1_000;

async function insertAll(db: Db, table: PgTable, rows: readonly Record<string, unknown>[]) {
  for (let i = 0; i < rows.length; i += BATCH) {
    await db.insert(table).values(rows.slice(i, i + BATCH) as never);
  }
}

/** Every table, children first, so TRUNCATE's order never matters. */
const TABLES = ["returns", "order_items", "orders", "customers", "products", "categories", "monthly_targets", "stores", "companies"];

/**
 * Replaces everything with `data` in one transaction, so a failed seed
 * leaves the previous data in place rather than half a dataset.
 */
export async function replaceAll(db: Db, data: SeedData) {
  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`));
    await insertAll(tx, schema.companies, data.companies);
    await insertAll(tx, schema.stores, data.stores);
    await insertAll(tx, schema.categories, data.categories);
    await insertAll(tx, schema.products, data.products);
    await insertAll(tx, schema.customers, data.customers);
    await insertAll(tx, schema.orders, data.orders);
    await insertAll(tx, schema.orderItems, data.orderItems);
    await insertAll(tx, schema.returns, data.returns);
    await insertAll(tx, schema.monthlyTargets, data.monthlyTargets);
    // Rows were inserted with explicit ids, so move each serial sequence past
    // them; otherwise the next real insert would collide.
    for (const table of TABLES.filter((t) => t !== "monthly_targets")) {
      await tx.execute(sql.raw(`SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), coalesce((SELECT max(id) FROM "${table}"), 0) + 1, false)`));
    }
  });
}

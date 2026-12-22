import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema.ts";

/**
 * Any Postgres database with our schema: node-postgres in the app, PGlite in
 * tests. Queries are written against this so both run the same SQL.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export function connect(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  const db = drizzle(pool, { schema, casing: "snake_case" });
  return { db: db as unknown as Db, close: () => pool.end() };
}

export { schema };

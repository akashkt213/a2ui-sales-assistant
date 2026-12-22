import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { schema, type Db } from "../../src/db/client.ts";
import { MIGRATIONS } from "../../src/db/migrate.ts";

/** A fresh in-memory Postgres with every migration applied. */
export async function createTestDb() {
  const client = new PGlite();
  const pg = drizzle(client, { schema, casing: "snake_case" });
  await migrate(pg, { migrationsFolder: MIGRATIONS });
  return { db: pg as unknown as Db, close: () => client.close() };
}

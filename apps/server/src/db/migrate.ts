// Applies pending migrations from ./drizzle. Run: pnpm db:migrate
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadConfig } from "../config.ts";
import { connect } from "./client.ts";

export const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

if (import.meta.main) {
  const { db, close } = connect(loadConfig().DATABASE_URL);
  try {
    await migrate(db as never, { migrationsFolder: MIGRATIONS });
    console.log("migrations applied");
  } finally {
    await close();
  }
}

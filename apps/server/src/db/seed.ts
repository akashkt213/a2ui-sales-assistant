// Replaces all data with a generated six months of trading.
// Run: pnpm db:seed [--end YYYY-MM-DD] [--seed N] [--scale F]
import { parseArgs } from "node:util";
import { loadConfig } from "../config.ts";
import { connect } from "./client.ts";
import { generateSeed } from "./seed/generate.ts";
import { replaceAll } from "./seed/insert.ts";

/** Yesterday in India, so every generated order is in the past. */
function yesterdayInIndia(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000 - 86_400_000);
  return ist.toISOString().slice(0, 10);
}

const { values } = parseArgs({
  // `pnpm db:seed -- --end …` passes the "--" through; accept it either way.
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    end: { type: "string", default: yesterdayInIndia() },
    seed: { type: "string", default: "42" },
    scale: { type: "string", default: "1" },
    force: { type: "boolean", default: false },
  },
});

const config = loadConfig();
// Seeding wipes every table first.
if (config.NODE_ENV === "production" && !values.force) {
  console.error("Refusing to seed a production database; pass --force if you really mean it.");
  process.exit(1);
}

const started = Date.now();
const data = generateSeed({ endDate: values.end, seed: Number(values.seed), scale: Number(values.scale) });
const { db, close } = connect(config.DATABASE_URL);
try {
  await replaceAll(db, data);
  console.log(
    `seeded ${data.orders.length.toLocaleString("en-IN")} orders, ${data.orderItems.length.toLocaleString("en-IN")} items and ` +
      `${data.returns.length.toLocaleString("en-IN")} returns up to ${values.end} in ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
} finally {
  await close();
}

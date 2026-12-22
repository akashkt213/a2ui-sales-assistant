import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db/client.ts";
import { createSalesRepository } from "./sales/repository.ts";

const config = loadConfig();
const { db, close } = connect(config.DATABASE_URL);
const server = createApp(config, { sales: createSalesRepository(db, config.COMPANY_ID) }).listen(config.PORT, () => {
  console.log(`server listening on http://localhost:${config.PORT}`);
});

// Let in-flight requests finish and the pool close cleanly on Ctrl+C or a
// container stop, instead of dropping connections mid-query.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => void close());
  });
}

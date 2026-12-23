import { createScriptedAgent } from "./agent/scripted.ts";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db/client.ts";
import { createSalesRepository } from "./sales/repository.ts";

const config = loadConfig();
const { db, close } = connect(config.DATABASE_URL);
// One repository for both: the API's figures and the agent's answers agree.
const sales = createSalesRepository(db, config.COMPANY_ID);
const server = createApp(config, { sales, agent: createScriptedAgent({ sales }) }).listen(config.PORT, () => {
  console.log(`server listening on http://localhost:${config.PORT}`);
});

// Let in-flight requests finish and the pool close cleanly on Ctrl+C or a
// container stop, instead of dropping connections mid-query.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => void close());
  });
}

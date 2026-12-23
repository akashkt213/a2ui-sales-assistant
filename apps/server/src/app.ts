import express from "express";
import cors from "cors";
import type { Agent } from "./agent/agent.ts";
import type { Config } from "./config.ts";
import { errorHandler, notFound } from "./middleware/errors.ts";
import { assistantRouter } from "./routes/assistant.ts";
import { catalogRouter } from "./routes/catalog.ts";
import { salesRouter } from "./routes/sales.ts";
import type { SalesRepository } from "./sales/repository.ts";

export type AppDeps = {
  /** Sales figures, computed from the database. */
  sales: SalesRepository;
  /** Answers questions for POST /assistant/stream. */
  agent: Agent;
};

// No listen() here so tests can drive the app with supertest.
export function createApp(config: Pick<Config, "WEB_ORIGIN" | "NODE_ENV">, deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());
  app.use(cors({ origin: config.WEB_ORIGIN }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(salesRouter(deps.sales));
  app.use(catalogRouter());
  app.use(assistantRouter(deps.agent));

  app.use(notFound);
  app.use(errorHandler({ production: config.NODE_ENV === "production" }));
  return app;
}

import express from "express";
import cors from "cors";
import { brightleafSnapshot } from "@brightleaf/fixtures";
import type { Config } from "./config.ts";
import { errorHandler, notFound } from "./middleware/errors.ts";
import { assistantRouter } from "./routes/assistant.ts";
import { catalogRouter } from "./routes/catalog.ts";
import { salesRouter, type LoadSales } from "./routes/sales.ts";

export type AppDeps = {
  /** Where sales come from. The fixture for now; a real data source later. */
  loadSales: LoadSales;
};

const fixtureDeps: AppDeps = { loadSales: async () => brightleafSnapshot };

// No listen() here so tests can drive the app with supertest.
export function createApp(config: Pick<Config, "WEB_ORIGIN" | "NODE_ENV">, deps: AppDeps = fixtureDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());
  app.use(cors({ origin: config.WEB_ORIGIN }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(salesRouter(deps.loadSales));
  app.use(catalogRouter());
  app.use(assistantRouter());

  app.use(notFound);
  app.use(errorHandler({ production: config.NODE_ENV === "production" }));
  return app;
}

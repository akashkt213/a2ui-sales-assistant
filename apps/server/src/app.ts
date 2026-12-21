import express from "express";
import cors from "cors";
import type { Config } from "./config.ts";

// No listen() here so tests can drive the app with supertest.
export function createApp(config: Pick<Config, "WEB_ORIGIN" | "NODE_ENV">) {
  const app = express();
  app.use(express.json());
  app.use(cors({ origin: config.WEB_ORIGIN }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  return app;
}

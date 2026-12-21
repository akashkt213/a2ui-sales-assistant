import { Router } from "express";
import type { SalesSnapshot } from "@brightleaf/fixtures";

export type LoadSales = () => Promise<SalesSnapshot>;

export function salesRouter(loadSales: LoadSales) {
  const router = Router();
  router.get("/sales", async (_req, res) => {
    res.json(await loadSales());
  });
  return router;
}

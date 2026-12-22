import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { salesToolInputs } from "../agent/tools.ts";
import { validateQuery } from "../middleware/validate.ts";
import type { SalesRepository } from "../sales/repository.ts";

// Query strings arrive as text; coerce, then hold them to the same limits the
// agent's tools have, so the API and the agent can't disagree.
const MonthlyQuery = z.object({ months: z.coerce.number().pipe(salesToolInputs.get_monthly.shape.months).default(6) });
const TopQuery = z.object({ n: z.coerce.number().pipe(salesToolInputs.list_top_products.shape.n).default(5) });

/** Aborts when the client goes away, so abandoned requests stop querying. */
function requestSignal(res: Response) {
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });
  return controller.signal;
}

export function salesRouter(sales: SalesRepository) {
  const router = Router();
  const none = {} as const;

  router.get("/sales", async (_req, res) => {
    res.json(await sales.snapshot(requestSignal(res)));
  });
  router.get("/sales/summary", async (_req, res) => {
    res.json(await sales.get_summary(none, requestSignal(res)));
  });
  router.get("/sales/monthly", validateQuery(MonthlyQuery), async (_req: Request, res: Response) => {
    const { months } = res.locals.query as z.infer<typeof MonthlyQuery>;
    res.json(await sales.get_monthly({ months }, requestSignal(res)));
  });
  router.get("/sales/categories", async (_req, res) => {
    res.json(await sales.get_categories(none, requestSignal(res)));
  });
  router.get("/stores", async (_req, res) => {
    res.json(await sales.list_stores(none, requestSignal(res)));
  });
  router.get("/products/top", validateQuery(TopQuery), async (_req: Request, res: Response) => {
    const { n } = res.locals.query as z.infer<typeof TopQuery>;
    res.json(await sales.list_top_products({ n }, requestSignal(res)));
  });
  return router;
}

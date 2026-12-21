import { Router } from "express";
// The generated file, not buildCatalogJson(): what we serve is exactly what
// is checked in and reviewed. packages/a2ui's tests fail if the two drift.
import catalog from "@brightleaf/a2ui/catalog.json" with { type: "json" };

export function catalogRouter() {
  const router = Router();
  router.get("/catalog.json", (_req, res) => {
    res.json(catalog);
  });
  return router;
}

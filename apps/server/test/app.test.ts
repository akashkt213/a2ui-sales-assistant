import request from "supertest";
import { readFileSync } from "node:fs";
import type { Express } from "express";
import { CATALOG_ID, buildCatalogJson } from "@brightleaf/a2ui";
import { SalesSnapshot } from "@brightleaf/fixtures";
import { createApp } from "../src/app.ts";
import { generateSeed } from "../src/db/seed/generate.ts";
import { replaceAll } from "../src/db/seed/insert.ts";
import { createSalesRepository, type SalesRepository } from "../src/sales/repository.ts";
import { createTestDb } from "./helpers/db.ts";

const ORIGIN = "http://localhost:5173";
let app: Express;
let sales: SalesRepository;
let closeDb: () => Promise<void>;

beforeAll(async () => {
  const { db, close } = await createTestDb();
  closeDb = close;
  await replaceAll(db, generateSeed({ endDate: "2026-12-21", scale: 0.03 }));
  sales = createSalesRepository(db, 1);
  app = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "test" }, { sales });
});
afterAll(() => closeDb());

/** A repository whose every call fails, as if the database were down. */
const brokenSales = (message: string) =>
  new Proxy({} as SalesRepository, { get: () => () => Promise.reject(new Error(message)) });

test("GET /health", async () => {
  const res = await request(app).get("/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
  expect(res.headers["x-powered-by"]).toBeUndefined();
});

test("CORS allows only the web origin", async () => {
  const res = await request(app).get("/health").set("Origin", ORIGIN);
  expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
});

describe("GET /sales", () => {
  test("returns the snapshot computed from the database, valid against its schema", async () => {
    const res = await request(app).get("/sales");
    expect(res.status).toBe(200);
    expect(SalesSnapshot.safeParse(res.body).success).toBe(true);
    expect(res.body).toEqual(JSON.parse(JSON.stringify(await sales.snapshot())));
    expect(res.body.company.name).toBe("Brightleaf Stores");
    expect(res.body.months).toHaveLength(6);
  });

  test("a failing data source is a 500 without details in production", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp(
      { WEB_ORIGIN: ORIGIN, NODE_ENV: "production" },
      { sales: brokenSales("connection refused at 10.0.0.5") },
    );
    const res = await request(failing).get("/sales");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: "connection refused at 10.0.0.5" }));
    log.mockRestore();
  });

  test("outside production the error message is shown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "development" }, { sales: brokenSales("boom") });
    const res = await request(failing).get("/sales");
    expect(res.body).toEqual({ error: "boom" });
    log.mockRestore();
  });
});

describe("the sales endpoints", () => {
  test("GET /sales/summary", async () => {
    const res = await request(app).get("/sales/summary");
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["company", "figures", "revenue"]);
  });

  test("GET /sales/monthly defaults to six months and takes ?months", async () => {
    expect((await request(app).get("/sales/monthly")).body).toHaveLength(6);
    const three = await request(app).get("/sales/monthly?months=3");
    expect(three.body.map((m: { month: string }) => m.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });

  test.each(["months=0", "months=25", "months=2.5", "months=abc"])("GET /sales/monthly?%s is a 400", async (q) => {
    const res = await request(app).get(`/sales/monthly?${q}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid query string");
    expect(res.body.issues.length).toBeGreaterThan(0);
  });

  test("GET /sales/categories lists every category", async () => {
    const res = await request(app).get("/sales/categories");
    expect(res.body).toHaveLength(7);
  });

  test("GET /stores lists stores by revenue", async () => {
    const res = await request(app).get("/stores");
    const revenues = res.body.map((s: { revenue: number }) => s.revenue);
    expect(revenues).toEqual([...revenues].sort((a, b) => b - a));
  });

  test("GET /products/top takes ?n, up to 20", async () => {
    expect((await request(app).get("/products/top")).body).toHaveLength(5);
    expect((await request(app).get("/products/top?n=2")).body).toHaveLength(2);
    expect((await request(app).get("/products/top?n=21")).status).toBe(400);
  });

  test("a database failure on any endpoint is a 500 with { error }", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "production" }, { sales: brokenSales("ECONNREFUSED") });
    for (const path of ["/sales/summary", "/sales/monthly", "/sales/categories", "/stores", "/products/top"]) {
      const res = await request(down).get(path);
      expect(res.status, path).toBe(500);
      expect(res.body).toEqual({ error: "Internal server error" });
    }
    log.mockRestore();
  });
});

test("GET /catalog.json serves the generated catalog file", async () => {
  const res = await request(app).get("/catalog.json");
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toMatch(/application\/json/);
  const onDisk = JSON.parse(readFileSync(new URL(import.meta.resolve("@brightleaf/a2ui/catalog.json")), "utf8"));
  expect(res.body).toEqual(onDisk);
  expect(res.body).toEqual(buildCatalogJson());
  expect(res.body.$id).toBe(CATALOG_ID);
});

describe("POST /assistant/stream", () => {
  test.each([
    ["no body", undefined],
    ["an unknown kind", { kind: "voice", text: "hi" }],
    ["blank text", { kind: "text", text: "   " }],
    ["extra keys", { kind: "text", text: "hi", model: "x" }],
    ["an action without a name", { kind: "action", action: { surfaceId: "answer_1", sourceComponentId: "c", timestamp: "2026-12-21T10:00:00Z", context: {} } }],
  ])("400 with the zod issues for %s", async (_, body) => {
    const res = await request(app).post("/assistant/stream").send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid request body");
    expect(res.body.issues.length).toBeGreaterThan(0);
  });

  test("400 for malformed JSON", async () => {
    const res = await request(app).post("/assistant/stream").set("Content-Type", "application/json").send('{"kind":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  test.each([
    ["a question", { kind: "text", text: "How much did we sell?" }],
    [
      "an action",
      {
        kind: "action",
        action: { name: "ask", surfaceId: "answer_1", sourceComponentId: "chips", timestamp: "2026-12-21T10:00:00Z", context: { question: "Show my top products" } },
      },
    ],
  ])("501 for a valid body: %s", async (_, body) => {
    const res = await request(app).post("/assistant/stream").send(body);
    expect(res.status).toBe(501);
    expect(res.body).toEqual({ error: "The assistant stream is not implemented yet." });
  });
});

test("404 with { error } for an unknown route", async () => {
  const res = await request(app).get("/nope");
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "Not found: GET /nope" });
});

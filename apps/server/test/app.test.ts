import request from "supertest";
import { readFileSync } from "node:fs";
import { CATALOG_ID, buildCatalogJson } from "@brightleaf/a2ui";
import { brightleafSnapshot, SalesSnapshot } from "@brightleaf/fixtures";
import { createApp } from "../src/app.ts";

const ORIGIN = "http://localhost:5173";
const app = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "test" });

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
  test("returns the fixture snapshot, valid against its schema", async () => {
    const res = await request(app).get("/sales");
    expect(res.status).toBe(200);
    expect(res.body).toEqual(brightleafSnapshot);
    expect(SalesSnapshot.safeParse(res.body).success).toBe(true);
  });

  test("a failing data source is a 500 without details in production", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp(
      { WEB_ORIGIN: ORIGIN, NODE_ENV: "production" },
      { loadSales: () => Promise.reject(new Error("connection refused at 10.0.0.5")) },
    );
    const res = await request(failing).get("/sales");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: "connection refused at 10.0.0.5" }));
    log.mockRestore();
  });

  test("outside production the error message is shown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "development" }, { loadSales: () => Promise.reject(new Error("boom")) });
    const res = await request(failing).get("/sales");
    expect(res.body).toEqual({ error: "boom" });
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

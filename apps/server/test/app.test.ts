import request from "supertest";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import { CATALOG_ID, buildCatalogJson, parseMessage, type AgentEvent, type AgentInput } from "@brightleaf/a2ui";
import { SalesSnapshot } from "@brightleaf/fixtures";
import type { Agent } from "../src/agent/agent.ts";
import { createScriptedAgent } from "../src/agent/scripted.ts";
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
  app = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "test" }, { sales, agent: createScriptedAgent({ sales, speed: 0 }) });
});
afterAll(() => closeDb());

/** App dependencies built around one repository, with the scripted agent reading it. */
const withSales = (repo: SalesRepository) => ({ sales: repo, agent: createScriptedAgent({ sales: repo, speed: 0 }) });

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
      withSales(brokenSales("connection refused at 10.0.0.5")),
    );
    const res = await request(failing).get("/sales");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: "connection refused at 10.0.0.5" }));
    log.mockRestore();
  });

  test("outside production the error message is shown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "development" }, withSales(brokenSales("boom")));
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
    const down = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "production" }, withSales(brokenSales("ECONNREFUSED")));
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

});

describe("POST /assistant/stream streams the agent over SSE", () => {
  const question = { kind: "text", text: "How much did we sell?" } as const;
  const askAction = {
    kind: "action",
    action: { name: "ask", surfaceId: "answer_1", sourceComponentId: "chips", timestamp: "2026-12-21T10:00:00Z", context: { question: "Show my top products" } },
  } as const;

  /** What the agent yields when called directly, for comparing against the wire. */
  async function runDirect(input: AgentInput) {
    const events: AgentEvent[] = [];
    for await (const event of createScriptedAgent({ sales, speed: 0 }).run(input, new AbortController().signal)) events.push(event);
    return events;
  }

  // Surface ids are random per run, so two runs only match once they're masked.
  const maskIds = (value: unknown) => JSON.parse(JSON.stringify(value).replace(/answer_[0-9a-f]{8}/g, "answer_X"));

  test("forwards every agent event in order, then done", async () => {
    const res = await request(app).post("/assistant/stream").send(question);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/event-stream/);
    expect(res.headers["cache-control"]).toBe("no-cache, no-transform");

    const events = parseSse(res.text);
    expect(events.at(-1)).toEqual({ event: "done", data: {} });

    const body = events.slice(0, -1);
    // The event name mirrors the payload's type, so a reader can switch on either.
    for (const { event, data } of body) expect(event).toBe((data as AgentEvent).type);
    expect(maskIds(body.map((e) => e.data))).toEqual(maskIds(await runDirect(question)));
  });

  test("every a2ui event is a valid v1.0 message on one surface", async () => {
    const events = parseSse((await request(app).post("/assistant/stream").send(question)).text);
    const messages = events.filter((e) => e.event === "a2ui").map((e) => (e.data as { message: unknown }).message);
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(parseMessage(message).ok).toBe(true);

    // Each message is { version, <kind>: { surfaceId, ... } }; pick the kind, whatever its key order.
    const surfaceOf = (m: unknown) =>
      (Object.entries(m as Record<string, unknown>).find(([key]) => key !== "version")?.[1] as { surfaceId: string }).surfaceId;
    const ids = new Set(messages.map(surfaceOf));
    expect(ids.size).toBe(1);
  });

  test("an ask action is answered on a new surface", async () => {
    const res = await request(app).post("/assistant/stream").send(askAction);
    expect(res.status).toBe(200);
    const events = parseSse(res.text);
    const created = events.find((e) => e.event === "a2ui" && "createSurface" in (e.data as { message: object }).message);
    const surfaceId = (created?.data as { message: { createSurface: { surfaceId: string } } }).message.createSurface.surfaceId;
    expect(surfaceId).toMatch(/^answer_[0-9a-f]{8}$/);
    expect(surfaceId).not.toBe("answer_1");
    expect(events.at(-1)?.event).toBe("done");
  });

  test("a database outage ends the stream with SALES_UNAVAILABLE and no details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "production" }, withSales(brokenSales("connect ECONNREFUSED 10.0.0.5:5432")));

    const res = await request(down).post("/assistant/stream").send(question);
    // The status went out before the failure, so the error travels as an event.
    expect(res.status).toBe(200);
    expect(parseSse(res.text)).toEqual([{ event: "error", data: { code: "SALES_UNAVAILABLE" } }]);
    expect(res.text).not.toMatch(/ECONNREFUSED|10\.0\.0\.5/);
    // An outage is expected and already explained to the user; only bugs are logged.
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  test("an agent bug ends the stream with AGENT_FAILED, logged on the server only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const buggy: Agent = {
      async *run() {
        yield { type: "text", delta: "You took " };
        throw new Error("undefined is not a function at 10.0.0.5");
      },
    };
    const failing = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "production" }, { sales, agent: buggy });

    const res = await request(failing).post("/assistant/stream").send(question);
    expect(parseSse(res.text)).toEqual([
      { event: "text", data: { type: "text", delta: "You took " } },
      { event: "error", data: { code: "AGENT_FAILED" } },
    ]);
    expect(res.text).not.toContain("10.0.0.5");
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("10.0.0.5") }));
    log.mockRestore();
  });

  test("closing the connection aborts the agent's signal", async () => {
    let markAborted!: () => void;
    const aborted = new Promise<void>((resolve) => (markAborted = resolve));
    // Says one word, then waits for an answer that never comes unless aborted.
    const slow: Agent = {
      async *run(_input, signal) {
        signal.addEventListener("abort", markAborted, { once: true });
        yield { type: "text", delta: "Hello " };
        await aborted;
      },
    };

    // A real port: supertest buffers the whole response, so it can't hang up halfway.
    const server = createApp({ WEB_ORIGIN: ORIGIN, NODE_ENV: "test" }, { sales, agent: slow }).listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const client = new AbortController();
      const res = await fetch(`http://127.0.0.1:${port}/assistant/stream`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(question),
        signal: client.signal,
      });
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      // The first word arrives while the agent is still running: the response streams, it isn't buffered.
      expect((await reader.read()).value).toContain("Hello ");

      client.abort();
      // Resolves only if the route turned the hang-up into an abort; otherwise this times out.
      await withTimeout(aborted, 2_000);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

/** Splits an SSE body into its events, skipping comment lines like the heartbeat. */
function parseSse(text: string): { event: string; data: unknown }[] {
  return text
    .split("\n\n")
    .map((block) => block.split("\n").filter((line) => line !== "" && !line.startsWith(":")))
    .filter((lines) => lines.length > 0)
    .map((lines) => {
      const field = (name: string) => lines.find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2);
      return { event: field("event") ?? "message", data: JSON.parse(field("data") ?? "null") };
    });
}

const withTimeout = <T>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms))]);

test("404 with { error } for an unknown route", async () => {
  const res = await request(app).get("/nope");
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: "Not found: GET /nope" });
});

import { SalesUnavailable } from "@brightleaf/assistant";
import type { AgentEvent, AgentInput, A2uiAction } from "@brightleaf/a2ui";
import { createScriptedAgent } from "../src/agent/scripted.ts";
import { generateSeed } from "../src/db/seed/generate.ts";
import { replaceAll } from "../src/db/seed/insert.ts";
import { createSalesRepository, type SalesRepository } from "../src/sales/repository.ts";
import { createTestDb } from "./helpers/db.ts";

type Message = Record<string, Record<string, unknown>>;

let sales: SalesRepository;
let closeDb: () => Promise<void>;

beforeAll(async () => {
  const { db, close } = await createTestDb();
  closeDb = close;
  await replaceAll(db, generateSeed({ endDate: "2026-12-21", scale: 0.03 }));
  sales = createSalesRepository(db, 1);
});
afterAll(() => closeDb());

async function collect(input: AgentInput, signal = new AbortController().signal, repo = sales) {
  const events: AgentEvent[] = [];
  for await (const e of createScriptedAgent({ sales: repo, speed: 0 }).run(input, signal)) events.push(e);
  return events;
}

const ask = (text: string) => collect({ kind: "text", text });
const leadOf = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
const messages = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "a2ui" ? [e.message as Message] : []));
const kindOf = (m: Message) => Object.keys(m).find((k) => k !== "version")!;
const surfaceIdOf = (events: AgentEvent[]) => messages(events).find((m) => m.createSurface)?.createSurface?.surfaceId;

const action = (name: string, context: Record<string, unknown>, surfaceId: string): A2uiAction => ({
  name,
  surfaceId,
  sourceComponentId: "metric",
  timestamp: "2026-12-21T10:00:00.000Z",
  context,
});

/** A repository whose every call fails, as if the database were down. */
const brokenSales = new Proxy({} as SalesRepository, { get: () => () => Promise.reject(new Error("ECONNREFUSED")) });

test("a question streams the lead, then the surface, layout and data", async () => {
  const events = await ask("How much did we sell?");
  const firstA2ui = events.findIndex((e) => e.type === "a2ui");
  expect(firstA2ui).toBeGreaterThan(0);
  expect(events.slice(0, firstA2ui).every((e) => e.type === "text")).toBe(true);
  expect(messages(events).map(kindOf).slice(0, 3)).toEqual(["createSurface", "updateComponents", "updateDataModel"]);
  expect(leadOf(events)).toMatch(/^You took [\d,]+ orders worth ₹/);
});

test("the figures come from the database", async () => {
  const events = await ask("How much did we sell?");
  const revenue = messages(events).find((m) => m.updateDataModel?.path === "/kpis/revenue")?.updateDataModel?.value;
  expect(revenue).toBe((await sales.snapshot()).revenue.value);
});

test("every answer gets its own surface id, even across agents and runs", async () => {
  const ids = [await ask("How much did we sell?"), await ask("How much did we sell?"), await ask("Show my top products")].map(surfaceIdOf);
  expect(ids.every((id) => typeof id === "string" && id.startsWith("answer_"))).toBe(true);
  expect(new Set(ids).size).toBe(3);
});

test("the breakdown toggle only updates data on the surface it came from", async () => {
  const events = await collect({ kind: "action", action: action("breakdown.metric", { metric: "units" }, "answer_abc12345") });
  expect(events.length).toBeGreaterThan(0);
  expect(events.every((e) => e.type === "a2ui")).toBe(true);
  for (const m of messages(events)) {
    expect(kindOf(m)).toBe("updateDataModel");
    expect(m.updateDataModel?.surfaceId).toBe("answer_abc12345");
  }
});

test("an ask action answers its question on a new surface", async () => {
  const events = await collect({ kind: "action", action: action("ask", { question: "Show my top products" }, "answer_old") });
  expect(surfaceIdOf(events)).not.toBe("answer_old");
  expect(leadOf(events)).toMatch(/best seller/);
});

test("an already-aborted signal stops before reading any data", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(collect({ kind: "text", text: "hi" }, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
});

test("aborting part-way stops the stream", async () => {
  const controller = new AbortController();
  const seen: AgentEvent[] = [];
  await expect(
    (async () => {
      for await (const e of createScriptedAgent({ sales, speed: 0 }).run({ kind: "text", text: "How much did we sell?" }, controller.signal)) {
        seen.push(e);
        if (seen.length === 3) controller.abort();
      }
    })(),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(seen).toHaveLength(3);
});

test("a database failure becomes SalesUnavailable, keeping the cause", async () => {
  const failure = collect({ kind: "text", text: "How much did we sell?" }, undefined, brokenSales);
  await expect(failure).rejects.toBeInstanceOf(SalesUnavailable);
  await expect(failure).rejects.toMatchObject({ cause: { message: "ECONNREFUSED" } });
});

import { brightleafSnapshot, emptySnapshot, type SalesSnapshot } from "@brightleaf/fixtures";
import type { A2uiAction, AgentEvent } from "@brightleaf/a2ui";
import { SalesUnavailable } from "../data/salesLoader";
import { createLocalAgent } from "./localAgent";
import type { AgentInput } from "./types";

const loadOf = (s: SalesSnapshot) => async () => structuredClone(s);

async function collect(input: AgentInput, snapshot: SalesSnapshot = brightleafSnapshot, agent = createLocalAgent({ load: loadOf(snapshot), speed: 0 })) {
  const events: AgentEvent[] = [];
  for await (const e of agent.send(input, new AbortController().signal)) events.push(e);
  return events;
}

const ask = (text: string, snapshot?: SalesSnapshot) => collect({ kind: "text", text }, snapshot);
const leadOf = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
const messages = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "a2ui" ? [e.message as Record<string, Record<string, unknown>>] : []));
const kinds = (events: AgentEvent[]) =>
  events.map((e) => (e.type === "text" ? "text" : Object.keys(e.message as object).find((k) => k !== "version")!));
const components = (events: AgentEvent[]) =>
  messages(events).flatMap((m) => (m.updateComponents ? (m.updateComponents.components as { id: string; component: string }[]) : []));
const component = (events: AgentEvent[], id: string) => components(events).find((c) => c.id === id) as Record<string, unknown> | undefined;
const dataAt = (events: AgentEvent[], path: string) => messages(events).find((m) => m.updateDataModel?.path === path)?.updateDataModel?.value;

const action = (name: string, context: Record<string, unknown>, surfaceId = "answer_1"): A2uiAction => ({
  name,
  surfaceId,
  sourceComponentId: "chips",
  timestamp: "2026-12-21T10:00:00.000Z",
  context,
});

describe("sales", () => {
  test("streams lead text, createSurface, layout, data, then chips", async () => {
    const events = await ask("How much did we sell?");
    const order = kinds(events);
    const firstA2ui = order.indexOf("createSurface");
    expect(order.slice(0, firstA2ui).every((k) => k === "text")).toBe(true);
    expect(order.slice(firstA2ui)).toEqual([
      "createSurface",
      "updateComponents",
      ...Array(6).fill("updateDataModel"),
      "updateComponents",
    ]);
    expect(components(events).at(-1)).toMatchObject({ id: "follow_ups", component: "Chips" });
  });

  test("the lead is exact and arrives three words at a time", async () => {
    const events = await ask("How much did we sell?");
    expect(leadOf(events)).toBe("You took 54,000 orders worth ₹5 Cr across 7 categories. Electronics bring in the most.");
    const deltas = events.flatMap((e) => (e.type === "text" ? [e.delta.trim()] : []));
    expect(deltas.slice(0, -1).every((d) => d.split(" ").length === 3)).toBe(true);
  });

  test("KPIs, gauge tone and categories are bound and then sent", async () => {
    const events = await ask("What was total revenue?");
    expect(component(events, "kpi_revenue")).toMatchObject({ value: { "@path": "/kpis/revenue" }, format: "inr" });
    expect(component(events, "kpi_returns")).toMatchObject({ goodWhen: "down" });
    expect(dataAt(events, "/kpis/revenue")).toBe(50_000_000);
    expect(dataAt(events, "/kpis/aov")).toBe(926);
    expect(dataAt(events, "/target")).toEqual({ value: 87, tone: "warn" });
    expect((dataAt(events, "/categories") as unknown[])[0]).toEqual({ label: "Electronics", value: 18_600_000 });
  });

  test("follow-ups ask about top products, the breakdown and the largest category", async () => {
    const chips = component(await ask("How much did we sell?"), "follow_ups") as { options: { label: string }[] };
    expect(chips.options.map((o) => o.label)).toEqual([
      "Show my top products",
      "Break down sales by category",
      "How did electronics do this quarter?",
    ]);
  });
});

test("products: category table, best sellers with categories as notes, and a link", async () => {
  const events = await ask("Show my top products");
  expect(leadOf(events)).toBe('Electronics lead with ₹1.86 Cr in sales. Your best seller is the Aurora 55" 4K Smart TV at ₹38.4 L.');
  expect(component(events, "sales_table")).toMatchObject({ component: "Table", rows: { "@path": "/categories" } });
  expect((dataAt(events, "/categories") as unknown[])[0]).toEqual({ category: "Electronics", units: 1240, revenue: 18_600_000, share: 37.2 });
  expect((dataAt(events, "/top_products") as unknown[])[0]).toEqual({ label: 'Aurora 55" 4K Smart TV', value: 3_840_000, note: "Electronics" });
  expect(component(events, "open_products")).toMatchObject({ component: "Link", to: "/products" });
});

describe("performance", () => {
  test("compares the last three months with the three before", async () => {
    const events = await ask("How are we doing?");
    expect(leadOf(events)).toBe("Revenue was ₹2.81 Cr over the last three months, up 28% on the months before.");
    expect(dataAt(events, "/kpis/revenue")).toMatchObject({ value: 28_100_000, change: 28.3 });
    expect(dataAt(events, "/kpis/returns")).toMatchObject({ value: 1_440_000, change: 50 });
    expect(component(events, "kpi_aov")).toMatchObject({ note: "last three months" });
    expect(component(events, "chart")).toMatchObject({ component: "Trend", series: [{ key: "revenue" }, { key: "returns" }] });
    expect(dataAt(events, "/summary")).toBe("Nov was the strongest month at ₹1.12 Cr.");
  });

  test("a category narrows the revenue figures and the chart title", async () => {
    const events = await ask("How did electronics do this quarter?");
    expect(leadOf(events)).toBe("Electronics brought in ₹1.1 Cr over the last three months, up 43% on the months before.");
    expect(component(events, "chart_card")).toMatchObject({ title: "Monthly sales · Electronics" });
    expect(component(events, "chart")).toMatchObject({ series: [{ key: "revenue", label: "Electronics revenue" }] });
    expect((dataAt(events, "/monthly") as unknown[])[4]).toEqual({ label: "Nov", revenue: 4_600_000 });
  });

  test("an unknown term says so and answers for all sales", async () => {
    const events = await ask("How did my shoes do?");
    expect(leadOf(events)).toMatch(/^I don't track shoes separately, so here are all your sales\. Revenue was/);
    expect(component(events, "chart_card")).toMatchObject({ title: "Monthly sales" });
  });

  test("with no month history the answer is a set of chips", async () => {
    const events = await ask("How are we doing?", { ...brightleafSnapshot, months: [], categories: brightleafSnapshot.categories.map((c) => ({ ...c, monthly: [] })) });
    expect(leadOf(events)).toMatch(/don't have monthly figures/);
    expect(component(events, "suggestions")).toMatchObject({ component: "Chips" });
    expect(component(events, "chart")).toBeUndefined();
  });
});

describe("breakdown", () => {
  test("chips with selected, a donut and stores with city notes", async () => {
    const events = await ask("Break down sales by category");
    expect(component(events, "metric")).toMatchObject({ component: "Chips", selected: { "@path": "/metric" } });
    expect(component(events, "split")).toMatchObject({ component: "Row", minWidth: 18 });
    expect(dataAt(events, "/metric")).toBe("revenue");
    expect(dataAt(events, "/donut/totalLabel")).toBe("revenue");
    const stores = dataAt(events, "/stores") as { label: string; note: string }[];
    expect(stores.find((s) => s.label === "Online store")?.note).toBe("Online");
    expect(stores[0]).toMatchObject({ label: "Koramangala", note: "Bengaluru" });
  });

  test("pressing a chip only updates the same surface's data", async () => {
    const events = await collect({ kind: "action", action: action("breakdown.metric", { metric: "units" }, "answer_7") });
    expect(events.every((e) => e.type === "a2ui")).toBe(true);
    const updates = messages(events).map((m) => m.updateDataModel!);
    expect(updates.every((u) => u.surfaceId === "answer_7")).toBe(true);
    expect(Object.fromEntries(updates.map((u) => [u.path, u.value]))).toMatchObject({
      "/donut/totalLabel": "units sold",
      "/donut/format": "number",
      "/metric": "units",
    });
    expect((updates.find((u) => u.path === "/donut/items")!.value as { value: number }[])[0]!.value).toBe(1240);
  });
});

test("anything else gets help chips", async () => {
  const events = await ask("Good morning");
  expect(component(events, "suggestions")).toMatchObject({ component: "Chips" });
});

describe("actions", () => {
  test("ask re-asks its question", async () => {
    const events = await collect({ kind: "action", action: action("ask", { question: "Show my top products" }) });
    expect(component(events, "best_sellers")).toBeDefined();
  });

  test("an unknown action gets help", async () => {
    const events = await collect({ kind: "action", action: action("export.pdf", {}) });
    expect(component(events, "suggestions")).toBeDefined();
  });
});

describe("an empty dataset", () => {
  test.each(["How much did we sell?", "Show my top products", "How are we doing?", "Break down sales"])("%s gets the noSales answer", async (q) => {
    const events = await ask(q, emptySnapshot);
    expect(leadOf(events)).toMatch(/can't find any sales yet/);
    expect(component(events, "open_sales")).toMatchObject({ component: "Link", to: "/sales" });
  });

  test("help still works", async () => {
    expect(component(await ask("hello", emptySnapshot), "suggestions")).toBeDefined();
  });
});

test("a small dataset still answers every intent", async () => {
  const small: SalesSnapshot = {
    ...brightleafSnapshot,
    categories: [{ name: "Groceries", units: 10, revenue: 5000, monthly: [5000] }],
    months: [{ month: "2026-12", label: "Dec", revenue: 5000, returns: 0, orders: 4 }],
    stores: [{ name: "Online store", city: null, orders: 4, revenue: 5000, return_rate_pct: 0 }],
    topProducts: [],
  };
  for (const q of ["How much did we sell?", "Show my top products", "How are we doing?", "Break down sales"]) {
    const events = await ask(q, small);
    expect(components(events).some((c) => c.id === "root"), q).toBe(true);
  }
  expect(leadOf(await ask("How are we doing?", small))).toBe("Revenue was ₹5,000 over the last month.");
});

describe("timing and cancellation", () => {
  test("waits 250 ms before the first word, then each step's delay", async () => {
    vi.useFakeTimers();
    try {
      const agent = createLocalAgent({ load: loadOf(brightleafSnapshot) });
      const it = agent.send({ kind: "text", text: "How much did we sell?" }, new AbortController().signal)[Symbol.asyncIterator]();
      let first: IteratorResult<AgentEvent> | undefined;
      void it.next().then((r) => (first = r));
      await vi.advanceTimersByTimeAsync(290);
      expect(first).toBeUndefined();
      await vi.advanceTimersByTimeAsync(10);
      expect(first?.value).toEqual({ type: "text", delta: "You took 54,000 " });
    } finally {
      vi.useRealTimers();
    }
  });

  test("aborting stops the stream", async () => {
    const controller = new AbortController();
    const agent = createLocalAgent({ load: loadOf(brightleafSnapshot), speed: 0 });
    const seen: AgentEvent[] = [];
    await expect(async () => {
      for await (const e of agent.send({ kind: "text", text: "How much did we sell?" }, controller.signal)) {
        seen.push(e);
        if (seen.length === 3) controller.abort();
      }
    }).rejects.toMatchObject({ name: "AbortError" });
    expect(seen).toHaveLength(3);
  });

  test("an already-aborted signal yields nothing", async () => {
    const controller = new AbortController();
    controller.abort();
    const agent = createLocalAgent({ load: loadOf(brightleafSnapshot), speed: 0 });
    await expect(async () => {
      for await (const _ of agent.send({ kind: "text", text: "hi" }, controller.signal)) {
        /* nothing */
      }
    }).rejects.toMatchObject({ name: "AbortError" });
  });
});

test("a loader failure becomes SalesUnavailable", async () => {
  const agent = createLocalAgent({ load: () => Promise.reject(new Error("socket hang up")), speed: 0 });
  await expect(async () => {
    for await (const _ of agent.send({ kind: "text", text: "hi" }, new AbortController().signal)) {
      /* nothing */
    }
  }).rejects.toBeInstanceOf(SalesUnavailable);
});

test("stopping while the data loads is an abort, not a data failure", async () => {
  const controller = new AbortController();
  const agent = createLocalAgent({
    load: (signal) =>
      new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new TypeError("fetch aborted")))),
    speed: 0,
  });
  const run = (async () => {
    for await (const _ of agent.send({ kind: "text", text: "hi" }, controller.signal)) {
      /* nothing */
    }
  })();
  controller.abort();
  await expect(run).rejects.toMatchObject({ name: "AbortError" });
});

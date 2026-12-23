// Runs under jsdom like the rest; fetch, streams and TextDecoderStream are Node's own.
import type { AgentEvent, AgentInput } from "@brightleaf/a2ui";
import { SalesUnavailable } from "../data/salesLoader";
import { createSseAgent } from "./sseAgent";

const question: AgentInput = { kind: "text", text: "How much did we sell?" };
const encoder = new TextEncoder();

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const textFrame = (delta: string) => frame("text", { type: "text", delta });
const a2uiMessage = { version: "1.0", createSurface: { surfaceId: "answer_1", catalogId: "c" } };
const DONE = frame("done", {});

/** A streamed response whose body arrives as the given byte chunks. */
function streamed(chunks: Uint8Array[], onCancel?: () => void) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      if (!onCancel) controller.close();
    },
    cancel: onCancel,
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}
const sse = (...frames: string[]) => streamed(frames.map((f) => encoder.encode(f)));

const agentFor = (respond: () => Response | Promise<Response>) => {
  const fetchImpl = vi.fn<typeof fetch>(async () => respond());
  return { agent: createSseAgent({ baseUrl: "http://api.test/", fetchImpl }), fetchImpl };
};

async function collect(events: AsyncIterable<AgentEvent>) {
  const out: AgentEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}
const send = (agent: ReturnType<typeof createSseAgent>, signal = new AbortController().signal) => agent.send(question, signal);

test("yields text and a2ui events in order and stops at done", async () => {
  const { agent } = agentFor(() => sse(textFrame("You took "), frame("a2ui", { type: "a2ui", message: a2uiMessage }), DONE));
  await expect(collect(send(agent))).resolves.toEqual([
    { type: "text", delta: "You took " },
    { type: "a2ui", message: a2uiMessage },
  ]);
});

test("POSTs the input as JSON to /assistant/stream with the signal", async () => {
  const { agent, fetchImpl } = agentFor(() => sse(DONE));
  const signal = new AbortController().signal;
  await collect(send(agent, signal));
  expect(fetchImpl).toHaveBeenCalledWith("http://api.test/assistant/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(question),
    signal,
  });
});

test("bytes split anywhere, even inside ₹, decode to the same deltas", async () => {
  const bytes = encoder.encode(textFrame("₹15.94 Cr ") + textFrame("across 7 ") + DONE);
  const rupee = bytes.indexOf(0xe2); // first byte of the three that make "₹"
  const cuts = [3, rupee + 1, rupee + 2, rupee + 20, bytes.length - 1];
  const chunks = [0, ...cuts].map((start, i) => bytes.slice(start, cuts[i] ?? bytes.length));

  const { agent } = agentFor(() => streamed(chunks));
  await expect(collect(send(agent))).resolves.toEqual([
    { type: "text", delta: "₹15.94 Cr " },
    { type: "text", delta: "across 7 " },
  ]);
});

test("heartbeats and unknown events are skipped", async () => {
  const { agent } = agentFor(() => sse(":\n\n", textFrame("Hi"), frame("progress", { pct: 50 }), ":\n\n", DONE));
  await expect(collect(send(agent))).resolves.toEqual([{ type: "text", delta: "Hi" }]);
});

test("SALES_UNAVAILABLE becomes SalesUnavailable, after the events before it", async () => {
  const { agent } = agentFor(() => sse(textFrame("You took "), frame("error", { code: "SALES_UNAVAILABLE" })));
  const seen: AgentEvent[] = [];
  const run = (async () => {
    for await (const event of send(agent)) seen.push(event);
  })();
  await expect(run).rejects.toBeInstanceOf(SalesUnavailable);
  expect(seen).toEqual([{ type: "text", delta: "You took " }]);
});

test("any other error code is a plain failure, not an outage", async () => {
  const { agent } = agentFor(() => sse(frame("error", { code: "AGENT_FAILED" })));
  const error = await collect(send(agent)).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(SalesUnavailable);
  expect((error as Error).message).toContain("AGENT_FAILED");
});

test("a stream that ends without done is a failure, not a short answer", async () => {
  const { agent } = agentFor(() => sse(textFrame("You took ")));
  await expect(collect(send(agent))).rejects.toThrow("ended before it finished");
});

test.each([
  ["an unknown type", 'event: text\ndata: {"type":"nope"}\n\n'],
  ["JSON that isn't one", "event: text\ndata: not json\n\n"],
  ["a type that contradicts the event name", `event: text\ndata: ${JSON.stringify({ type: "a2ui", message: {} })}\n\n`],
])("an event with %s is rejected, not yielded", async (_, bad) => {
  const { agent } = agentFor(() => sse(bad, DONE));
  await expect(collect(send(agent))).rejects.toThrow("invalid text event");
});

test("a non-OK response is a failure, not an outage", async () => {
  const { agent } = agentFor(() => new Response(JSON.stringify({ error: "Invalid request body" }), { status: 400 }));
  const error = await collect(send(agent)).catch((e: unknown) => e);
  expect((error as Error).message).toContain("400");
  expect(error).not.toBeInstanceOf(SalesUnavailable);
});

test("an unreachable server is SalesUnavailable", async () => {
  const { agent } = agentFor(() => {
    throw new TypeError("Failed to fetch");
  });
  const error = await collect(send(agent)).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(SalesUnavailable);
  expect((error as Error).cause).toBeInstanceOf(TypeError);
});

test("a fetch aborted by Stop rethrows the AbortError untouched", async () => {
  const controller = new AbortController();
  const abort = new DOMException("The operation was aborted.", "AbortError");
  const { agent } = agentFor(() => {
    controller.abort();
    throw abort;
  });
  await expect(collect(send(agent, controller.signal))).rejects.toBe(abort);
});

test("stopping early cancels the body, which hangs up on the server", async () => {
  let cancelled = false;
  const { agent } = agentFor(() =>
    // Never closes: like a server still talking when the user presses Stop.
    streamed([encoder.encode(textFrame("You took ") + textFrame("63,018 "))], () => {
      cancelled = true;
    }),
  );
  for await (const event of send(agent)) {
    expect(event).toEqual({ type: "text", delta: "You took " });
    break;
  }
  // The cancel travels back through the decoder pipe, so it lands a tick later.
  await vi.waitFor(() => expect(cancelled).toBe(true));
});

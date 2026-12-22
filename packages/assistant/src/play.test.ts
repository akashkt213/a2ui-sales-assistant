import type { AgentEvent } from "@brightleaf/a2ui";
import { abortError, FIRST_WORD_DELAY, playSteps } from "./play.ts";
import type { Step } from "./scripts.ts";

const text = (delta: string, delay = 45): Step => ({ delay, event: { type: "text", delta } });
const a2ui = (surfaceId: string, delay = 120): Step => ({
  delay,
  event: { type: "a2ui", message: { version: "1.0", createSurface: { surfaceId } } },
});
const STEPS = [text("You took "), text("63,018 orders."), a2ui("answer_1")];

async function collect(iterable: AsyncIterable<AgentEvent>, onEach?: (count: number) => void) {
  const seen: AgentEvent[] = [];
  for await (const event of iterable) {
    seen.push(event);
    onEach?.(seen.length);
  }
  return seen;
}

test("yields every event in order", async () => {
  const events = await collect(playSteps(STEPS, new AbortController().signal, 0));
  expect(events).toEqual(STEPS.map((s) => s.event));
});

test("an already-aborted signal yields nothing", async () => {
  const controller = new AbortController();
  controller.abort();
  let count = 0;
  await expect(collect(playSteps(STEPS, controller.signal, 0), (n) => (count = n))).rejects.toMatchObject({ name: "AbortError" });
  expect(count).toBe(0);
});

test("aborting part-way stops the stream after the events already sent", async () => {
  const controller = new AbortController();
  let count = 0;
  await expect(
    collect(playSteps(STEPS, controller.signal, 0), (n) => {
      count = n;
      if (n === 2) controller.abort();
    }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(count).toBe(2);
});

test("abortError is a DOMException named AbortError", () => {
  const error = abortError();
  expect(error).toBeInstanceOf(DOMException);
  expect(error.name).toBe("AbortError");
});

describe("timing", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("the first text waits its delay plus the first-word pause; later steps wait only their own", async () => {
    const it = playSteps([text("one", 45), text("two", 45)], new AbortController().signal)[Symbol.asyncIterator]();

    let first: IteratorResult<AgentEvent> | undefined;
    void it.next().then((r) => (first = r));
    await vi.advanceTimersByTimeAsync(45 + FIRST_WORD_DELAY - 1);
    expect(first).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(first?.value).toEqual({ type: "text", delta: "one" });

    let second: IteratorResult<AgentEvent> | undefined;
    void it.next().then((r) => (second = r));
    await vi.advanceTimersByTimeAsync(44);
    expect(second).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(second?.value).toEqual({ type: "text", delta: "two" });
  });

  test("speed scales every delay", async () => {
    const it = playSteps([a2ui("answer_1", 100)], new AbortController().signal, 2)[Symbol.asyncIterator]();
    let first: IteratorResult<AgentEvent> | undefined;
    void it.next().then((r) => (first = r));
    await vi.advanceTimersByTimeAsync(199);
    expect(first).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(first?.done).toBe(false);
  });

  test("an answer that starts with A2UI gets no first-word pause", async () => {
    const it = playSteps([a2ui("answer_1", 120)], new AbortController().signal)[Symbol.asyncIterator]();
    let first: IteratorResult<AgentEvent> | undefined;
    void it.next().then((r) => (first = r));
    await vi.advanceTimersByTimeAsync(120);
    expect(first?.done).toBe(false);
  });

  test("aborting during a wait rejects at once, without waiting the delay out", async () => {
    const controller = new AbortController();
    const it = playSteps([text("slow", 10_000)], controller.signal)[Symbol.asyncIterator]();
    const next = it.next();
    controller.abort();
    await expect(next).rejects.toMatchObject({ name: "AbortError" });
  });
});

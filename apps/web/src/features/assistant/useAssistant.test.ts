import { act as actHook, renderHook, waitFor } from "@testing-library/react";
import type { A2uiAction, A2uiMessage, AgentEvent } from "@brightleaf/a2ui";
import { SalesUnavailable } from "./data/salesLoader";
import { assistantReducer, initialState, useAssistant, type AssistantEvent, type AssistantState } from "./useAssistant";
import type { AgentInput, AgentTransport } from "./transport/types";

const create = (surfaceId: string): A2uiMessage => ({ version: "1.0", createSurface: { surfaceId } }) as A2uiMessage;
const remove = (surfaceId: string): A2uiMessage => ({ version: "1.0", deleteSurface: { surfaceId } }) as A2uiMessage;
const data = (surfaceId: string, path: string, value: unknown): A2uiMessage =>
  ({ version: "1.0", updateDataModel: { surfaceId, path, value } }) as A2uiMessage;

const run = (events: AssistantEvent[], from: AssistantState = initialState) => events.reduce(assistantReducer, from);

describe("assistantReducer", () => {
  test("a typed question gets its turn at once", () => {
    const state = run([{ type: "start", runId: "1", question: "How much?", eager: true }]);
    expect(state.turns).toEqual([{ id: "turn_1", question: "How much?", text: "", surfaceIds: [], status: "streaming" }]);
    expect(state.run).toEqual({ id: "1", turnId: "turn_1", question: "How much?" });
  });

  test("text appends to the turn and surfaces belong to the turn that created them", () => {
    const state = run([
      { type: "start", runId: "1", question: "q", eager: true },
      { type: "text", runId: "1", delta: "You took " },
      { type: "text", runId: "1", delta: "54,000 orders" },
      { type: "a2ui", runId: "1", message: create("answer_1") },
      { type: "a2ui", runId: "1", message: data("answer_1", "/x", 1) },
      { type: "finish", runId: "1", status: "done" },
    ]);
    expect(state.turns[0]).toMatchObject({ text: "You took 54,000 orders", surfaceIds: ["answer_1"], status: "done" });
    expect(state.surfaces.answer_1?.data).toEqual({ x: 1 });
    expect(state.run).toBeNull();
  });

  test("an action that only updates data makes no turn", () => {
    const answered = run([
      { type: "start", runId: "1", question: "q", eager: true },
      { type: "a2ui", runId: "1", message: create("answer_1") },
      { type: "finish", runId: "1", status: "done" },
    ]);
    const state = run(
      [
        { type: "start", runId: "2", question: "units", eager: false },
        { type: "a2ui", runId: "2", message: data("answer_1", "/metric", "units") },
        { type: "finish", runId: "2", status: "done" },
      ],
      answered,
    );
    expect(state.turns).toHaveLength(1);
    expect(state.surfaces.answer_1?.data).toEqual({ metric: "units" });
  });

  test("an action answered with text or a new surface gets a turn then", () => {
    const withText = run([
      { type: "start", runId: "1", question: "Show my top products", eager: false },
      { type: "text", runId: "1", delta: "Electronics lead" },
    ]);
    expect(withText.turns).toEqual([expect.objectContaining({ id: "turn_1", question: "Show my top products", text: "Electronics lead" })]);

    const withSurface = run([
      { type: "start", runId: "1", question: "q", eager: false },
      { type: "a2ui", runId: "1", message: create("answer_9") },
    ]);
    expect(withSurface.turns[0]?.surfaceIds).toEqual(["answer_9"]);
  });

  test("a failed action still gets a turn to show the error", () => {
    const state = run([
      { type: "start", runId: "1", question: "export", eager: false },
      { type: "fail", runId: "1", error: "Nope." },
    ]);
    expect(state.turns[0]).toMatchObject({ question: "export", status: "error", error: "Nope." });
    expect(state.run).toBeNull();
  });

  test("a new run stops the one before and ignores its late events", () => {
    const state = run([
      { type: "start", runId: "1", question: "first", eager: true },
      { type: "text", runId: "1", delta: "Half" },
      { type: "start", runId: "2", question: "second", eager: true },
      { type: "text", runId: "1", delta: " late" },
      { type: "a2ui", runId: "1", message: create("answer_1") },
      { type: "finish", runId: "1", status: "done" },
    ]);
    expect(state.turns.map((t) => [t.question, t.text, t.status])).toEqual([
      ["first", "Half", "stopped"],
      ["second", "", "streaming"],
    ]);
    expect(state.surfaces).toEqual({});
  });

  test("deleteSurface removes the surface from whichever turn owned it", () => {
    const state = run([
      { type: "start", runId: "1", question: "q", eager: true },
      { type: "a2ui", runId: "1", message: create("answer_1") },
      { type: "finish", runId: "1", status: "done" },
      { type: "start", runId: "2", question: "r", eager: true },
      { type: "a2ui", runId: "2", message: remove("answer_1") },
    ]);
    expect(state.turns[0]?.surfaceIds).toEqual([]);
    expect(state.surfaces).toEqual({});
  });

  test("an applyMessage warning is kept with a sequence number", () => {
    const state = run([
      { type: "start", runId: "1", question: "q", eager: true },
      { type: "a2ui", runId: "1", message: data("nowhere", "/x", 1) },
      { type: "a2ui", runId: "1", message: data("nowhere", "/y", 1) },
    ]);
    expect(state.warning?.seq).toBe(2);
  });

  test("reset clears everything", () => {
    expect(run([{ type: "start", runId: "1", question: "q", eager: true }, { type: "reset" }])).toEqual(initialState);
  });
});

// A transport the test drives by hand: each send() waits on push/end/fail.
function manualTransport() {
  const inputs: AgentInput[] = [];
  let queue: AgentEvent[] = [];
  let wake = () => {};
  let ended = false;
  let failure: unknown;
  const transport: AgentTransport = {
    async *send(input, signal) {
      inputs.push(input);
      ended = false;
      failure = undefined;
      for (;;) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        if (failure) throw failure;
        const next = queue.shift();
        if (next) {
          yield next;
          continue;
        }
        if (ended) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
          signal.addEventListener("abort", () => resolve(), { once: true });
        });
      }
    },
  };
  return {
    transport,
    inputs,
    push: (...events: AgentEvent[]) => actHook(async () => { queue = [...queue, ...events]; wake(); }),
    end: () => actHook(async () => { ended = true; wake(); }),
    fail: (error: unknown) => actHook(async () => { failure = error; wake(); }),
  };
}

describe("useAssistant", () => {
  const setup = () => {
    const agent = manualTransport();
    const hook = renderHook(() => useAssistant(agent.transport));
    return { ...agent, hook, current: () => hook.result.current };
  };

  test("ask streams text and surfaces into one turn, then is no longer busy", async () => {
    const { push, end, current } = setup();
    actHook(() => current().ask("  How much did we sell?  "));
    expect(current().busy).toBe(true);
    expect(current().turns[0]).toMatchObject({ question: "How much did we sell?", status: "streaming" });
    expect(current().runningTurnId).toBe(current().turns[0]?.id);

    await push({ type: "text", delta: "You took " }, { type: "a2ui", message: create("answer_1") });
    await end();
    await waitFor(() => expect(current().busy).toBe(false));
    expect(current().turns[0]).toMatchObject({ text: "You took ", surfaceIds: ["answer_1"], status: "done" });
  });

  test("blank questions are ignored", () => {
    const { inputs, current } = setup();
    actHook(() => current().ask("   "));
    expect(inputs).toEqual([]);
    expect(current().turns).toEqual([]);
  });

  test("invalid messages are dropped, not rendered", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { push, end, current } = setup();
    actHook(() => current().ask("q"));
    await push({ type: "a2ui", message: { version: "1.0", createSurface: { catalogId: 42 } } });
    await end();
    await waitFor(() => expect(current().busy).toBe(false));
    expect(current().surfaces).toEqual({});
    expect(warn).toHaveBeenCalledWith("[a2ui]", expect.stringMatching(/dropped a message \(invalid\)/));
    warn.mockRestore();
  });

  test("stop marks the turn stopped and late events change nothing", async () => {
    const { push, current } = setup();
    actHook(() => current().ask("q"));
    await push({ type: "text", delta: "Half" });
    actHook(() => current().stop());
    expect(current().busy).toBe(false);
    expect(current().turns[0]).toMatchObject({ text: "Half", status: "stopped" });
    await push({ type: "text", delta: " more" });
    expect(current().turns[0]?.text).toBe("Half");
  });

  test("act sends the action and uses its userMessage as the question", async () => {
    const { inputs, push, end, current } = setup();
    const action: A2uiAction = {
      name: "ask",
      surfaceId: "answer_1",
      sourceComponentId: "chips",
      timestamp: "2026-12-21T10:00:00.000Z",
      context: { question: "from context" },
      userMessage: "Show my top products",
    };
    actHook(() => current().act(action));
    expect(inputs).toEqual([{ kind: "action", action }]);
    expect(current().turns).toEqual([]);
    await push({ type: "text", delta: "Electronics" });
    await end();
    await waitFor(() => expect(current().busy).toBe(false));
    expect(current().turns[0]?.question).toBe("Show my top products");
  });

  test("SalesUnavailable shows its own message; other errors a generic one", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fail, current } = setup();
    actHook(() => current().ask("q"));
    await fail(new SalesUnavailable());
    await waitFor(() => expect(current().turns[0]?.status).toBe("error"));
    expect(current().turns[0]?.error).toBe("I couldn't read your sales data just now. Please try again in a moment.");

    actHook(() => current().ask("r"));
    await fail(new Error("boom"));
    await waitFor(() => expect(current().turns[1]?.status).toBe("error"));
    expect(current().turns[1]?.error).toBe("Something went wrong while answering. Please try again.");
    warn.mockRestore();
  });

  test("reset clears the conversation and aborts the run", async () => {
    const { push, current } = setup();
    actHook(() => current().ask("q"));
    actHook(() => current().reset());
    expect(current().turns).toEqual([]);
    expect(current().busy).toBe(false);
    await push({ type: "text", delta: "late" });
    expect(current().turns).toEqual([]);
  });
});

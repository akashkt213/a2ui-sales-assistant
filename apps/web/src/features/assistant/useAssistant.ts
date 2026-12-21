// Conversation state: turns, the surfaces they own, and the run in progress.
// The reducer is pure; the hook drives an AgentTransport and feeds it events.
import { useCallback, useEffect, useReducer, useRef } from "react";
import { applyMessage, parseMessage, type A2uiAction, type A2uiMessage, type Surfaces } from "@brightleaf/a2ui";
import { SalesUnavailable } from "./data/salesLoader";
import type { AgentInput, AgentTransport } from "./transport/types";

export type TurnStatus = "streaming" | "done" | "stopped" | "error";

export type Turn = {
  id: string;
  question: string;
  text: string;
  surfaceIds: string[];
  status: TurnStatus;
  error?: string;
};

type Run = {
  id: string;
  /** Null for an action run until the agent answers with text or a new surface. */
  turnId: string | null;
  /** What a lazily created turn will show as the user's words. */
  question: string;
};

export type AssistantState = {
  turns: Turn[];
  surfaces: Surfaces;
  run: Run | null;
  /** Latest applyMessage warning, surfaced by the hook in development. */
  warning?: { seq: number; text: string };
};

export type AssistantEvent =
  | { type: "start"; runId: string; question: string; eager: boolean }
  | { type: "text"; runId: string; delta: string }
  | { type: "a2ui"; runId: string; message: A2uiMessage }
  | { type: "finish"; runId: string; status: "done" | "stopped" }
  | { type: "fail"; runId: string; error: string }
  | { type: "reset" };

export const initialState: AssistantState = { turns: [], surfaces: {}, run: null };

const newTurn = (id: string, question: string): Turn => ({ id, question, text: "", surfaceIds: [], status: "streaming" });

const updateTurn = (state: AssistantState, id: string, change: (t: Turn) => Turn): AssistantState => ({
  ...state,
  turns: state.turns.map((t) => (t.id === id ? change(t) : t)),
});

/** Makes sure the current run has a turn, creating it now if it was deferred. */
function withTurn(state: AssistantState): [AssistantState, string] {
  const run = state.run!;
  if (run.turnId) return [state, run.turnId];
  const turnId = `turn_${run.id}`;
  return [{ ...state, turns: [...state.turns, newTurn(turnId, run.question)], run: { ...run, turnId } }, turnId];
}

/** Stops the running turn, if any, before something replaces it. */
function settleRun(state: AssistantState, status: "done" | "stopped"): AssistantState {
  const turnId = state.run?.turnId;
  const settled = turnId ? updateTurn(state, turnId, (t) => (t.status === "streaming" ? { ...t, status } : t)) : state;
  return { ...settled, run: null };
}

export function assistantReducer(state: AssistantState, event: AssistantEvent): AssistantState {
  if (event.type === "reset") return initialState;

  if (event.type === "start") {
    const settled = settleRun(state, "stopped");
    // A typed question shows at once; a pressed chip or button only gets a
    // turn if the agent answers with something new (see withTurn).
    const turnId = event.eager ? `turn_${event.runId}` : null;
    return {
      ...settled,
      turns: event.eager ? [...settled.turns, newTurn(turnId!, event.question)] : settled.turns,
      run: { id: event.runId, turnId, question: event.question },
    };
  }

  // Late events from a replaced or stopped run are ignored.
  if (state.run?.id !== event.runId) return state;

  switch (event.type) {
    case "text": {
      const [next, turnId] = withTurn(state);
      return updateTurn(next, turnId, (t) => ({ ...t, text: t.text + event.delta }));
    }
    case "a2ui": {
      const { surfaces, warning } = applyMessage(state.surfaces, event.message);
      let next: AssistantState = { ...state, surfaces };
      if (warning) next.warning = { seq: (state.warning?.seq ?? 0) + 1, text: warning };

      if ("createSurface" in event.message) {
        const surfaceId = event.message.createSurface.surfaceId;
        const [withRunTurn, turnId] = withTurn(next);
        next = updateTurn(withRunTurn, turnId, (t) =>
          t.surfaceIds.includes(surfaceId) ? t : { ...t, surfaceIds: [...t.surfaceIds, surfaceId] },
        );
      } else if ("deleteSurface" in event.message) {
        const surfaceId = event.message.deleteSurface.surfaceId;
        next = { ...next, turns: next.turns.map((t) => ({ ...t, surfaceIds: t.surfaceIds.filter((id) => id !== surfaceId) })) };
      }
      return next;
    }
    case "finish":
      return settleRun(state, event.status);
    case "fail": {
      // A failed action still gets a turn, so the error has somewhere to show.
      const [next, turnId] = withTurn(state);
      return { ...updateTurn(next, turnId, (t) => ({ ...t, status: "error", error: event.error })), run: null };
    }
  }
}

const GENERIC_ERROR = "Something went wrong while answering. Please try again.";

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export function useAssistant(transport: AgentTransport) {
  const [state, dispatch] = useReducer(assistantReducer, initialState);
  const controller = useRef<AbortController | null>(null);
  const runSeq = useRef(0);

  useEffect(() => {
    if (state.warning) warn(state.warning.text);
  }, [state.warning]);

  // Abort whatever is running if the page goes away.
  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(
    async (input: AgentInput, question: string, eager: boolean) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      const runId = String(++runSeq.current);
      dispatch({ type: "start", runId, question, eager });

      try {
        for await (const event of transport.send(input, abort.signal)) {
          if (abort.signal.aborted) return;
          if (event.type === "text") {
            dispatch({ type: "text", runId, delta: event.delta });
            continue;
          }
          const parsed = parseMessage(event.message);
          if (parsed.ok) dispatch({ type: "a2ui", runId, message: parsed.message });
          else warn(`dropped a message (${parsed.reason}): ${parsed.error}`);
        }
        if (!abort.signal.aborted) dispatch({ type: "finish", runId, status: "done" });
      } catch (error) {
        if (abort.signal.aborted || isAbort(error)) return;
        if (!(error instanceof SalesUnavailable)) warn("the agent failed:", error);
        dispatch({ type: "fail", runId, error: error instanceof SalesUnavailable ? error.message : GENERIC_ERROR });
      } finally {
        if (controller.current === abort) controller.current = null;
      }
    },
    [transport],
  );

  const ask = useCallback((text: string) => {
    const question = text.trim();
    if (question) void run({ kind: "text", text: question }, question, true);
  }, [run]);

  const act = useCallback((action: A2uiAction) => {
    const question = action.userMessage ?? (typeof action.context.question === "string" ? action.context.question : action.name);
    void run({ kind: "action", action }, question, false);
  }, [run]);

  const stop = useCallback(() => {
    const running = runSeq.current;
    controller.current?.abort();
    controller.current = null;
    dispatch({ type: "finish", runId: String(running), status: "stopped" });
  }, []);

  const reset = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    dispatch({ type: "reset" });
  }, []);

  return {
    turns: state.turns,
    surfaces: state.surfaces,
    busy: state.run !== null,
    runningTurnId: state.run?.turnId ?? null,
    ask,
    act,
    stop,
    reset,
  };
}

function warn(...args: unknown[]) {
  if (import.meta.env.DEV) console.warn("[a2ui]", ...args);
}

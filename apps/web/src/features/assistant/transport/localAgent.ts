// An agent that runs in the browser over the sales data, so the UI works end
// to end before any backend or LLM exists.
import { normalizeSnapshot } from "@brightleaf/fixtures";
import { answerAction, answerQuestion } from "@brightleaf/assistant";
import { SalesUnavailable, type SalesLoader } from "../data/salesLoader";
import type { AgentEvent, AgentInput, AgentTransport } from "./types";

/** Pause before the first word, like a model thinking. */
const FIRST_WORD_DELAY = 250;

export type LocalAgentOptions = {
  load: SalesLoader;
  /** Multiplies every delay. 0 runs the stream without waiting (tests). */
  speed?: number;
};

function abortError() {
  return new DOMException("The answer was stopped.", "AbortError");
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function createLocalAgent({ load, speed = 1 }: LocalAgentOptions): AgentTransport {
  // Surface ids only need to be unique within this agent's conversation.
  let surfaces = 0;
  const nextSurfaceId = () => `answer_${++surfaces}`;

  return {
    async *send(input: AgentInput, signal: AbortSignal): AsyncIterable<AgentEvent> {
      let raw;
      try {
        raw = await load(signal);
      } catch (error) {
        // Stopping mid-request is not a data failure; don't tell the user it was.
        if (signal.aborted) throw abortError();
        throw error instanceof SalesUnavailable ? error : new SalesUnavailable({ cause: error });
      }
      if (signal.aborted) throw abortError();

      const snapshot = normalizeSnapshot(raw);
      const steps = input.kind === "text" ? answerQuestion(input.text, snapshot, nextSurfaceId) : answerAction(input.action, snapshot, nextSurfaceId);

      let first = true;
      for (const step of steps) {
        const extra = first && step.event.type === "text" ? FIRST_WORD_DELAY : 0;
        first = false;
        await wait((step.delay + extra) * speed, signal);
        yield step.event;
      }
    },
  };
}

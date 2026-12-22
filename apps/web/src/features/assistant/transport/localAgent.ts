// An agent that runs in the browser over the sales data, so the UI works end
// to end before any backend or LLM exists.
import { normalizeSnapshot } from "@brightleaf/fixtures";
import { abortError, answerAction, answerQuestion, playSteps } from "@brightleaf/assistant";
import { SalesUnavailable, type SalesLoader } from "../data/salesLoader";
import type { AgentEvent, AgentInput, AgentTransport } from "./types";

export type LocalAgentOptions = {
  load: SalesLoader;
  /** Multiplies every delay. 0 runs the stream without waiting (tests). */
  speed?: number;
};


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

      yield* playSteps(steps,signal,speed)
    },
  };
}

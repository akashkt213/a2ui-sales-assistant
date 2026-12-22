// The scripted agent, on the server: the same answers the browser's localAgent
// writes, but reading the database directly. It proves streaming end to end
// before an LLM agent takes its place behind the same Agent interface.
import { randomUUID } from "node:crypto";
import { abortError, answerAction, answerQuestion, playSteps, SalesUnavailable } from "@brightleaf/assistant";
import { normalizeSnapshot } from "@brightleaf/fixtures";
import type { SalesRepository } from "../sales/repository.ts";
import type { Agent } from "./agent.ts";

export type ScriptedAgentOptions = {
  sales: SalesRepository;
  /** Multiplies every delay. 0 streams without waiting (tests). */
  speed?: number;
};

// One agent serves every request and every browser, so a counter would hand
// two answers the same id and the second would replace the first on screen.
const nextSurfaceId = () => `answer_${randomUUID().slice(0, 8)}`;

export function createScriptedAgent({ sales, speed = 1 }: ScriptedAgentOptions): Agent {
  return {
    async *run(input, signal) {
      let raw;
      try {
        raw = await sales.snapshot(signal);
      } catch (error) {
        // Stopping mid-query is not a data failure.
        if (signal.aborted) throw abortError();
        throw new SalesUnavailable({ cause: error });
      }
      if (signal.aborted) throw abortError();

      const snapshot = normalizeSnapshot(raw);
      // An action reuses its own surfaceId (the breakdown toggle updates in
      // place); only new answers take a fresh one.
      const steps =
        input.kind === "text" ? answerQuestion(input.text, snapshot, nextSurfaceId) : answerAction(input.action, snapshot, nextSurfaceId);
      yield* playSteps(steps, signal, speed);
    },
  };
}

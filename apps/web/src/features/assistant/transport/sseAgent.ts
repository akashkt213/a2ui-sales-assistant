// The agent on the server, reached over POST /assistant/stream. Same contract
// as createLocalAgent, so the UI can't tell which one answered.
import { AgentEvent, type AgentInput, type AgentTransport } from "@brightleaf/a2ui";
import { SalesUnavailable } from "../data/salesLoader";
import { createSseParser, type SseEvent } from "./sse";

export type SseAgentOptions = {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

const DEFAULT_API_URL = "http://localhost:8787";

export function createSseAgent({
  baseUrl = import.meta.env.VITE_API_URL || DEFAULT_API_URL,
  // Wrapped so fetch is never called detached from window ("Illegal invocation").
  fetchImpl = (input, init) => fetch(input, init),
}: SseAgentOptions = {}): AgentTransport {
  const url = `${baseUrl.replace(/\/+$/, "")}/assistant/stream`;

  return {
    async *send(input: AgentInput, signal: AbortSignal): AsyncIterable<AgentEvent> {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(input),
          signal,
        });
      } catch (error) {
        // Stop is not a failure; let the hook see the AbortError it expects.
        if (signal.aborted) throw error;
        // To the user an unreachable server is the same as an unreachable
        // database: no numbers right now, try again.
        throw new SalesUnavailable({ cause: error });
      }
      // Validation errors and crashes before the stream starts are our bugs, not outages.
      if (!response.ok) throw new Error(`POST ${url} answered ${response.status}`);
      if (!response.body) throw new Error(`POST ${url} answered without a body`);

      // A stream decoder, not one decode per chunk: "₹" is three bytes and a
      // chunk can end between them.
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      const parser = createSseParser();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const sse of parser.push(value)) {
            if (sse.event === "done") return;
            if (sse.event === "error") throw failure(sse);
            if (sse.event === "text" || sse.event === "a2ui") yield agentEvent(sse);
            // Anything else is from a newer server; skipping it keeps old pages working.
          }
        }
        // Without `done`, a dropped connection would look like a short answer.
        throw new Error("The assistant stream ended before it finished.");
      } finally {
        // Runs when the hook stops reading early (Stop): closing the body
        // hangs up, which tells the server to stop the agent too.
        reader.cancel().catch(() => {});
      }
    },
  };
}

/** Nothing from the network is yielded before it passes the AgentEvent schema. */
function agentEvent(sse: SseEvent): AgentEvent {
  const parsed = AgentEvent.safeParse(parseJson(sse.data));
  if (!parsed.success || parsed.data.type !== sse.event) {
    throw new Error(`The assistant sent an invalid ${sse.event} event.`);
  }
  return parsed.data;
}

function failure(sse: SseEvent): Error {
  const code = (parseJson(sse.data) as { code?: unknown } | undefined)?.code;
  if (code === "SALES_UNAVAILABLE") return new SalesUnavailable();
  return new Error(`The assistant failed (${typeof code === "string" ? code : "unknown"}).`);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

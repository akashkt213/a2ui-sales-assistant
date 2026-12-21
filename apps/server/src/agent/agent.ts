// The server-side agent: the same contract as the browser's AgentTransport,
// so an SSE route can pipe Agent.run straight into the response and the UI
// cannot tell which side answered.
//
// The agent will be given catalog.json (GET /catalog.json, generated from
// packages/a2ui) as part of its instructions and must emit only components
// from that catalog, as A2UI v1.0 messages. It should check its own output
// with parseMessage and the catalog's wireSchema before sending; the browser
// checks everything again regardless.
import type { AgentEvent, AgentInput } from "@brightleaf/a2ui";
import type { ModelProvider } from "./model.ts";
import type { SalesTools } from "./tools.ts";

export interface Agent {
  /** Must end promptly, without yielding more events, once `signal` aborts. */
  run(input: AgentInput, signal: AbortSignal): AsyncIterable<AgentEvent>;
}

/** What building an agent will take; there is no implementation yet. */
export type AgentDeps = {
  model: ModelProvider;
  tools: SalesTools;
  /** The parsed catalog.json the model is told to draw from. */
  catalog: Record<string, unknown>;
};

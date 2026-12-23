// Picks the agent from VITE_AGENT. The server is the default. The local agent
// stays for working on the UI without the server's agent, and as a baseline
// to compare a model-backed agent against.
import { httpSalesLoader } from "../data/salesLoader";
import { createLocalAgent } from "./localAgent";
import { createSseAgent } from "./sseAgent";
import type { AgentTransport } from "./types";

export const AGENT_MODES = ["server", "local"] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

/** `mode` is a string, not an AgentMode: it comes from a .env file and can be anything. */
export function chooseTransport(mode: string | undefined = import.meta.env.VITE_AGENT): AgentTransport {
  if (!mode || mode === "server") return createSseAgent();
  if (mode === "local") return createLocalAgent({ load: httpSalesLoader() });
  // A silent fallback would leave a typo looking like "my changes don't show".
  throw new Error(`VITE_AGENT is "${mode}"; use one of: ${AGENT_MODES.join(", ")}.`);
}

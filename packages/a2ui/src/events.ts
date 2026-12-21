// What flows between the UI and an agent. AgentTransport is the only seam
// between them: today a local in-browser agent implements it, later an SSE
// client talking to the server will.
import { z } from "zod";
import { A2uiAction } from "./protocol.ts";

export const AgentInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string().trim().min(1).max(2000) }).strict(),
  z.object({ kind: z.literal("action"), action: A2uiAction }).strict(),
]);
export type AgentInput = z.infer<typeof AgentInput>;

// `message` stays unknown on purpose: every A2UI message goes through
// parseMessage on the receiving side, wherever it came from.
export const AgentEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), delta: z.string() }).strict(),
  z.object({ type: z.literal("a2ui"), message: z.unknown() }).strict(),
]);
export type AgentEvent = z.infer<typeof AgentEvent>;

export interface AgentTransport {
  send(input: AgentInput, signal: AbortSignal): AsyncIterable<AgentEvent>;
}

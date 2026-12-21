// The swap point between the UI and an agent. The types live in
// @brightleaf/a2ui so the server implements exactly the same contract; a
// future SSE transport replaces createLocalAgent without touching the UI.
export type { AgentEvent, AgentInput, AgentTransport } from "@brightleaf/a2ui";

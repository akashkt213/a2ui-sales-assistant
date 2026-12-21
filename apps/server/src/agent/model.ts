// A provider-agnostic way to stream a chat completion with tool calls. Each
// provider (Anthropic, OpenAI, a local model…) gets a small adapter that maps
// these shapes to its own SDK; nothing outside the adapter knows which one is
// in use. No adapter exists yet.

/** A tool as the model sees it: a name, when to use it, and its input as JSON Schema. */
export type ToolSpec = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type ToolCall = {
  /** Set by the provider; a tool result must quote it back. */
  id: string;
  name: string;
  /** Parsed JSON arguments, still unchecked: validate against the tool's zod schema. */
  input: unknown;
};

export type ChatMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };

export type ChatRequest = {
  system: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
  maxTokens?: number;
};

export type StopReason = "end_turn" | "tool_use" | "max_tokens" | "refusal" | "other";

/**
 * What an adapter yields while the model answers. Text arrives in pieces so
 * the lead sentence can stream to the user; a tool call arrives whole, once
 * its arguments are complete.
 */
export type ModelChunk =
  | { type: "text"; delta: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "done"; stopReason: StopReason };

export interface ModelProvider {
  /** Must stop the request and end the iterable promptly when `signal` aborts. */
  stream(request: ChatRequest, signal: AbortSignal): AsyncIterable<ModelChunk>;
}

import { AgentEvent, AgentInput } from "./events.ts";

const action = {
  name: "ask",
  surfaceId: "s1",
  sourceComponentId: "chip_0",
  timestamp: "2026-12-21T09:30:00.000Z",
  context: { question: "Show my top products" },
};

test.each([
  ["text", { kind: "text", text: "How much did we sell?" }],
  ["action", { kind: "action", action }],
])("AgentInput accepts %s", (_name, input) => {
  expect(AgentInput.safeParse(input).success).toBe(true);
});

test.each([
  ["blank text", { kind: "text", text: "   " }],
  ["unknown kind", { kind: "voice", text: "hi" }],
  ["action without a timestamp", { kind: "action", action: { ...action, timestamp: undefined } }],
  ["extra fields", { kind: "text", text: "hi", userId: 1 }],
])("AgentInput rejects %s", (_name, input) => {
  expect(AgentInput.safeParse(input).success).toBe(false);
});

test("AgentEvent covers text deltas and raw a2ui messages", () => {
  expect(AgentEvent.safeParse({ type: "text", delta: "You took " }).success).toBe(true);
  expect(AgentEvent.safeParse({ type: "a2ui", message: { anything: true } }).success).toBe(true);
  expect(AgentEvent.safeParse({ type: "done" }).success).toBe(false);
});

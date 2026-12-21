// Guards our hand-written v1.0 schemas against drifting from the official
// ones: every sample is also judged by @a2ui/web_core's v1.0 schemas (a
// test-only dependency, pinned exactly). The web app adds the messages its
// agent scripts emit to the same check.
import { AgentToRendererMessageSchema, RendererToAgentMessageSchema } from "@a2ui/web_core/v1_0";
import { ActionMessage, ErrorMessage, parseMessage } from "./protocol.ts";
import { invalidAgentMessages, validAgentMessages, validClientMessages } from "./test-messages.ts";

// Where we are deliberately stricter than web_core's schemas. Anything else
// that one side accepts and the other rejects fails this test.
const STRICTER_THAN_WEB_CORE: Record<string, string> = {
  hyphenatedId: "web_core checks ids in MessageProcessor (UAX #31), not in its schema",
  hyphenatedChild: "same: child ids are only checked by MessageProcessor",
  badPointer: "web_core's schema takes any string as a path",
  badEscape: "web_core's schema takes any string as a path",
  missingValue: "web_core's zod schema allows it, but the official v1.0 JSON Schema requires value",
};

const official = (raw: unknown) => AgentToRendererMessageSchema.safeParse(raw).success;

test.each(Object.entries(validAgentMessages))("%s: valid for both", (_name, raw) => {
  expect(parseMessage(raw).ok).toBe(true);
  expect(official(raw)).toBe(true);
});

test.each(Object.entries(invalidAgentMessages))("%s: rejected by both, unless listed as stricter", (name, raw) => {
  expect(parseMessage(raw).ok).toBe(false);
  expect(official(raw)).toBe(name in STRICTER_THAN_WEB_CORE);
});

test("every stricter-than-web_core case is still a sample", () => {
  expect(Object.keys(STRICTER_THAN_WEB_CORE).filter((k) => !(k in invalidAgentMessages))).toEqual([]);
});

test.each(Object.entries(validClientMessages))("client %s: valid for both", (name, raw) => {
  const ours = name === "action" ? ActionMessage : ErrorMessage;
  expect(ours.safeParse(raw).success).toBe(true);
  expect(RendererToAgentMessageSchema.safeParse(raw).success).toBe(true);
});


import {
  ActionMessage,
  ErrorMessage,
  isBinding,
  parseMessage,
} from "./protocol.ts";
import { invalidAgentMessages, validAgentMessages, validClientMessages } from "./test-messages.ts";

describe("parseMessage", () => {
  test.each(Object.entries(validAgentMessages))("accepts %s", (_name, raw) => {
    const result = parseMessage(raw);
    expect(result).toMatchObject({ ok: true });
  });

  test.each(Object.entries(invalidAgentMessages))("rejects %s", (_name, raw) => {
    const result = parseMessage(raw);
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
  });

  test("accepts a JSON string", () => {
    const result = parseMessage(JSON.stringify(validAgentMessages.createSurface));
    expect(result.ok && "createSurface" in result.message && result.message.createSurface.surfaceId).toBe("s1");
  });

  test.each([
    ["broken JSON", "{nope"],
    ["null", null],
    ["an array", []],
    ["a number", 42],
  ])("rejects %s without throwing", (_name, raw) => {
    expect(parseMessage(raw)).toMatchObject({ ok: false, reason: "invalid" });
  });

  test("returns the version-checked message with unknown props kept on components", () => {
    const result = parseMessage(validAgentMessages.updateComponents);
    if (!result.ok || !("updateComponents" in result.message)) throw new Error("expected updateComponents");
    expect(result.message.updateComponents.components[1]).toEqual({
      id: "revenue",
      component: "Kpi",
      label: "Revenue",
      value: { "@path": "/kpis/revenue" },
      format: "inr",
    });
  });

  test.each(["callRendererFunction", "agentFunctionResponse"])("recognises %s as unsupported, not invalid", (key) => {
    const result = parseMessage({ version: "1.0", [key]: { surfaceId: "s1" } });
    expect(result).toMatchObject({ ok: false, reason: "unsupported" });
  });

  test("error messages say what was wrong", () => {
    const result = parseMessage(invalidAgentMessages.hyphenatedId);
    expect(!result.ok && result.error).toMatch(/identifier/);
  });
});

describe("client → agent messages", () => {
  test("action", () => {
    expect(ActionMessage.safeParse(validClientMessages.action).success).toBe(true);
  });
  test("action needs a timestamp and the source component", () => {
    const { action } = validClientMessages.action as { action: Record<string, unknown> };
    expect(ActionMessage.safeParse({ version: "1.0", action: { ...action, timestamp: "yesterday" } }).success).toBe(false);
    const { sourceComponentId: _s, ...noSource } = action;
    expect(ActionMessage.safeParse({ version: "1.0", action: noSource }).success).toBe(false);
  });
  test("error", () => {
    expect(ErrorMessage.safeParse(validClientMessages.error).success).toBe(true);
  });
});

test("isBinding only matches the exact { @path } shape", () => {
  expect(isBinding({ "@path": "/a" })).toBe(true);
  expect(isBinding({ "@path": "/a", extra: 1 })).toBe(false);
  expect(isBinding({ path: "/a" })).toBe(false);
  expect(isBinding("/a")).toBe(false);
});

import type { AgentEvent } from "@brightleaf/a2ui";
import { chooseTransport } from "./chooseTransport";
import type { AgentTransport } from "./types";

// Both transports are plain { send } objects, so they're told apart by what
// they fetch. A 500 makes either one fail fast once the URL is recorded.
const fetchSpy = vi.fn<typeof fetch>(async () => new Response(null, { status: 500 }));
beforeEach(() => vi.stubGlobal("fetch", fetchSpy));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchSpy.mockClear();
});

async function urlCalledBy(transport: AgentTransport) {
  const events: AgentEvent[] = [];
  try {
    for await (const event of transport.send({ kind: "text", text: "hi" }, new AbortController().signal)) events.push(event);
  } catch {
    // Expected: only the URL matters here.
  }
  return String(fetchSpy.mock.calls[0]?.[0]);
}

test.each([["server"], [undefined], [""]])("%j streams from the server's agent", async (mode) => {
  expect(await urlCalledBy(chooseTransport(mode))).toMatch(/\/assistant\/stream$/);
});

test("local answers in the browser and only fetches the sales data", async () => {
  expect(await urlCalledBy(chooseTransport("local"))).toMatch(/\/sales$/);
});

test("an unknown mode fails loudly, naming the bad value", () => {
  expect(() => chooseTransport("lcoal")).toThrow(/"lcoal".*server, local/);
});

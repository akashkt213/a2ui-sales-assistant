import { brightleafSnapshot } from "@brightleaf/fixtures";
import { httpSalesLoader, SalesUnavailable } from "./salesLoader";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("fetches /sales from the base URL and returns the checked snapshot", async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => json(brightleafSnapshot));
  const load = httpSalesLoader("http://api.test/", fetchImpl);
  await expect(load()).resolves.toEqual(brightleafSnapshot);
  expect(fetchImpl).toHaveBeenCalledWith("http://api.test/sales", expect.objectContaining({ headers: { Accept: "application/json" } }));
});

test("passes the abort signal to fetch", async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => json(brightleafSnapshot));
  const signal = new AbortController().signal;
  await httpSalesLoader("http://api.test", fetchImpl)(signal);
  expect(fetchImpl.mock.calls[0]![1]).toMatchObject({ signal });
});

test.each([
  ["a server error", () => json({ error: "Internal server error" }, 500)],
  ["a body that isn't a snapshot", () => json({ revenue: "lots" })],
  ["a body that isn't JSON", () => new Response("<html>", { status: 200 })],
])("%s becomes SalesUnavailable", async (_, respond) => {
  const load = httpSalesLoader("http://api.test", async () => respond());
  await expect(load()).rejects.toBeInstanceOf(SalesUnavailable);
});

test("a network failure is left for the agent to wrap", async () => {
  const load = httpSalesLoader("http://api.test", async () => {
    throw new TypeError("Failed to fetch");
  });
  await expect(load()).rejects.toThrow("Failed to fetch");
});

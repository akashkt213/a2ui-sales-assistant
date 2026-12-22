import { brightleafSnapshot, SalesSnapshot } from "@brightleaf/fixtures";

/** Where the assistant gets its numbers. */
export type SalesLoader = (signal?: AbortSignal) => Promise<SalesSnapshot>;

/** Its message is shown to the user as-is, so it's written for them. */
export class SalesUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super("I couldn't read your sales data just now. Please try again in a moment.", options);
    this.name = "SalesUnavailable";
  }
}

/** The bundled fixture, for tests and offline demos. */
export const fixtureLoader: SalesLoader = async () => brightleafSnapshot;

const DEFAULT_API_URL = "http://localhost:8787";

/**
 * Reads GET /sales from the server, where every figure is computed from the
 * database. The response is checked against SalesSnapshot like any other
 * input from outside the browser: a server bug becomes a clear error here,
 * not a broken chart.
 */
export function httpSalesLoader(
  baseUrl: string = import.meta.env.VITE_API_URL || DEFAULT_API_URL,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): SalesLoader {
  const url = `${baseUrl.replace(/\/+$/, "")}/sales`;
  return async (signal) => {
    const response = await fetchImpl(url, { signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new SalesUnavailable({ cause: new Error(`GET ${url} answered ${response.status}`) });
    const parsed = SalesSnapshot.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new SalesUnavailable({ cause: parsed.error });
    return parsed.data;
  };
}

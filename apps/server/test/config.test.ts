import { loadConfig } from "../src/config.ts";

test("defaults", () => {
  expect(loadConfig({})).toEqual({ PORT: 8787, WEB_ORIGIN: "http://localhost:5173", NODE_ENV: "development" });
});

test("reads and coerces values", () => {
  expect(loadConfig({ PORT: "9000", WEB_ORIGIN: "https://sales.example", NODE_ENV: "production" })).toMatchObject({ PORT: 9000, NODE_ENV: "production" });
});

test.each([{ PORT: "abc" }, { PORT: "-1" }, { WEB_ORIGIN: "not a url" }, { NODE_ENV: "staging" }])("rejects %o at startup", (env) => {
  expect(() => loadConfig(env)).toThrow(/Invalid environment/);
});

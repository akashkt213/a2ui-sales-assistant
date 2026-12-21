import { z } from "zod";
import { salesToolInputs } from "../src/agent/index.ts";

test("the five planned tools exist", () => {
  expect(Object.keys(salesToolInputs)).toEqual(["get_summary", "get_monthly", "get_categories", "list_stores", "list_top_products"]);
});

test.each([
  ["get_summary", {}, true],
  ["get_summary", { extra: 1 }, false],
  ["get_monthly", { months: 6 }, true],
  ["get_monthly", { months: 0 }, false],
  ["get_monthly", { months: 2.5 }, false],
  ["get_monthly", {}, false],
  ["list_top_products", { n: 5 }, true],
  ["list_top_products", { n: 21 }, false],
  ["list_top_products", { n: "5" }, false],
] as const)("%s(%o) valid: %s", (name, input, ok) => {
  expect(salesToolInputs[name].safeParse(input).success).toBe(ok);
});

test("every input converts to a JSON Schema object a model can be given", () => {
  for (const schema of Object.values(salesToolInputs)) {
    const json = z.toJSONSchema(schema) as { type: string; description?: string; additionalProperties?: boolean };
    expect(json.type).toBe("object");
    expect(json.description).toBeTruthy();
    expect(json.additionalProperties).toBe(false);
  }
});

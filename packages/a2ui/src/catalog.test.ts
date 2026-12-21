import { readFileSync } from "node:fs";
import { CATALOG_ID, LINK_ROUTES, buildCatalogJson, catalogSchemas, isCatalogComponent, wireSchema } from "./catalog.ts";

test("catalog.json matches the zod schemas (run pnpm catalog:generate if this fails)", () => {
  const onDisk = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
  expect(onDisk).toEqual(buildCatalogJson());
});

test("catalog.json has the v1.0 catalog root keys and every component", () => {
  const doc = buildCatalogJson();
  expect(doc.$id).toBe(CATALOG_ID);
  expect(doc.protocolVersion).toBe("1.0");
  expect(Object.keys(doc.components).sort()).toEqual(Object.keys(catalogSchemas).sort());
  expect(doc.instructions).toContain("Kpi");
});

test("every component's JSON schema names its type and closes its props", () => {
  for (const [name, schema] of Object.entries(buildCatalogJson().components) as [string, Record<string, unknown>][]) {
    expect((schema.properties as Record<string, { const?: string }>).component?.const).toBe(name);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(expect.arrayContaining(["id", "component"]));
    expect(typeof schema.description).toBe("string");
  }
});

describe("wire schemas", () => {
  test("accept bound props and literal props", () => {
    expect(wireSchema("Kpi").safeParse({ id: "rev", component: "Kpi", label: "Revenue", value: { "@path": "/kpis/revenue" }, format: "inr" }).success).toBe(true);
  });

  test("don't allow binding children", () => {
    expect(wireSchema("Column").safeParse({ id: "root", component: "Column", children: { "@path": "/ids" } }).success).toBe(false);
  });

  test("reject unknown props and wrong types", () => {
    expect(wireSchema("Kpi").safeParse({ id: "k", component: "Kpi", label: "x", value: 1, colour: "red" }).success).toBe(false);
    expect(wireSchema("Kpi").safeParse({ id: "k", component: "Kpi", label: "x", value: "lots" }).success).toBe(false);
  });
});

describe("resolved prop schemas", () => {
  test("Link only allows the in-app routes", () => {
    for (const to of LINK_ROUTES) expect(catalogSchemas.Link.safeParse({ label: "Open", to }).success).toBe(true);
    expect(catalogSchemas.Link.safeParse({ label: "Open", to: "https://evil.example" }).success).toBe(false);
    expect(catalogSchemas.Link.safeParse({ label: "Open", to: "/admin" }).success).toBe(false);
  });

  test("Trend needs at least one series and Table at least one column", () => {
    expect(catalogSchemas.Trend.safeParse({ label: "x", data: [], series: [] }).success).toBe(false);
    expect(catalogSchemas.Table.safeParse({ columns: [], rows: [] }).success).toBe(false);
  });

  test("Kpi value may be null but not missing", () => {
    expect(catalogSchemas.Kpi.safeParse({ label: "Revenue", value: null }).success).toBe(true);
    expect(catalogSchemas.Kpi.safeParse({ label: "Revenue" }).success).toBe(false);
  });

  test("isCatalogComponent", () => {
    expect(isCatalogComponent("Kpi")).toBe(true);
    expect(isCatalogComponent("toString")).toBe(false);
    expect(isCatalogComponent("Sparkle")).toBe(false);
  });
});

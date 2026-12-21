import { parseMessage, type A2uiMessage } from "./protocol.ts";
import {
  PENDING,
  applyMessage,
  getPath,
  isReady,
  resolveBound,
  resolveContext,
  resolveProps,
  setPath,
  type Surfaces,
} from "./surface.ts";

const CATALOG = "https://brightleaf.example/a2ui/catalogs/sales/v1/catalog.json";

function msg(raw: unknown): A2uiMessage {
  const result = parseMessage(raw);
  if (!result.ok) throw new Error(result.error);
  return result.message;
}

function run(...raws: unknown[]) {
  const warnings: string[] = [];
  let surfaces: Surfaces = {};
  for (const raw of raws) {
    const result = applyMessage(surfaces, msg(raw));
    surfaces = result.surfaces;
    if (result.warning) warnings.push(result.warning);
  }
  return { surfaces, warnings };
}

const create = { version: "1.0", createSurface: { surfaceId: "s1", catalogId: CATALOG } };
const components = (...list: object[]) => ({ version: "1.0", updateComponents: { surfaceId: "s1", components: list } });
const data = (path: string | undefined, value: unknown) => ({
  version: "1.0",
  updateDataModel: { surfaceId: "s1", ...(path === undefined ? {} : { path }), value },
});

describe("applyMessage", () => {
  test("create → components → data", () => {
    const { surfaces, warnings } = run(
      create,
      components({ id: "root", component: "Kpi", label: "Revenue", value: { "@path": "/kpis/revenue" } }),
      data("/kpis/revenue", 50000000),
    );
    expect(warnings).toEqual([]);
    const s1 = surfaces.s1!;
    expect(s1.catalogId).toBe(CATALOG);
    expect(isReady(s1)).toBe(true);
    expect(s1.data).toEqual({ kpis: { revenue: 50000000 } });
  });

  test("createSurface may carry components and data inline", () => {
    const { surfaces } = run({
      version: "1.0",
      createSurface: { surfaceId: "s1", catalogId: CATALOG, components: [{ id: "root", component: "Text", text: "hi" }], dataModel: { a: 1 } },
    });
    expect(isReady(surfaces.s1)).toBe(true);
    expect(surfaces.s1!.data).toEqual({ a: 1 });
  });

  test("a parent may arrive before its children, and isn't ready without root", () => {
    let { surfaces } = run(create, components({ id: "card", component: "Card", child: "chart" }));
    expect(isReady(surfaces.s1)).toBe(false);
    ({ surfaces } = run(
      create,
      components({ id: "root", component: "Column", children: ["card"] }),
      components({ id: "card", component: "Card", child: "chart" }),
      components({ id: "chart", component: "Text", text: "later" }),
    ));
    expect(Object.keys(surfaces.s1!.components)).toEqual(["root", "card", "chart"]);
  });

  test("a component with the same id replaces the earlier one in full", () => {
    const { surfaces } = run(
      create,
      components({ id: "root", component: "Text", text: "a", variant: "heading" }),
      components({ id: "root", component: "Text", text: "b" }),
    );
    expect(surfaces.s1!.components.root).toEqual({ id: "root", component: "Text", text: "b" });
  });

  test("layout may arrive before its data", () => {
    const { surfaces } = run(create, data("/kpis/revenue", 1), components({ id: "root", component: "Text", text: "x" }));
    expect(surfaces.s1!.data).toEqual({ kpis: { revenue: 1 } });
  });

  test("value: null removes the key, and a missing path means the root", () => {
    const { surfaces } = run(create, data(undefined, { kpis: { revenue: 1, orders: 2 } }), data("/kpis/revenue", null));
    expect(surfaces.s1!.data).toEqual({ kpis: { orders: 2 } });
  });

  test("deleteSurface removes the surface", () => {
    const { surfaces } = run(create, { version: "1.0", deleteSurface: { surfaceId: "s1" } });
    expect(surfaces).toEqual({});
  });

  test("updates to an unknown surface are dropped with a warning", () => {
    const before = run(create).surfaces;
    const result = applyMessage(before, msg({ version: "1.0", updateDataModel: { surfaceId: "nope", path: "/a", value: 1 } }));
    expect(result.surfaces).toBe(before);
    expect(result.warning).toMatch(/unknown surface "nope"/);
    expect(applyMessage(before, msg({ version: "1.0", deleteSurface: { surfaceId: "nope" } })).warning).toMatch(/unknown/);
  });

  test("creating an existing surface replaces it and warns", () => {
    const { surfaces, warnings } = run(create, components({ id: "root", component: "Text", text: "x" }), create);
    expect(surfaces.s1!.components).toEqual({});
    expect(warnings).toHaveLength(1);
  });

  test("never mutates the previous state", () => {
    const first = run(create, data("/a/b", 1)).surfaces;
    const frozen = structuredClone(first);
    applyMessage(first, msg(data("/a/b", 2)));
    applyMessage(first, msg(components({ id: "root", component: "Text", text: "x" })));
    expect(first).toEqual(frozen);
  });

  test("an update that would write to the prototype is dropped", () => {
    const result = applyMessage(run(create).surfaces, msg(data("/__proto__/polluted", true)));
    expect(result.warning).toMatch(/forbidden/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("JSON Pointer", () => {
  const doc = { a: { "b/c": 1, "d~e": 2 }, list: [10, 20], "": 3 };

  test("getPath reads nested keys, array indexes and escapes", () => {
    expect(getPath(doc, "/a/b~1c")).toBe(1);
    expect(getPath(doc, "/a/d~0e")).toBe(2);
    expect(getPath(doc, "/list/1")).toBe(20);
    expect(getPath(doc, "/")).toBe(doc);
    expect(getPath(doc, "")).toBe(doc);
  });

  test("getPath returns undefined for anything missing", () => {
    expect(getPath(doc, "/a/zz")).toBeUndefined();
    expect(getPath(doc, "/list/9")).toBeUndefined();
    expect(getPath(doc, "/list/x")).toBeUndefined();
    expect(getPath(doc, "/a/b~1c/deeper")).toBeUndefined();
    expect(getPath(doc, "/toString")).toBeUndefined();
  });

  test("setPath creates arrays for numeric keys and objects otherwise", () => {
    expect(setPath({}, "/rows/0/name", "TV")).toEqual({ rows: [{ name: "TV" }] });
    expect(setPath({}, "/a~1b/c~0d", 1)).toEqual({ "a/b": { "c~d": 1 } });
  });

  test("setPath replaces values, including arrays, in full", () => {
    expect(setPath({ items: [1, 2, 3] }, "/items", [4])).toEqual({ items: [4] });
    expect(setPath({ list: [1, 2, 3] }, "/list/1", 9)).toEqual({ list: [1, 9, 3] });
  });

  test("setPath removes array items and object keys", () => {
    expect(setPath({ list: [1, 2, 3] }, "/list/1", null)).toEqual({ list: [1, 3] });
    expect(setPath({ a: 1, b: 2 }, "/a", undefined)).toEqual({ b: 2 });
    expect(setPath({ a: 1 }, "/missing", null)).toEqual({ a: 1 });
  });

  test("setPath at the root keeps the root an object", () => {
    expect(setPath({ a: 1 }, "/", { b: 2 })).toEqual({ b: 2 });
    expect(setPath({ a: 1 }, "/", null)).toEqual({});
    expect(setPath({ a: 1 }, "/", [1])).toEqual({});
  });
});

describe("bindings", () => {
  const dataModel = { kpis: { revenue: 0, label: "Revenue" }, metric: "units" };

  test("resolveBound returns literals as they are, bound data, or PENDING", () => {
    expect(resolveBound("plain", dataModel)).toBe("plain");
    expect(resolveBound({ "@path": "/kpis/revenue" }, dataModel)).toBe(0);
    expect(resolveBound({ "@path": "/kpis/missing" }, dataModel)).toBe(PENDING);
  });

  test("resolveProps splits resolved and pending props and skips the envelope", () => {
    const result = resolveProps(
      { id: "k", component: "Kpi", label: { "@path": "/kpis/label" }, value: { "@path": "/kpis/revenue" }, change: { "@path": "/kpis/change" }, format: "inr" },
      dataModel,
    );
    expect(result).toEqual({ resolved: { label: "Revenue", value: 0, format: "inr" }, pending: ["change"] });
  });

  test("a bound null is data, not pending", () => {
    expect(resolveBound({ "@path": "/v" }, { v: null })).toBeNull();
  });

  test("resolveContext resolves bound action context, unresolved becomes null", () => {
    expect(resolveContext({ metric: { "@path": "/metric" }, fixed: 1, gone: { "@path": "/nope" } }, dataModel)).toEqual({
      metric: "units",
      fixed: 1,
      gone: null,
    });
    expect(resolveContext(undefined, dataModel)).toEqual({});
  });
});

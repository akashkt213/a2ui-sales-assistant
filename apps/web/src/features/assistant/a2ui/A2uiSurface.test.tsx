import { StrictMode, type ReactNode } from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { CATALOG_ID, applyMessage, parseMessage, type A2uiAction, type A2uiError, type Surface, type Surfaces } from "@brightleaf/a2ui";
import { renderWithRouter } from "@/test-utils";
import { A2uiSurface, FALLBACK_TEXT } from "./A2uiSurface";
import { catalogViews } from "./catalog";

function build(components: object[], data: Record<string, unknown> = {}, catalogId: string | undefined = CATALOG_ID): Surface {
  let surfaces: Surfaces = {};
  const msgs = [
    { version: "1.0", createSurface: { surfaceId: "s1", ...(catalogId ? { catalogId } : {}) } },
    { version: "1.0", updateComponents: { surfaceId: "s1", components } },
    ...Object.entries(data).map(([path, value]) => ({ version: "1.0", updateDataModel: { surfaceId: "s1", path, value } })),
  ];
  for (const raw of msgs) {
    const parsed = parseMessage(raw);
    if (!parsed.ok) throw new Error(parsed.error);
    surfaces = applyMessage(surfaces, parsed.message).surfaces;
  }
  return surfaces.s1!;
}

let warnings: unknown[][];
beforeEach(() => {
  warnings = [];
  vi.spyOn(console, "warn").mockImplementation((...args) => void warnings.push(args));
});
afterEach(() => vi.restoreAllMocks());

function mount(surface: Surface, opts: { streaming?: boolean; busy?: boolean } = {}) {
  const errors: A2uiError[] = [];
  const actions: A2uiAction[] = [];
  const ui = (s: Surface, streaming: boolean): ReactNode => (
    <StrictMode>
      <A2uiSurface surface={s} streaming={streaming} busy={opts.busy} onAction={(a) => actions.push(a)} onError={(e) => errors.push(e)} />
    </StrictMode>
  );
  const view = renderWithRouter(ui(surface, opts.streaming ?? false));
  return { ...view, errors, actions, update: (s: Surface, streaming = opts.streaming ?? false) => view.rerender(ui(s, streaming)) };
}

const col = (...children: string[]) => ({ id: "root", component: "Column", children });
const text = (id: string, t: string) => ({ id, component: "Text", text: t });
const kpi = (id: string, value: unknown) => ({ id, component: "Kpi", label: "Revenue", value, format: "inr" });

test("draws nothing until root exists", () => {
  const { container } = mount(build([text("a", "orphan")]), { streaming: true });
  expect(container.textContent).toBe("");
});

describe("a child that hasn't been sent", () => {
  test("is a skeleton while streaming", () => {
    mount(build([col("a", "later"), text("a", "hi")]), { streaming: true });
    expect(screen.getByText("hi")).toBeTruthy();
    expect(screen.getByTestId("a2ui-skeleton").dataset.type).toBe("pending");
  });

  test("is the fallback once the answer has finished", () => {
    mount(build([col("a", "later"), text("a", "hi")]), { streaming: false });
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(warnings.some((w) => String(w[1]).includes("never sent"))).toBe(true);
  });
});

test("a type that isn't in the catalog shows the fallback, the rest renders", () => {
  mount(build([col("a", "x"), text("a", "hi"), { id: "x", component: "Sparkle" }]));
  expect(screen.getByText("hi")).toBeTruthy();
  expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
});

describe("bound data that's missing", () => {
  test("is a skeleton sized by type while streaming", () => {
    mount(build([col("k"), kpi("k", { "@path": "/rev" })]), { streaming: true });
    const skeleton = screen.getByTestId("a2ui-skeleton");
    expect(skeleton.dataset.type).toBe("Kpi");
    expect(skeleton.className).toContain("h-24");
  });

  test("resolves in place when the data arrives", () => {
    const surface = build([col("k"), kpi("k", { "@path": "/rev" })]);
    const m = mount(surface, { streaming: true });
    m.update(build([col("k"), kpi("k", { "@path": "/rev" })], { "/rev": 50_000_000 }));
    expect(screen.getAllByText("₹5 Cr").length).toBeGreaterThan(0);
  });

  test("a missing optional prop renders without it after streaming", () => {
    mount(build([col("k"), { ...kpi("k", 1840), change: { "@path": "/change" } }]));
    expect(screen.getAllByText("₹1,840").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("kpi-change")).toBeNull();
  });

  test("a missing required prop shows No data. after streaming", () => {
    const m = mount(build([col("k"), kpi("k", { "@path": "/rev" })]));
    expect(screen.getByText("No data.")).toBeTruthy();
    expect(m.errors).toEqual([]);
  });
});

describe("props that fail the schema", () => {
  test("show the fallback and report VALIDATION_FAILED", () => {
    const m = mount(build([col("a", "k"), text("a", "hi"), kpi("k", "lots")]));
    expect(screen.getByText("hi")).toBeTruthy();
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(m.errors).toHaveLength(1);
    expect(m.errors[0]).toMatchObject({ code: "VALIDATION_FAILED", surfaceId: "s1", path: "/components/k" });
  });

  test("including bound data of the wrong type", () => {
    const m = mount(build([col("k"), kpi("k", { "@path": "/rev" })], { "/rev": "a lot" }));
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(m.errors[0]?.code).toBe("VALIDATION_FAILED");
  });

  test("including props the catalog doesn't define", () => {
    const m = mount(build([col("t"), { ...text("t", "hi"), colour: "red" }]));
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
    expect(m.errors[0]?.code).toBe("VALIDATION_FAILED");
  });

  test("including links outside the allow-list", () => {
    mount(build([col("l"), { id: "l", component: "Link", label: "Evil", to: "https://evil.example" }]));
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
  });
});

describe("a component that throws while rendering", () => {
  test("a throwing view is contained to its node; new data resets the boundary", () => {
    const original = catalogViews.Text;
    catalogViews.Text = (args) => {
      if (args.props.text === "boom") throw new Error("boom");
      return original(args);
    };
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const layout = [col("a", "b"), text("a", "hi"), { id: "b", component: "Text", text: { "@path": "/t" } }];
      const m = mount(build(layout, { "/t": "boom" }));
      expect(screen.getByText("hi")).toBeTruthy();
      expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
      m.update(build(layout, { "/t": "fine" }));
      expect(screen.getByText("fine")).toBeTruthy();
      expect(screen.queryByText(FALLBACK_TEXT)).toBeNull();
    } finally {
      catalogViews.Text = original;
    }
  });

  test("so is a failure while reading the node's data", () => {
    const throwing = { "/rows": [{ get a() { throw new Error("boom"); } }] };
    const layout = [col("a", "t"), text("a", "hi"), { id: "t", component: "Table", columns: [{ key: "a", label: "A" }], rows: { "@path": "/rows" } }];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = mount(build(layout, throwing));
    expect(screen.getByText("hi")).toBeTruthy();
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
    m.update(build(layout, { "/rows": [{ a: "fine" }] }));
    expect(screen.getByText("fine")).toBeTruthy();
    expect(screen.queryByText(FALLBACK_TEXT)).toBeNull();
  });
});

describe("loops", () => {
  test("a node in its own path shows the fallback without hanging", () => {
    mount(build([col("t", "a"), text("t", "hi"), { id: "a", component: "Card", child: "b" }, { id: "b", component: "Card", child: "a" }]));
    expect(screen.getByText("hi")).toBeTruthy();
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
  });

  test("a self-reference shows the fallback", () => {
    mount(build([{ id: "root", component: "Column", children: ["root"] }]));
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
  });

  test("depth over 24 shows the fallback", () => {
    const cards = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, component: "Card", child: `c${i + 1}` }));
    mount(build([{ id: "root", component: "Column", children: ["c0"] }, ...cards, text("c30", "deep")]));
    expect(screen.queryByText("deep")).toBeNull();
    expect(screen.getByText(FALLBACK_TEXT)).toBeTruthy();
  });
});

test("an unknown or missing catalog id shows the fallback and reports CATALOG_NOT_FOUND", () => {
  const errors: A2uiError[] = [];
  renderWithRouter(<A2uiSurface surface={build([text("root", "hi")], {}, "https://other.example/catalog")} streaming={false} onAction={() => {}} onError={(e) => errors.push(e)} />);
  expect(screen.queryByText("hi")).toBeNull();
  expect(errors[0]?.code).toBe("CATALOG_NOT_FOUND");
});

describe("actions", () => {
  const button = {
    id: "go",
    component: "Button",
    label: "By units",
    action: { event: { name: "breakdown.metric", context: { metric: { "@path": "/metric" }, fixed: 1, gone: { "@path": "/nope" } } } },
  };

  test("resolve bound context before reaching the handler", async () => {
    const m = mount(build([col("go"), button], { "/metric": "units" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "By units" })));
    expect(m.actions).toHaveLength(1);
    expect(m.actions[0]).toMatchObject({
      name: "breakdown.metric",
      surfaceId: "s1",
      sourceComponentId: "go",
      context: { metric: "units", fixed: 1, gone: null },
    });
    expect(new Date(m.actions[0]!.timestamp).toString()).not.toBe("Invalid Date");
  });

  test("buttons and chips are disabled while busy", () => {
    mount(build([col("go", "chips"), button, { id: "chips", component: "Chips", options: [{ label: "Ask", action: { event: { name: "ask" } } }] }]), { busy: true });
    for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  test("chips with selected are a choice with the chosen one pressed", () => {
    mount(
      build([
        col("metric"),
        {
          id: "metric",
          component: "Chips",
          selected: "units",
          options: [
            { label: "By revenue", value: "revenue", action: { event: { name: "breakdown.metric", context: { metric: "revenue" } } } },
            { label: "By units", value: "units", action: { event: { name: "breakdown.metric", context: { metric: "units" } } } },
          ],
        },
      ]),
    );
    expect(screen.getByRole("button", { name: "By units" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "By revenue" }).getAttribute("aria-pressed")).toBe("false");
  });
});

describe("catalog views", () => {
  test("Table formats numbers by column and shows null as a dash", () => {
    mount(
      build([
        col("t"),
        {
          id: "t",
          component: "Table",
          columns: [{ key: "name", label: "Category" }, { key: "revenue", label: "Revenue", format: "inr" }, { key: "share", label: "Share", format: "percent" }],
          rows: [{ name: "Electronics", revenue: 18_600_000, share: 37.2 }, { name: "Toys", revenue: null, share: null }],
        },
      ]),
    );
    const rows = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(rows).toEqual([["Electronics", "₹1.86 Cr", "37.2%"], ["Toys", "—", "—"]]);
  });

  test("empty lists show No data.", () => {
    mount(build([col("t", "kv"), { id: "t", component: "Table", columns: [{ key: "a", label: "A" }], rows: [] }, { id: "kv", component: "KeyValue", items: [] }]));
    expect(screen.getAllByText("No data.")).toHaveLength(2);
  });

  test("Link goes to an allow-listed route", () => {
    mount(build([col("l"), { id: "l", component: "Link", label: "Open products", to: "/products" }]));
    expect(screen.getByRole("link", { name: /Open products/ }).getAttribute("href")).toBe("/products");
  });

  test("Text variants and Card titles", () => {
    mount(build([col("c"), { id: "c", component: "Card", title: "Monthly sales", subtitle: "Jul–Dec", child: "t" }, { id: "t", component: "Text", text: "Nov peaked", variant: "caption" }]));
    expect(screen.getByText("Monthly sales")).toBeTruthy();
    expect(screen.getByText("Nov peaked").dataset.variant).toBe("caption");
  });
});

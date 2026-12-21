// Sample messages shared by the protocol tests and the web_core conformance
// test, so both judge exactly the same inputs.
const V = "1.0";
const CATALOG = "https://brightleaf.example/a2ui/catalogs/sales/v1/catalog.json";

export const validAgentMessages: Record<string, unknown> = {
  createSurface: { version: V, createSurface: { surfaceId: "s1", catalogId: CATALOG } },
  createSurfaceNoCatalog: { version: V, createSurface: { surfaceId: "s1" } },
  createSurfaceInline: {
    version: V,
    createSurface: {
      surfaceId: "s1",
      catalogId: CATALOG,
      components: [{ id: "root", component: "Text", text: "Hello" }],
      dataModel: { kpis: { revenue: 50000000 } },
    },
  },
  updateComponents: {
    version: V,
    updateComponents: {
      surfaceId: "s1",
      components: [
        { id: "root", component: "Column", children: ["revenue", "chart_card"], gap: "lg" },
        { id: "revenue", component: "Kpi", label: "Revenue", value: { "@path": "/kpis/revenue" }, format: "inr" },
        { id: "chart_card", component: "Card", title: "Monthly sales", child: "chart" },
        {
          id: "by_units",
          component: "Button",
          label: "By units",
          action: { event: { name: "breakdown.metric", context: { metric: "units", current: { "@path": "/metric" } } } },
        },
      ],
    },
  },
  updateDataModel: { version: V, updateDataModel: { surfaceId: "s1", path: "/kpis/revenue", value: 50000000 } },
  updateDataModelRoot: { version: V, updateDataModel: { surfaceId: "s1", value: { kpis: {} } } },
  updateDataModelRemove: { version: V, updateDataModel: { surfaceId: "s1", path: "/kpis/revenue", value: null } },
  updateDataModelEscaped: { version: V, updateDataModel: { surfaceId: "s1", path: "/a~1b/c~0d", value: 1 } },
  deleteSurface: { version: V, deleteSurface: { surfaceId: "s1" } },
};

export const invalidAgentMessages: Record<string, unknown> = {
  wrongVersion: { version: "0.9", createSurface: { surfaceId: "s1", catalogId: CATALOG } },
  missingVersion: { createSurface: { surfaceId: "s1", catalogId: CATALOG } },
  twoEnvelopes: {
    version: V,
    createSurface: { surfaceId: "s1", catalogId: CATALOG },
    deleteSurface: { surfaceId: "s1" },
  },
  noEnvelope: { version: V },
  unknownEnvelope: { version: V, beginRendering: { surfaceId: "s1" } },
  hyphenatedId: {
    version: V,
    updateComponents: { surfaceId: "s1", components: [{ id: "chart-card", component: "Card", child: "x" }] },
  },
  hyphenatedChild: {
    version: V,
    updateComponents: { surfaceId: "s1", components: [{ id: "root", component: "Column", children: ["chart-card"] }] },
  },
  componentWithoutType: { version: V, updateComponents: { surfaceId: "s1", components: [{ id: "root" }] } },
  componentWithoutId: { version: V, updateComponents: { surfaceId: "s1", components: [{ component: "Text" }] } },
  emptyComponents: { version: V, updateComponents: { surfaceId: "s1", components: [] } },
  missingSurfaceId: { version: V, createSurface: { catalogId: CATALOG } },
  missingValue: { version: V, updateDataModel: { surfaceId: "s1", path: "/kpis/revenue" } },
  badPointer: { version: V, updateDataModel: { surfaceId: "s1", path: "kpis/revenue", value: 1 } },
  badEscape: { version: V, updateDataModel: { surfaceId: "s1", path: "/a~2", value: 1 } },
  extraField: { version: V, deleteSurface: { surfaceId: "s1", force: true } },
};

export const validClientMessages: Record<string, unknown> = {
  action: {
    version: V,
    action: {
      name: "breakdown.metric",
      surfaceId: "s1",
      sourceComponentId: "by_units",
      timestamp: "2026-12-21T09:30:00.000Z",
      context: { metric: "units" },
    },
  },
  error: {
    version: V,
    error: { code: "VALIDATION_FAILED", message: "Kpi 'revenue': value must be a number", surfaceId: "s1", path: "/components/1/value" },
  },
};

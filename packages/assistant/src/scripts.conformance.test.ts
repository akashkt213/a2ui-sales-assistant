// The local agent stands in for a real model, so its output must be exactly
// what a model would be held to: valid on the wire by our schemas and by the
// official ones, valid per component against the catalog, and complete once
// every message has landed (nothing left pending).
import { AgentToRendererMessageSchema } from "@a2ui/web_core/v1_0";
import {
  applyMessage,
  catalogSchemas,
  isCatalogComponent,
  parseMessage,
  resolveProps,
  wireSchema,
  type A2uiAction,
  type Surfaces,
} from "@brightleaf/a2ui";
import { brightleafSnapshot, emptySnapshot, normalizeSnapshot, type SalesSnapshot } from "@brightleaf/fixtures";
import { answerAction, answerQuestion, type Step } from "./scripts.ts";

const snapshot = normalizeSnapshot(brightleafSnapshot);
const ids = () => {
  let n = 0;
  return () => `answer_${++n}`;
};
const noHistory: SalesSnapshot = { ...snapshot, months: [], categories: snapshot.categories.map((c) => ({ ...c, monthly: [] })) };

const QUESTIONS = [
  "How much did we sell?",
  "Show my top products",
  "How are we doing?",
  "How did electronics do this quarter?",
  "How did my shoes do?",
  "Break down sales by category",
  "hello",
];

const cases: [string, Step[]][] = [
  ...QUESTIONS.map((q) => [q, answerQuestion(q, snapshot, ids())] as [string, Step[]]),
  ["empty dataset", answerQuestion("How much did we sell?", emptySnapshot, ids())],
  ["no history", answerQuestion("How are we doing?", noHistory, ids())],
];

const metricAction = (metric: string): A2uiAction => ({
  name: "breakdown.metric",
  surfaceId: "answer_1",
  sourceComponentId: "metric",
  timestamp: "2026-12-21T10:00:00.000Z",
  context: { metric },
});

const wire = (steps: Step[]) => steps.flatMap((s) => (s.event.type === "a2ui" ? [s.event.message] : []));

describe.each(cases)("%s", (_, steps) => {
  test("every message passes our parser and web_core's official schema", () => {
    for (const raw of wire(steps)) {
      expect(parseMessage(raw)).toMatchObject({ ok: true });
      const official = AgentToRendererMessageSchema.safeParse(raw);
      expect(official.success, JSON.stringify(official.error?.issues)).toBe(true);
    }
  });

  test("every component passes its catalog wire schema", () => {
    for (const raw of wire(steps)) {
      const body = (raw as { updateComponents?: { components: { id: string; component: string }[] } }).updateComponents;
      for (const c of body?.components ?? []) {
        expect(isCatalogComponent(c.component), c.component).toBe(true);
        const result = wireSchema(c.component as never).safeParse(c);
        expect(result.success, `${c.id}: ${JSON.stringify(result.error?.issues)}`).toBe(true);
      }
    }
  });

  test("once applied, every component resolves to valid props with nothing pending", () => {
    let surfaces: Surfaces = {};
    for (const raw of wire(steps)) {
      const parsed = parseMessage(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      surfaces = applyMessage(surfaces, parsed.message).surfaces;
    }
    const [surface] = Object.values(surfaces);
    expect(surface).toBeDefined();
    expect(surface!.components.root).toBeDefined();
    for (const c of Object.values(surface!.components)) {
      const { resolved, pending } = resolveProps(c, surface!.data);
      expect(pending, `${c.id} has pending props`).toEqual([]);
      const result = catalogSchemas[c.component as keyof typeof catalogSchemas].safeParse(resolved);
      expect(result.success, `${c.id}: ${JSON.stringify(result.error?.issues)}`).toBe(true);
    }
  });
});

test("toggling the breakdown keeps the surface valid", () => {
  let surfaces: Surfaces = {};
  const apply = (steps: Step[]) => {
    for (const raw of wire(steps)) {
      expect(AgentToRendererMessageSchema.safeParse(raw).success).toBe(true);
      const parsed = parseMessage(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      surfaces = applyMessage(surfaces, parsed.message).surfaces;
    }
  };
  apply(answerQuestion("Break down sales by category", snapshot, ids()));
  apply(answerAction(metricAction("units"), snapshot, ids()));
  const surface = surfaces.answer_1!;
  const donut = Object.values(surface.components).find((c) => c.component === "Donut")!;
  const { resolved, pending } = resolveProps(donut, surface.data);
  expect(pending).toEqual([]);
  expect(catalogSchemas.Donut.safeParse(resolved).success).toBe(true);
  expect(surface.data).toMatchObject({ metric: "units", donut: { format: "number" } });
  expect(Object.keys(surfaces)).toEqual(["answer_1"]);
});

# Prompt: set up the A2UI Sales Assistant as its own project

You are setting up a new, standalone project for an **A2UI-based sales assistant** for a small retail store chain. The user asks questions about their sales: revenue, orders, product categories, stores and best sellers. Each answer streams in as a short lead sentence followed by **A2UI surfaces**: KPI tiles, charts, tables and chips, drawn only from a fixed component catalog.

The project uses **A2UI v1.0**, the current spec: https://a2ui.org/specification/v1.0-a2ui/. The A2UI mechanics already exist in another app, written against v0.8 for a different domain. Your job is to **set up the new project, bring those mechanics up to v1.0, and build the answers on the retail dummy data described below**. This task does not build the end-to-end product.

## Scope of this task

**Do:**
1. Run a short **renderer trial** first (phase 1): can the official `@a2ui/web_core` and `@a2ui/react` packages do the job, or do we keep our own renderer?
2. Set up a pnpm monorepo with a frontend app, a backend app and shared packages.
3. Port the A2UI features described below, on v1.0, so the frontend runs fully on fixture data.
4. Add the shadcn/ui components the UI needs, and write the custom components that shadcn doesn't provide.
5. Set up the backend: an Express server skeleton, the fixture data, and the interfaces a future agent will implement.

**Do not** (these come later, in separate tasks):
- Integrate any LLM, choose a provider, or add any LLM SDK.
- Wire a real streaming transport from frontend to backend. The frontend keeps using the in-browser local agent.
- Call any real API, or add auth.
- Implement the v1.0 function-call messages (`callRendererFunction`, `callAgentFunction` and their responses) or `sendDataModel`.

Work in the phases at the end. After each phase, stop and give a short report: every file created or changed with one line on why, the commands to run, and the test results. Then wait for my go-ahead before starting the next phase.

**Reference source (read-only, if present on this machine):** `/home/akash/dtp-eilify-enterprise-ui/apps/enterprise/src/features/assistant/`, with styles in `apps/enterprise/src/styles/assistant.css` and charts in `apps/enterprise/src/features/dashboard/{viz.tsx,kit.tsx,format.ts}`.

That code uses **A2UI v0.8** and answers questions about an *asset portfolio*.
- Port its **behaviour only**: how it renders while streaming, its fallbacks, the conversation reducer, the transport seam and the streaming style of the answers.
- Use the **v1.0 wire format** from this prompt, not its v0.8 shapes.
- **Carry over nothing from that domain or product**: no assets, invoices, locations, service jobs or coverage, no "Eilify" naming, and no imports from that app (`@/features/dashboard/...`, `@eilify/ui/...`, `@/lib/id`).

If the path isn't there, this spec is enough to build from.

---

## Stack

- **Monorepo:** pnpm workspaces and TypeScript ~5.9 in strict mode.
  - `apps/web`: the frontend.
  - `apps/server`: the backend.
  - `packages/a2ui`: the A2UI v1.0 protocol (zod schemas, types and the agent event schemas), shared by both apps. With path B, the pure surface model lives here too.
  - `packages/fixtures`: the retail dummy data, shared by both apps.
- **Frontend:** React 19, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui (Radix), TanStack Router, TanStack Query, zod v4, recharts 3, lucide-react, and `motion` for small animations.
- **Official A2UI packages (trial):** `@a2ui/web_core` and `@a2ui/react`. Both are Apache-2.0 and still 0.x, and they change quickly: around 0.15 in Nov 2026, and react 0.17.x / web_core 0.18.x on GitHub `main` in Dec 2026. Install them with **exact pinned versions** and no `^`, and write down the versions you pinned.
- **Backend:** Node and TypeScript with **Express 5**, `cors`, `@types/express` and zod, run in development with `tsx watch`. ESM throughout.
- **Tests:** Vitest. The web app uses @testing-library/react with jsdom; the server uses `supertest`. On Node 26, run Vitest with `NODE_OPTIONS=--no-experimental-webstorage` (Node's experimental localStorage breaks jsdom). Bake this into the test scripts.
- **Lint:** ESLint 9 flat config with the react-hooks plugin.
- **Number style:** Indian, using the `en-IN` locale and ₹ with lakh/crore (₹1,840 / ₹1.84 L / ₹5 Cr).

---

## A2UI v1.0: what this project uses

### 1. Wire format: `packages/a2ui/src/protocol.ts`
Every message is one JSON object with `"version": "1.0"` and exactly one envelope key.

**Agent → client**
```jsonc
{ "version": "1.0", "createSurface":    { "surfaceId": "s1", "catalogId": "<our catalog id>" } }
{ "version": "1.0", "updateComponents": { "surfaceId": "s1", "components": [
    { "id": "root",    "component": "Column", "children": ["revenue", "chart_card"], "gap": "lg" },
    { "id": "revenue", "component": "Kpi", "label": "Revenue", "value": { "@path": "/kpis/revenue" }, "format": "inr" }
] } }
{ "version": "1.0", "updateDataModel":  { "surfaceId": "s1", "path": "/kpis/revenue", "value": 50000000 } }
{ "version": "1.0", "deleteSurface":    { "surfaceId": "s1" } }
```
- `createSurface` comes first for each surface. It may also carry `components` and `dataModel` inline. An update for a surface that hasn't been created is dropped, with a warning in development.
- **Components are flat**: `{ id, component: "<Type>", ...props }`. Ids are identifiers made of letters, digits and underscores (`chart_card`, never `chart-card`). Exactly one component has the id **`"root"`**, and nothing is drawn until it exists. A later component with the same id replaces the earlier one in full.
- **Children**: `children: ["a", "b"]` (a plain array of ids) or `child: "id"`. A list template, `children: { path: "/rows", componentId: "row_tpl" }`, is in the spec, but **this project doesn't use templates yet**.
- **Data**: `updateDataModel { path?, value }` uses plain JSON. `path` is a JSON Pointer and defaults to `/`. `value` replaces whatever is at the path, and `value: null` removes the key. Within a surface, the layout may arrive before its data, and a parent before its children.
- **Binding**: a prop is a plain JSON literal, or `{ "@path": "/json/pointer" }`. A bound prop with no data yet is *pending*.
- **Client → agent**: the `action` message is `{ name, surfaceId, sourceComponentId, timestamp, context, userMessage? }`. On a component, the action is written as `action: { event: { name, context?, userMessage? } }`, where `context` values may be bound and are resolved before sending. The `error` message is `{ code, message, surfaceId }`, with codes such as `VALIDATION_FAILED`, `CATALOG_NOT_FOUND`, `UNALLOWED_PARENT` and `UNALLOWED_CHILD`. For now, send errors to a single `onError` handler that logs in development; they are not sent to the agent yet.
- `parseMessage(raw)` accepts an object or a JSON string and returns `{ ok: true, message } | { ok: false, error }`. Invalid messages are dropped, never rendered. Function-call messages are recognised and ignored for now, with a warning in development.

### 2. Our catalog: `apps/web/src/features/assistant/a2ui/catalog.*`
A **custom catalog** with id `https://brightleaf.example/a2ui/catalogs/sales/v1/catalog.json`. The id only has to be a unique string; it doesn't have to resolve. The agent may use these components and nothing else. Each one has a zod props schema, checked after bindings are resolved. Formats are `"number" | "inr" | "percent"`.

| Type | Props |
|---|---|
| Column | `children`, `gap?: sm\|md\|lg` |
| Row | `children`, `gap?`, `minWidth?` (rem; an auto-fit grid that wraps) |
| Card | `title?`, `subtitle?`, `child` |
| Text | `text` (string or number), `variant?: heading\|body\|caption` |
| Divider | none |
| Kpi | `label`, `value: number\|null`, `format?`, `change?`, `goodWhen?: up\|down`, `note?`, `trend?: {label,value}[]` |
| Donut | `items: {label,value}[]`, `totalLabel`, `format?` |
| Trend | `label`, `data: {label, ...series}[]`, `series: {key,label,ghost?}[]` (at least 1), `kind?: area\|line\|bar`, `format?` |
| RankBars | `label`, `items: {label,value,note?}[]`, `format?` |
| Gauge | `label`, `value: number\|null`, `tone?: good\|warn\|bad` |
| Table | `columns: {key,label,format?}[]` (at least 1), `rows: Record<string,unknown>[]` |
| KeyValue | `items: {label,value}[]` |
| Button | `label`, `action`, `variant?: primary\|borderless`; disabled while busy |
| Chips | `options: {label, value?, action}[]`, `selected?`; the selected chip shows as pressed with a check icon |
| Link | `label`, `to` (an allow-list of in-app routes only), `search?` |

- An empty list shows "No data.". In tables, numbers are formatted by column, and null shows "—".
- The **Link allow-list** is `/sales`, `/products`, `/stores` and `/reports`. Create a simple placeholder page for each one.
- **Also generate a `catalog.json`** from the zod schemas with zod v4's `z.toJSONSchema`. Give it the v1.0 catalog root keys: `$schema`, `$id` = `catalogId`, `protocolVersion: "1.0"`, `title`, `description`, `instructions` and `components`, where the instructions tell an agent when to use each component. A future LLM agent will be given this file. Add a test that the file matches the zod schemas.

### 3. Rendering behaviour (required on both paths below)
For each node in a surface:
- **Not sent yet**: a skeleton while the answer streams, or the fallback card once it has finished.
- **Type not in the catalog**: the fallback card.
- **Bound data missing**: a skeleton while streaming. After streaming ends, it renders without the missing optional props, and shows "No data." if a required prop is missing.
- **Props fail the schema**: the fallback card, and an `error` with `VALIDATION_FAILED` goes to `onError`.
- **Render throws**: a per-node error boundary shows the fallback, and the rest of the answer stays. The boundary resets when the surface's data changes.
- **Loops**: a node id repeated in its own path, or a depth over 24, shows the fallback.

The user only ever sees "This part of the answer can't be shown here."; the details go to `console.warn("[a2ui] …")` in development. Skeleton heights by type: Text h-5, Kpi h-24, Donut h-44, Trend h-56, RankBars, Table and Gauge h-32, Chips and Button h-8, anything else h-12.

### 4. Two ways to build it; the trial picks one
- **Path A, official packages.** `@a2ui/web_core` handles validation and surface state (`MessageProcessor`, `SurfaceModel`, `DataModel`, `Catalog`). `@a2ui/react` draws surfaces (`A2uiSurface`), and catalog components are written with `createComponentImplementation(schema, ({ props, buildChild }) => …)`. Wherever the packages lack a behaviour from section 3, a **thin wrapper of our own** adds it.
- **Path B, our own renderer on v1.0.** `packages/a2ui/src/surface.ts` holds pure, immutable functions: `applyMessage`, `getPath`/`setPath` (JSON Pointer, with `~1`/`~0` escapes; a numeric key creates an array), `resolveBound` (returns the data, else `PENDING`), `resolveProps` (returns `{ resolved, pending[] }`) and `isReady` (true once `root` exists). `apps/web/.../a2ui/A2uiSurface.tsx` then implements section 3 directly, with a context, `renderChild`, an `emit` that resolves bound action context, and a `NodeBoundary` error boundary.

On either path, the catalog's components, their props, the wire format and everything from section 5 onward stay the same.

---

## Conversation, transport and agent

### 5. Conversation state: `apps/web/src/features/assistant/useAssistant.ts`
A reducer plus a hook:
- `Turn = { id, question, text, surfaceIds[], status: streaming|done|stopped|error, error? }`.
- A typed question creates its turn straight away (eager). A pressed button or chip creates a turn **only if** the agent answers with text or a **`createSurface`**. If the answer only updates an existing surface (a toggle), that surface changes in place and no new turn appears.
- A `createSurface` attaches the surface to the current run's turn.
- A new question stops the run still in progress, and marks its turn `stopped`. Late events from a replaced or stopped run are ignored, by checking the turnId.
- `deleteSurface` removes the surface id from every turn.
- An action that fails still creates a turn, so the error is shown.
- The hook returns `{ turns, surfaces, busy, runningTurnId, ask, act, stop, reset }` and aborts the run on unmount. Every `a2ui` event goes through `parseMessage`.
- With path A, the reducer still owns the turns, while surface state lives in web_core's models. Keep the two in step through the processor's listener, and keep the ownership rules above.

### 6. Transport: `apps/web/src/features/assistant/transport/`
- `types.ts` is **the swap point** between the mock agent and a real one. Put the types and zod schemas in `packages/a2ui`, so the server shares them:
  ```ts
  type AgentInput = { kind: "text"; text: string } | { kind: "action"; action: A2uiAction };
  type AgentEvent = { type: "text"; delta: string } | { type: "a2ui"; message: unknown };
  interface AgentTransport { send(input: AgentInput, signal: AbortSignal): AsyncIterable<AgentEvent> }
  ```
- `localAgent.ts`: `createLocalAgent({ load, speed = 1 })` runs in the browser. It loads the sales data, picks the answer steps, waits 250 ms before the first word of a text answer, then yields each step after its `delay × speed`. Waits can be cancelled with the abort signal, and `speed = 0` is used in tests.

---

## The retail domain

### 7. Data: `packages/fixtures` and `apps/web/src/features/assistant/data/`

**Type `SalesSnapshot`** covers the last 6 months:
```ts
type SalesSnapshot = {
  company: { id: number; name: string };
  figures: {
    orders: number;
    units: number;
    new_customers_30d: number;
    return_rate_pct: number;    // returns ÷ revenue × 100
    target_pct: number;         // this month's revenue target reached
  };
  revenue: { value: number; orders: number };
  categories: { name: string; units: number; revenue: number; monthly: number[] }[];  // monthly: 6 values, oldest first
  months: { month: string; label: string; revenue: number; returns: number; orders: number }[];  // oldest first
  stores: { name: string; city: string | null; orders: number; revenue: number; return_rate_pct: number }[];
  topProducts: { id: number; name: string; category: string; units: number; revenue: number }[];  // by revenue, desc
};
```
- `SalesLoader = () => Promise<SalesSnapshot>`. **For now the only loader returns the fixture.** Keep a `SalesUnavailable` error whose message is shown to the user ("I couldn't read your sales data just now. Please try again in a moment.").
- Write a pure normaliser that drops empty categories and stores and sorts top products. It's tested on its own, and a real API adapter will reuse it later.

**Fixture: "Brightleaf Stores"** (use these figures exactly):

| Category | Units | Revenue |
|---|---|---|
| Electronics | 1,240 | ₹1.86 Cr |
| Apparel | 4,820 | ₹96 L |
| Home & kitchen | 2,310 | ₹74 L |
| Groceries | 9,650 | ₹58 L |
| Beauty & personal care | 3,140 | ₹41 L |
| Sports & outdoors | 870 | ₹33 L |
| Books & stationery | 1,960 | ₹12 L |
| **Total** | **23,990** | **₹5 Cr** |

| Month (2026) | Revenue | Returns | Orders |
|---|---|---|---|
| Jul | ₹72 L | ₹3.1 L | 7,850 |
| Aug | ₹68 L | ₹2.9 L | 7,420 |
| Sep | ₹79 L | ₹3.6 L | 8,610 |
| Oct | ₹94 L | ₹4.4 L | 9,980 |
| Nov | ₹1.12 Cr | ₹6.2 L | 11,940 |
| Dec | ₹75 L | ₹3.8 L | 8,200 |

| Store | City | Orders | Revenue | Return rate |
|---|---|---|---|---|
| Koramangala | Bengaluru | 11,200 | ₹1.12 Cr | 4.2% |
| Bandra | Mumbai | 10,400 | ₹1.04 Cr | 5.1% |
| Online store | — (null) | 10,400 | ₹86 L | 6.8% |
| Indiranagar | Bengaluru | 9,300 | ₹86 L | 4.6% |
| Koregaon Park | Pune | 7,100 | ₹63 L | 3.9% |
| Banjara Hills | Hyderabad | 5,600 | ₹49 L | 4.4% |

Top products:
1. Aurora 55" 4K Smart TV: Electronics, 64 units, ₹38.4 L
2. Pulse X2 wireless earbuds: Electronics, 520 units, ₹20.8 L
3. Brightleaf cotton kurta set: Apparel, 1,150 units, ₹14.9 L
4. Steelcraft 5-piece cookware set: Home & kitchen, 410 units, ₹12.3 L
5. Trailblazer running shoes: Sports & outdoors, 380 units, ₹11.4 L

Other figures:
- 54,000 orders in total, 1,284 new customers in the last 30 days, a return rate of 4.8% (₹24 L of ₹5 Cr), and 87% of this month's target reached.
- **`categories[].monthly`**: you choose the per-month split, but each category's 6 values must add up to its revenue, and each month's categories must add up to that month's revenue. Electronics, Apparel and Home & kitchen should peak in Oct and Nov (the festive season).
- Add a fixture test that checks these invariants: categories, months and stores each total ₹5 Cr; months and stores each total 54,000 orders; and the category units total 23,990.

### 8. Mock agent answers: `apps/web/src/features/assistant/agent/scripts.ts`
Rule-based intent matching over the `SalesSnapshot`, emitting **v1.0** messages in realistic streaming order:
1. Lead text in chunks of 3 words at 45 ms each.
2. `createSurface` with our `catalogId`.
3. `updateComponents` with the layout, including `root`.
4. `updateDataModel`, piece by piece.
5. Follow-up chips.

Everything that is data is bound (`{ "@path": … }`), so the layout shows as skeletons before the numbers arrive. Component ids are snake_case. Every answer must cope with an empty or small dataset.

**Intents**, matched in this order:
- **breakdown**: breakdown, break down, split, share, mix, by category, distribut.
- **performance**: how did/have/has/are/is…, perform, quarter, this month, trend, doing, growth, change. It also finds a category (`findCategory`: the full name, or the first word as a whole word, with plurals stemmed, so "electronics" and "kitchen" both match). If the question names something that isn't a category ("how did my shoes do"), that word becomes the `unknownTerm`, unless it's a generic word (sales, store, shop, business, everything…).
- **sales**: total, how much, sold, sell, revenue, how many, orders.
- **products**: product, best sell, top, show my, list, catalog.
- **help**: anything else.

**Answers:**
- **sales**:
  - Lead: "You took 54,000 orders worth ₹5 Cr across 7 categories. Electronics bring in the most."
  - A Row of KPIs: Revenue, Orders, Avg order value and Return rate (`goodWhen: down`), plus a Gauge for "Monthly target" (tone by %).
  - A Card with revenue by category as RankBars.
  - Chips: "Show my top products", "Break down sales by category", and a performance question about the largest category.
- **products**:
  - A "Sales by category" Table: category, units, revenue (inr) and share (percent).
  - A "Best sellers" Card with RankBars of the top products, each with its category as the note.
  - A Link "Open products" to `/products`.
- **performance**:
  - A Row of KPIs: Revenue (change vs the previous 3 months, with a sparkline), Returns (`goodWhen: down`, change, sparkline), and Avg order value (note "last three months").
  - A Card "Monthly sales" with a Trend chart of revenue vs returns. With a category, it shows that category's monthly revenue and the title says "· Electronics", for example.
  - A caption summary and follow-up chips.
  - An `unknownTerm` gets an "I don't track shoes separately, so here are all your sales" lead.
  - With no month history, the answer is a `noHistory` set of chips.
- **breakdown**:
  - Chips "By revenue / By units" with `selected`.
  - A Row (minWidth 18) holding a "By category" Donut and a "Revenue by store" RankBars, where each store's note is its city or "Online".
  - An insight caption.
  - Pressing a chip sends the action `breakdown.metric` with `{ metric }`. The agent answers **only with `updateDataModel` on that same surface** (the donut items, totalLabel, format and selected), so it changes in place with no new turn.
- **help**: chips listing what it can answer.
- **noSales**: an empty dataset gets a lead and a Link to `/sales`.

**`answerAction`:** `ask` with `context.question` re-asks the question, `breakdown.metric` toggles the breakdown view, and any other action gets help.

### 9. Page: `apps/web/src/features/assistant/AssistantPage.tsx` at route `/assistant`
- A page header "Sales assistant" with the description "Ask about your sales: what sold, where, and how it changed." A "New chat" button appears once there are turns.
- A welcome state with an avatar, "What would you like to know?", and 4 suggestion buttons: "How much did we sell?", "Show my top products", "How did electronics do this quarter?" and "Break down sales by category".
- The thread is a `role="log"` with `aria-live="polite"`. It auto-scrolls as the answer grows, unless the user has scrolled up (more than 240 px from the bottom).
- Each turn shows the user's bubble, then the bot avatar with a typing indicator (three dots, `role="status"`), and then the lead text and the ready surfaces. "Stopped." and error notes appear under the answer.
- The composer is a textarea: Enter sends, Shift+Enter adds a new line. The send button turns into Stop while busy.
- The page takes an optional `transport` prop for tests, and defaults to the local agent with the fixture loader.

### 10. Tests
- **Protocol:** parsing every v1.0 message, rejecting a wrong `version`, ids that aren't valid identifiers, and malformed components, and ignoring function-call messages.
- **Surface state:** create → components → data; a parent before its children; `value: null` removing a key; deleting a surface; updates to an unknown surface being dropped. On path B this tests `surface.ts`; on path A, the wrapper.
- **Rendering:** every behaviour in section 3, plus bound action context.
- **`localAgent`** with `speed: 0`: each intent's stream order and content, the in-place breakdown toggle, unknownTerm, the empty dataset, and abort.
- **`AssistantPage`:** suggestions, streaming a full answer, stop, new chat, and the error turn.
- **Data and catalog:** the normaliser, the fixture invariants, and `catalog.json` matching the zod schemas.

---

## UI components

### shadcn/ui: install with the CLI into `apps/web/src/components/ui`
`button`, `card`, `skeleton`, `textarea`, `badge`, `separator`, `table`, `toggle-group` (or `toggle`, for chips), `tooltip`, `scroll-area` and `chart` (the recharts wrapper, for colours and tooltips). Add others only if a component needs them, and say which.

### Custom components: write them, since shadcn has no equivalent
Put them in `apps/web/src/components/viz/` and `apps/web/src/components/chat/`, use CSS variables from the shadcn theme, and respect `prefers-reduced-motion` (no chart or count-up animation when it's set). These are plain React components. The catalog entries wrap them, so they don't depend on A2UI.
- **`format.ts`**: `inrShort` (₹1,840 / ₹1.84 L / ₹5 Cr) and `formatFigure(value, "number"|"currency"|"percent")`, with null or a non-finite value shown as "—".
- **`KpiTile`**: label, a count-up value, a change badge coloured by `goodWhen` (green when the change is good), a note, and an optional sparkline from `trend`.
- **`TrendChart`**: a recharts area, line or bar chart with multiple series. A `ghost` series is dashed and muted, the last point is labelled, and it takes an `ariaLabel`. Series draw in one after another.
- **`ShareDonut`**: a donut with the total and `totalLabel` in the centre, and a legend with each item's share in %.
- **`RankBars`**: horizontal ranked bars with value labels and optional notes, plus an `empty` state.
- **`Gauge`**: a 0–100 semicircle or ring with good/warn/bad tones.
- **Chat pieces**: `ChatBubble` (user/bot), `ChatAvatar`, `TypingIndicator`, `ChatComposer` (auto-growing textarea with Send and Stop), `SuggestionChip` and `ChoiceChip` (`aria-pressed`).
- **Layout**: `PageContainer` and `PageHeader` (title, description and actions).
- Assistant styles: `.a2ui-surface`, `.a2ui-card`, `.a2ui-text[data-variant]`, `.a2ui-table`, `.a2ui-kv`, `.a2ui-link`, `.a2ui-fallback`, `.a2ui-muted`, `.assistant-*` and `.chat-*`, in an `assistant.css` or as Tailwind classes on the components. With path A, any `--a2ui-*` CSS variables the packages read should map to the shadcn theme tokens.

Give every custom component a small test, or a story if you add Storybook (optional, so ask first).

---

## Backend setup (`apps/server`): Express skeleton only
- **Structure:** `src/app.ts` exports `createApp()` with no `listen`, so tests can import it; `src/index.ts` starts the server; `src/config.ts` reads `PORT` and `WEB_ORIGIN` through a zod-validated env.
- **Middleware:** `express.json()`, `cors({ origin: WEB_ORIGIN })`, a small `validate(schema)` middleware that answers 400 with the zod issues, a 404 handler, and one error-handling middleware that returns `{ error }`. In production it logs the error and hides the details. Rely on Express 5's own handling of errors from async handlers, with no wrapper.
- **Routes:**
  - `GET /health` returns `{ ok: true }`.
  - `GET /sales` returns the fixture `SalesSnapshot`.
  - `GET /catalog.json` serves the generated catalog.
  - `POST /assistant/stream` validates an `AgentInput` body with zod, then returns **501 Not Implemented**. Add a comment describing the planned SSE contract:
    - Headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache` and `Connection: keep-alive`, then `res.flushHeaders()`.
    - Each `AgentEvent` is written as `event: text` or `event: a2ui`, with one JSON object per `data:` line. A2UI messages are v1.0 envelopes. The stream ends with `event: done`.
    - `req.on("close")` triggers an `AbortController` that stops the agent.
    - A heartbeat comment line (`:\n\n`) is sent every 15 s.
- Under `src/agent/`, define **interfaces only, with no implementation and no SDKs**:
  - `ModelProvider`: a provider-agnostic way to stream a chat completion with tool calls.
  - Tool definitions with zod input schemas: `get_summary`, `get_monthly(months)`, `get_categories`, `list_stores` and `list_top_products(n)`.
  - `Agent`: `run(input, signal) → AsyncIterable<AgentEvent>`. Note in a comment that the agent will be given `catalog.json` and must emit only its components.
  - Add a README note saying a provider adapter, a real data source and the SSE implementation are future tasks.
- Validate with the schemas from `packages/a2ui`. Don't import `@a2ui/react` or anything that needs the DOM on the server.
- Tests use Vitest with supertest against `createApp()`: `/health`, `/sales`, `/catalog.json`, a 400 on a bad `/assistant/stream` body, a 501 on a valid one, and a 404 on an unknown route.

---

## Phases (stop after each one)

### 1. Renderer trial, then decide between path A and path B
Set up a minimal `apps/web` (Vite, React 19, TS, Tailwind 4, zod, Vitest), just enough for the trial. Install `@a2ui/web_core` and `@a2ui/react` at exact pinned versions. Read their READMEs and source, then build a throwaway trial in `apps/web/src/trial/`:
- A custom catalog with our `catalogId`, holding **Column, Card, Text and a simple Kpi**, written with `createComponentImplementation` and zod schemas.
- A scripted v1.0 stream, using `createSurface → updateComponents → updateDataModel` with delays, played through `MessageProcessor` into `A2uiSurface`.

Then answer each check below **with a Vitest test where possible**, noting whether it works **natively**, works **with a thin wrapper** (and what that wrapper is), or **can't be done**:

| # | Check |
|---|---|
| 1 | A child referenced before it is sent shows a placeholder, and we can draw **our own skeleton by component type** while streaming |
| 2 | A bound prop whose data arrives later shows pending, then resolves; we can tell "pending" apart from "missing after the stream ended" |
| 3 | An unknown component type shows our fallback and doesn't crash the surface |
| 4 | Invalid props (failing the zod schema) show our fallback, and the error reaches an `onError` handler |
| 5 | A component that throws is contained to that node, and the rest of the surface still renders |
| 6 | A layout loop (a → b → a) doesn't hang or overflow the stack |
| 7 | `updateDataModel` on an existing surface re-renders in place (the breakdown toggle) |
| 8 | A button action reaches our handler as `{ name, surfaceId, sourceComponentId, timestamp, context }`, with bound context resolved |
| 9 | Surfaces can be tied to our turns: we get told when a surface is created, and can render a chosen surface wherever we want in the thread |
| 10 | Our catalog's Text, Row, Column and Card fully replace the packages' default look, using shadcn and Tailwind, with no stray package CSS |
| 11 | It works with React 19 in StrictMode, without warnings |
| 12 | `@a2ui/web_core`'s schemas can be imported in Node without a DOM (for the server). If not, the server keeps its own zod schemas |
| 13 | Size: how much the two packages and their dependencies (`lit`, `@preact/signals-core`, `markdown-it` and so on) add to the gzipped production bundle |

**Decision rule:** choose **path A** if checks 1–9 pass natively or with thin wrappers (about 150 lines in total), and 10–11 pass. Otherwise choose **path B**.

**Report:** the pinned versions, the table with evidence, the wrapper code you would need for path A, your recommendation, and anything surprising (open issues, missing docs, API churn). **Stop and wait for my decision.** After the decision, delete `src/trial/`.

### 2. Scaffold
The workspace, the four packages, TS, ESLint, Vitest, Tailwind 4, shadcn init, and TanStack Router with `/`, `/assistant` and the placeholder `/sales`, `/products`, `/stores` and `/reports` pages. Also the Express server with `/health`. Root scripts: `dev` (runs web and server together), `build`, `test`, `lint`, `typecheck`. Remove the A2UI packages if path B was chosen.

### 3. Shared packages
`protocol.ts` (v1.0 schemas and `parseMessage`), the agent event schemas, `surface.ts` (path B only), the fixture and normaliser, and their tests.

### 4. UI kit
Install the shadcn components, then the custom viz, chat and layout components with their tests.

### 5. Assistant feature
The catalog and its generated `catalog.json`, the renderer (path A: the packages plus our wrapper; path B: our own), the transport, local agent, retail scripts, `useAssistant` and the page, with all tests passing.

### 6. Backend skeleton
The middleware, routes, agent interfaces and their tests.

### 7. Docs
A README covering:
- How to run it.
- The A2UI version (1.0), and which path was chosen and why.
- The architecture diagram: agent → AgentEvent stream → parseMessage → surface state → renderer → catalog.
- How to add a catalog component: a zod schema, a render function, then regenerating `catalog.json`.
- The roadmap: real sales API → backend agent with a provider adapter → SSE transport replacing `localAgent` → optional v1.0 features (list templates, `@checks`, functions, `sendDataModel`).

Ground rules: keep `AgentTransport` as the only seam between the UI and the agent. Never render anything that hasn't passed its schema. Comments should explain *why*, not *what*. Don't add dependencies beyond those listed without asking.

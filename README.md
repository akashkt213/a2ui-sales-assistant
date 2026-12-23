# Brightleaf sales assistant

A sales assistant for Brightleaf Stores, a small retail chain. You ask a question
("How did electronics do this quarter?") and the answer streams in as a short lead
sentence followed by an interactive answer: KPI tiles, charts, tables and chips.
Answers are written in [A2UI](https://a2ui.org/specification/v1.0-a2ui/) and can only
use components from a fixed catalog.

The figures come from a Postgres database of orders, order items and returns: the
server computes every number with SQL. A scripted agent on the server writes each
answer from those figures and streams it to the browser over Server-Sent Events at
`POST /assistant/stream`. There is no LLM and no auth yet; see the
[roadmap](#roadmap).

## Running it

You need Node 24 or later (developed on Node 26), pnpm 12, and Docker with the
Compose plugin.

```sh
pnpm install
pnpm db:setup   # start Postgres, apply migrations, seed six months of orders
pnpm dev        # web on http://localhost:5173, server on http://localhost:8787
```

Open http://localhost:5173/assistant. If the server or database is down, the
assistant says it couldn't read your sales data rather than showing stale numbers.

The web app reads two variables (see `apps/web/.env.example`; put overrides in
`apps/web/.env.local` and restart `pnpm dev`):

| Variable       | Default                 | Purpose |
| -------------- | ----------------------- | ------- |
| `VITE_AGENT`   | `server`                | `server` streams answers from `POST /assistant/stream`. `local` writes them in the browser from `GET /sales`, which is handy for UI work. Any other value stops the page with an error. |
| `VITE_API_URL` | `http://localhost:8787` | Where the server lives |

| Command          | What it does                                   |
| ---------------- | ---------------------------------------------- |
| `pnpm dev`       | Runs the web app (Vite) and the server (tsx watch) |
| `pnpm db:setup`  | `db:up`, `db:migrate` and `db:seed` in one go  |
| `pnpm db:up`     | Starts Postgres 18 in Docker and waits until it's ready |
| `pnpm db:down`   | Stops it; the data stays in a Docker volume    |
| `pnpm db:migrate`| Applies pending migrations                     |
| `pnpm db:seed`   | Replaces all data with generated orders (see the [server README](apps/server/README.md#seed-data)) |
| `pnpm test`      | Runs Vitest in every package                   |
| `pnpm typecheck` | Runs `tsc` in every package                    |
| `pnpm lint`      | Runs ESLint over the repo                      |
| `pnpm build`     | Builds the web app and typechecks the rest     |

On Node 26 the web tests run with `NODE_OPTIONS=--no-experimental-webstorage`, because
Node's experimental `localStorage` breaks jsdom. The test script already sets it.

The packages and the server have no build step: Node runs their `.ts` files directly
through type stripping. That is why only erasable TypeScript is allowed
(`erasableSyntaxOnly`) and relative imports carry a `.ts` extension. The web app uses
extensionless imports and the `@/` alias as usual.

## Layout

```
apps/
  web/        React 19 + Vite. The assistant lives in src/features/assistant/
  server/     Express 5 + Drizzle: sales endpoints over Postgres, catalog.json,
              the scripted agent and its SSE route, agent interfaces
packages/
  a2ui/       A2UI v1.0 protocol schemas, surface state, catalog schemas, catalog.json
  assistant/  The scripted answers, shared by the server agent and the local one:
              intents, scripts, the step player, number formatting, SalesUnavailable
  fixtures/   The SalesSnapshot schema (the API contract) and a fixture for tests
```

The server has its own [README](apps/server/README.md).

## A2UI version and renderer

The project speaks **A2UI v1.0**. It uses the four agent-to-renderer messages
(`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), `{ "@path" }`
data bindings, and actions sent back from the UI. It does not use function calls,
`sendDataModel`, list templates or `@checks` yet.

### Why we use our own renderer (path B)

Phase 1 trialled the official `@a2ui/web_core` and `@a2ui/react` packages against
writing our own renderer. We chose our own renderer (path B), plus a conformance test
that keeps us honest against the official schemas:

- **zod versions.** web_core 0.18 needs zod 3; the rest of the project uses zod 4. Under
  zod 4's `zod/v3` shim, typing components made `tsc` run out of memory.
- **Failure handling.** web_core rejects a whole batch of components when one prop is
  bad. We want only that component to fall back and the rest of the answer to render.
- **API.** The React wrapper needed a deprecated `context` API.
- **Size.** It added about 105 KB gzipped.

Our renderer is small, and the conformance test runs our messages through web_core's
official v1.0 schemas, so any drift shows up as a failing test. `@a2ui/web_core` is
pinned to **0.18.0** (exact) and is a dev dependency only; it never ships in the app or
the server. Where we are deliberately stricter than web_core (for example, identifier
rules for component ids), the case is listed by name in `STRICTER_THAN_WEB_CORE` in
`packages/a2ui/src/conformance.test.ts`.

It would be worth trying web_core again once we need templates, functions or
`@checks`, or once it moves to zod 4.

## Architecture

```mermaid
flowchart LR
    subgraph server["apps/server"]
        route["POST /assistant/stream<br/>SSE route"]
        agent["Agent.run()<br/>today: scripted agent"]
        repo["sales repository<br/>SQL over Postgres"]
        route --> agent --> repo
    end

    subgraph web["apps/web"]
        transport["AgentTransport.send()<br/>createSseAgent (default)<br/>or createLocalAgent"]
        parse["parseMessage()<br/>drops anything invalid"]
        state["surface state<br/>applyMessage() in useAssistant"]
        renderer["renderer<br/>A2uiSurface checks each<br/>component against its schema"]
        catalog["catalog<br/>catalogViews → charts, KPIs, …"]
    end

    transport -- "AgentInput as JSON<br/>(question or action)" --> route
    route -- "SSE: text | a2ui events,<br/>then done or error" --> transport
    transport -. "VITE_AGENT=local:<br/>GET /sales" .-> repo
    transport -- "a2ui messages" --> parse --> state --> renderer --> catalog
    catalog -. "chip or button press<br/>(A2UI action)" .-> transport
```

1. **`AgentTransport` is the only seam between the UI and the agent.** It has one
   method, `send(input, signal)`, which returns a stream of `AgentEvent`s: `text`
   (pieces of the lead sentence) or `a2ui` (one A2UI message). `VITE_AGENT` picks
   the implementation, and nothing else in the UI knows which one answered:
   - `createSseAgent` (the default) POSTs the input to `/assistant/stream` and reads
     the reply with `fetch`, since `EventSource` can't send a body. Each event is
     checked against the `AgentEvent` schema before it is passed on. An `error`
     event with `SALES_UNAVAILABLE`, or a server that can't be reached, becomes the
     "couldn't read your sales data" message; a stream that ends without `done`
     is treated as a failure, not a short answer.
   - `createLocalAgent` runs the same scripts in the browser over `GET /sales`.

   Stop aborts the request; the server sees the connection close and stops its
   agent too.
2. **`parseMessage`** (`packages/a2ui`) checks every A2UI message against the v1.0
   schemas. Invalid messages are dropped, with a warning in development.
3. **Surface state** is a pure function, `applyMessage(surfaces, message)`. The
   conversation reducer in `useAssistant.ts` records which turn owns each surface, and
   ignores late events from an answer that was stopped or replaced.
4. **The renderer** (`A2uiSurface.tsx`) checks each component's resolved props against
   its catalog schema before drawing it:
   - Data that hasn't arrived yet shows a skeleton.
   - A component that fails its schema shows a fallback line, and only that component
     is affected.
   - Nothing is drawn that hasn't passed its schema.
5. **The catalog** maps each component name to a React view built from the UI kit in
   `apps/web/src/components/viz` and `components/chat`.

When the user presses a chip or button inside an answer, the UI sends an A2UI action
back through the same `send()`. It either asks a new question or updates the existing
answer in place, like the Revenue/Units toggle on the breakdown.

### The catalog

The catalog has 15 components: Column, Row, Card, Text, Divider, Kpi, Donut, Trend,
RankBars, Gauge, Table, KeyValue, Button, Chips and Link.

Their zod schemas live in `packages/a2ui/src/catalog.ts` rather than in the web app,
so the server can serve `catalog.json` and, later, check its own agent's output with
the same rules. Each schema describes a component's props after bindings resolve;
`wireSchema(name)` derives the on-the-wire form, where any prop except
`children`/`child` may be a `{ "@path" }` binding.

`packages/a2ui/catalog.json` is generated from those schemas and checked in. It is the
document a future model will be given, and the server serves it at `GET /catalog.json`.

## Adding a catalog component

As an example, adding a `Badge` component:

1. **Schema.** Add an entry to `catalogSchemas` in `packages/a2ui/src/catalog.ts`.
   - Use `.strict()`, so unknown props are rejected.
   - Use `.describe()` on the component and on any prop a model could get wrong; these
     descriptions end up in `catalog.json`.
   - If agents need guidance on when to use the component, add a line to
     `INSTRUCTIONS` in the same file.

   ```ts
   Badge: z
     .object({ label: z.string(), tone: z.enum(["good", "warn", "bad"]).optional() })
     .strict()
     .describe("A short status label, such as 'On target'."),
   ```

2. **View.** Add a render function to `catalogViews` in
   `apps/web/src/features/assistant/a2ui/catalog.tsx`. TypeScript refuses to compile
   until every catalog component has a view, and `props` is typed from the schema.
   - If the default skeleton height (`h-12`) doesn't fit, add one to `SKELETON_HEIGHT`.
   - Status colours always come with an icon and a label, never colour alone.

   ```tsx
   // StatusBadge stands in for a UI-kit component you would write in
   // apps/web/src/components/viz.
   Badge: ({ props }) => <StatusBadge tone={props.tone}>{props.label}</StatusBadge>,
   ```

3. **Regenerate `catalog.json`** and commit it alongside the schema change:

   ```sh
   pnpm --filter @brightleaf/a2ui catalog:generate
   ```

   `catalog.test.ts` fails if the checked-in file differs from the schemas, so a stale
   file can't slip through.

4. **Test.** Add a case to `A2uiSurface.test.tsx` covering valid props, invalid props
   (the fallback appears) and a pending binding (a skeleton appears). If an agent script
   uses the new component, `scripts.conformance.test.ts` checks it automatically.

## Tests worth knowing about

- **`packages/a2ui/src/conformance.test.ts`.** Every protocol sample is also checked
  with `@a2ui/web_core`'s official v1.0 schemas.
- **`packages/assistant/src/scripts.conformance.test.ts`.** Every message
  from every scripted answer must:
  - pass our parser and web_core's official schema;
  - pass the catalog's wire schema;
  - once applied, leave every component valid with nothing pending.

  A real agent will be held to the same bar.
- **`packages/a2ui/src/catalog.test.ts`.** `catalog.json` must match the schemas.
- **`apps/server/test/app.test.ts`, the stream tests.** The SSE route forwards exactly
  what the agent yields, ends with `done`, sends `SALES_UNAVAILABLE` or `AGENT_FAILED`
  without leaking details, and aborts the agent when a real client hangs up.
- **`apps/web/src/features/assistant/transport/sseAgent.test.ts`.** The browser side
  of the stream: bytes split anywhere (even inside ₹), the error codes, a stream cut
  short, invalid events, and Stop cancelling the body.
- **`apps/server/test/repository.test.ts`.** Every figure the SQL produces is checked
  against a plain JavaScript calculation over the same generated rows, on a real
  Postgres (PGlite) with the real migrations.
- **`packages/fixtures/src/fixture.test.ts`.** The fixture's figures agree with each
  other, so the answers' arithmetic can be trusted:
  - categories, months and stores each total ₹5 Cr;
  - each category's monthly split adds up to its revenue;
  - each month's categories add up to that month's revenue.

## Conventions

- **Numbers** are Indian style, `en-IN`, with ₹ in lakh and crore: ₹1,840, ₹1.84 L,
  ₹5 Cr. Use `formatFigure`, `inrShort` and `formatChange` in
  `packages/assistant/src/format.ts` (the web app re-exports them from
  `apps/web/src/components/viz/format.ts`).
- **Charts** use the categorical palette in `--series-1..8` and the status colours in
  `--status-good/warn/bad` (`apps/web/src/index.css`). Every chart:
  - has a single y-axis;
  - has a screen-reader data table;
  - respects reduced motion.
- **Comments** explain why, not what.
- **Dependencies.** Ask before adding one.

## Roadmap

1. **Real orders instead of seeded ones.** The schema and queries are in place; what's
   left is loading the chain's actual sales (an import job or a sync from its point
   of sale) instead of `pnpm db:seed`.
2. **An LLM agent with a provider adapter.** Write a `ModelProvider` adapter for the
   chosen LLM and an `Agent` that uses the sales tools.
   - Give the model `catalog.json`.
   - Check its output with `parseMessage` and `wireSchema` before sending.

   The interfaces are in `apps/server/src/agent/`. It replaces the scripted agent in
   `src/index.ts`; the SSE route and the web app stay as they are.
3. **Optional A2UI v1.0 features:**
   - list templates, so a list's rows can come from data;
   - `@checks` validation;
   - function calls (`callRendererFunction` / `callAgentFunction`);
   - `sendDataModel`.

   These are the point to revisit `@a2ui/web_core` (see above).

# @brightleaf/server

The Express 5 backend for the Brightleaf sales assistant. It serves sales figures
computed with SQL from a Postgres database (through Drizzle ORM), and the A2UI
catalog, and streams the assistant's answers over Server-Sent Events. Today the
answers come from a scripted agent (`src/agent/scripted.ts`); the interfaces an
LLM-backed agent will implement are alongside it.

## Run

From the repo root, the first time:

```sh
pnpm db:setup   # Postgres in Docker, migrations, seed data
pnpm dev
```

Or just this package:

```sh
pnpm --filter @brightleaf/server dev        # tsx watch, http://localhost:8787
pnpm --filter @brightleaf/server start      # plain node (type stripping)
pnpm --filter @brightleaf/server test       # needs no database (see Tests)
pnpm --filter @brightleaf/server db:migrate
pnpm --filter @brightleaf/server db:seed
pnpm --filter @brightleaf/server db:generate   # after changing src/db/schema.ts
pnpm --filter @brightleaf/server db:studio     # browse the data in Drizzle Studio
```

| Variable       | Default                                                  | Purpose                                   |
| -------------- | -------------------------------------------------------- | ----------------------------------------- |
| `PORT`         | `8787`                                                   | Port to listen on                         |
| `WEB_ORIGIN`   | `http://localhost:5173`                                  | The only origin CORS allows               |
| `NODE_ENV`     | `development`                                            | `production` hides error details in 500s, and makes `db:seed` refuse to run without `--force` |
| `DATABASE_URL` | `postgres://brightleaf:brightleaf@localhost:5432/brightleaf` | Matches `docker-compose.yml`             |
| `COMPANY_ID`   | `1`                                                      | Whose sales to show; the seed creates company 1 |

Invalid values stop the server at startup. The web app finds the server through
`VITE_API_URL` (default `http://localhost:8787`).

## Routes

| Route                         | Response                                                                 |
| ----------------------------- | ------------------------------------------------------------------------ |
| `GET /health`                 | `{ ok: true }`                                                           |
| `GET /sales`                  | The whole `SalesSnapshot`: what the assistant reads                      |
| `GET /sales/summary`          | Company, headline figures and revenue                                    |
| `GET /sales/monthly?months=6` | Revenue, returns and orders per month, oldest first (`months` 1–24)      |
| `GET /sales/categories`       | Revenue, units and a monthly series per category                         |
| `GET /stores`                 | Orders, revenue and return rate per store, by revenue                    |
| `GET /products/top?n=5`       | Best sellers by revenue (`n` 1–20)                                       |
| `GET /catalog.json`           | The generated A2UI catalog from `packages/a2ui`                          |
| `POST /assistant/stream`      | Streams the agent's answer to an `AgentInput` body as SSE (see below); a bad body is a 400 with zod `issues` |

The sales endpoints under `/sales`, `/stores` and `/products` are the five agent tools
(`get_summary`, `get_monthly`, `get_categories`, `list_stores`, `list_top_products`)
over HTTP, with the same limits on their inputs. Errors are always `{ error }`; a bad
query string is a 400 with `issues`, and unknown routes are 404.

### The assistant stream

`POST /assistant/stream` takes `{ kind: "text", text }` or `{ kind: "action", action }`
and answers `200` with `Content-Type: text/event-stream`. Each `AgentEvent` is one
event named after its type:

```
event: text
data: {"type":"text","delta":"You took 63,018 "}

event: a2ui
data: {"type":"a2ui","message":{"version":"1.0","createSurface":{…}}}

event: done
data: {}
```

- **The end.** A complete answer always ends with `done`. A stream that stops
  without it was cut short.
- **Errors.** The status has already gone out by then, so a failure is a last
  `event: error` with a code and nothing else: `SALES_UNAVAILABLE` when the
  database can't be read, `AGENT_FAILED` for anything else (logged on the server).
  The message never reaches the browser, since it could name a host or a query.
- **Stop.** When the client hangs up early, the route aborts the signal it gave
  `Agent.run`, so the agent stops querying. It listens on the response's `close`,
  not the request's: in current Node a request's `close` fires as soon as
  `express.json()` has read the body.
- **Heartbeat.** A `:` comment line every 15 s stops proxies closing a quiet
  connection while an agent thinks. SSE readers skip comments.

Try it with curl (`-N` turns off buffering, so you see the words arrive):

```sh
curl -N -X POST localhost:8787/assistant/stream \
  -H 'content-type: application/json' -d '{"kind":"text","text":"How much did we sell?"}'
```

## Data

### Tables

`src/db/schema.ts`; migrations are in `drizzle/`.

| Table             | Holds                                                                      |
| ----------------- | -------------------------------------------------------------------------- |
| `companies`       | The retailer. Stores, categories, customers and targets belong to one.     |
| `stores`          | Each shop; `city` is null for the online store.                            |
| `categories`      | Product categories.                                                        |
| `products`        | What's sold, with its current shelf price.                                 |
| `customers`       | Who bought.                                                                |
| `orders`          | One checkout: store, customer, time.                                       |
| `order_items`     | The lines on an order, with the price actually charged.                    |
| `returns`         | Items brought back, with the refund and when.                              |
| `monthly_targets` | The revenue a company aims for each month.                                 |

Money is whole rupees in integer columns, so sums are exact. Check constraints
reject impossible rows, such as a zero quantity or a target not dated on the 1st.

### How the figures are defined

All in `src/sales/repository.ts`, so the numbers mean the same thing everywhere:

- **Period:** the six calendar months up to the latest order. Seeded data reads the
  same whenever you look at it.
- **Months are India time.** An order at 01:30 IST on 1 August counts in August,
  even though it is 31 July in UTC.
- **Revenue** is what was charged, quantity × unit price, before returns.
- **A month's returns** are refunds processed that month.
- **Return rates** compare refunds on orders placed in the period with those
  orders' revenue.
- **New customers** are those whose first order ever was in the last 30 days.
- **Target progress** is this month's revenue so far against its target. It is null
  when no target is set, and the assistant then leaves the gauge out.

### Seed data

`pnpm db:seed` replaces every table with six months of generated trading for six
stores and 43 products: about 63,000 orders, 1,10,000 order items and 3,200 returns.
The data has a story to find:
- a festive-season peak in October and November, with discounts;
- busier weekends in the shops;
- the online store returning the most;
- some months beating their target and some missing it.

The generator (`src/db/seed/generate.ts`) is seeded, so the same options always
give the same rows. The seed runs in a single transaction: if it fails, the
previous data stays.

```sh
pnpm db:seed                        # up to yesterday, India time
pnpm db:seed --end 2026-12-21       # a fixed end date
pnpm db:seed --seed 7 --scale 0.5   # different data, half the volume
```

## Tests

Tests run against [PGlite](https://pglite.dev), which is real Postgres compiled to
WebAssembly, running inside the test process. They apply the real migrations to it,
so `pnpm test` needs no database server, Docker or setup, in CI or locally.
`test/repository.test.ts` checks every SQL figure against a plain JavaScript
calculation over the same generated rows, plus hand-made cases for time zones,
new customers, missing targets, an empty company and another company's data.
`test/scripted-agent.test.ts` runs the agent over that data, and the stream tests
in `test/app.test.ts` check the SSE route: what it forwards, its error codes, and
that hanging up on a real port aborts the agent.

## Layout

- `src/app.ts`: `createApp(config, { sales, agent })`, with no `listen`, so tests
  can use supertest and pass in a fake agent. `src/index.ts` wires the real ones.
- `src/db/`: the schema, the connection, and the migrate and seed scripts.
  `seed/` holds the catalog of stores and products, and the generator.
- `src/sales/repository.ts`: every figure as a query. It implements the agent's
  `SalesTools`, plus `snapshot()` for `GET /sales`.
- `src/middleware/`: `validate` for bodies, `validateQuery` for query strings, and
  the 404 and error handlers.
- `src/routes/`: one router per area. `assistant.ts` is the SSE route.
- `src/agent/scripted.ts`: `createScriptedAgent({ sales })`, which reads a snapshot
  from the repository and plays the scripts from `@brightleaf/assistant`. Surface
  ids are random, because one agent serves every browser.
- `src/agent/`: the rest are interfaces, with no implementation and no SDKs:
  - `ModelProvider`: streams a chat completion with tool calls, whatever the provider.
  - `salesToolInputs`: zod input schemas for the five tools, and the `SalesTools` type.
  - `Agent`: `run(input, signal)` yields the same `AgentEvent`s as the browser's
    `AgentTransport`, using only components from `catalog.json`.

## Future tasks

1. **Real orders:** load the chain's actual sales (an import job or a sync from its
   point of sale) in place of the seed.
2. **LLM agent:** a `ModelProvider` for a chosen LLM provider, and an `Agent` over
   it and the sales tools, passed to `createApp` in place of the scripted one.

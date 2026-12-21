# @brightleaf/server

The Express 5 backend for the Brightleaf sales assistant. For now it is a
skeleton: it serves the fixture data and the A2UI catalog, and defines the
interfaces a server-side agent will implement. The web app does not call it
yet; it still answers with its in-browser local agent.

## Run

```sh
pnpm --filter @brightleaf/server dev    # tsx watch, http://localhost:8787
pnpm --filter @brightleaf/server start  # plain node (type stripping)
pnpm --filter @brightleaf/server test
```

| Variable     | Default                 | Purpose                                   |
| ------------ | ----------------------- | ----------------------------------------- |
| `PORT`       | `8787`                  | Port to listen on                         |
| `WEB_ORIGIN` | `http://localhost:5173` | The only origin CORS allows               |
| `NODE_ENV`   | `development`           | `production` hides error details in 500s |

Invalid values stop the server at startup.

## Routes

| Route                     | Response                                                                    |
| ------------------------- | --------------------------------------------------------------------------- |
| `GET /health`             | `{ ok: true }`                                                              |
| `GET /sales`              | The fixture `SalesSnapshot`                                                 |
| `GET /catalog.json`       | The generated A2UI catalog from `packages/a2ui`                             |
| `POST /assistant/stream`  | Validates an `AgentInput` body (400 with zod `issues`), then answers 501    |

Errors are always `{ error }`. Unknown routes are 404.

## Layout

- `src/app.ts`: `createApp(config, deps?)`, with no `listen`, so tests can use supertest.
  `deps.loadSales` is where a real data source will plug in.
- `src/middleware/`: `validate(schema)` and the 404 and error handlers.
- `src/routes/`: one router per area. `assistant.ts` describes the planned SSE contract.
- `src/agent/`: interfaces only, with no implementation and no SDKs:
  - `ModelProvider`: streams a chat completion with tool calls, whatever the provider.
  - `salesToolInputs`: zod input schemas for `get_summary`, `get_monthly`,
    `get_categories`, `list_stores` and `list_top_products`, plus the `SalesTools` type.
  - `Agent`: `run(input, signal)` yields the same `AgentEvent`s as the browser's
    `AgentTransport`, using only components from `catalog.json`.

## Future tasks

These are not built yet:

1. **Provider adapter:** a `ModelProvider` for a chosen LLM provider.
2. **Real data source:** a `SalesTools` implementation and a `loadSales` backed by a
   real sales API, both meeting the `SalesSnapshot` schema.
3. **SSE implementation:** `POST /assistant/stream` running an `Agent` and streaming its
   events as described in `src/routes/assistant.ts`, and an SSE `AgentTransport` in the
   web app replacing `localAgent`.

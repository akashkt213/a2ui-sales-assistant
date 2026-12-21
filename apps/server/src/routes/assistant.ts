import { Router } from "express";
import { AgentInput } from "@brightleaf/a2ui";
import { validate } from "../middleware/validate.ts";

/*
 * Planned SSE contract for POST /assistant/stream (not built yet; the web app
 * still answers with its in-browser local agent):
 *
 *   res.setHeader("Content-Type", "text/event-stream");
 *   res.setHeader("Cache-Control", "no-cache");
 *   res.setHeader("Connection", "keep-alive");
 *   res.flushHeaders();
 *
 * - Each AgentEvent is one SSE event named after its type, with one JSON
 *   object on its data line:
 *     event: text   data: {"type":"text","delta":"You took 54,000 "}
 *     event: a2ui   data: {"type":"a2ui","message":{"version":"1.0","createSurface":{…}}}
 *   A2UI messages are v1.0 envelopes. The browser still runs every one
 *   through parseMessage; the server's own check is a guard, not the gate.
 * - The stream ends with `event: done` and an empty data line.
 * - req.on("close") aborts an AbortController whose signal goes to
 *   Agent.run, so a closed tab or a Stop press stops the model and the tools.
 * - A comment line (":\n\n") every 15 s keeps proxies from closing an idle
 *   connection while the model thinks.
 * - Errors after the headers are sent can't change the status, so they go
 *   out as a final `event: error` with { error } before the stream closes.
 */
export function assistantRouter() {
  const router = Router();
  router.post("/assistant/stream", validate(AgentInput), (_req, res) => {
    res.status(501).json({ error: "The assistant stream is not implemented yet." });
  });
  return router;
}

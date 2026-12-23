import { Router } from "express";
import { AgentInput } from "@brightleaf/a2ui";
import { SalesUnavailable } from "@brightleaf/assistant";
import type { Agent } from "../agent/agent.ts";
import { validate } from "../middleware/validate.ts";

/*
 * SSE contract for POST /assistant/stream:
 *
 * - Each AgentEvent is one SSE event named after its type, with one JSON
 *   object on its data line:
 *     event: text   data: {"type":"text","delta":"You took 54,000 "}
 *     event: a2ui   data: {"type":"a2ui","message":{"version":"1.0","createSurface":{…}}}
 *   A2UI messages are v1.0 envelopes. The browser still runs every one
 *   through parseMessage; the server's own check is a guard, not the gate.
 * - The stream ends with `event: done` and `{}`.
 * - Errors after the headers are sent can't change the status, so they go out
 *   as a final `event: error` with { code } — SALES_UNAVAILABLE or
 *   AGENT_FAILED — never the raw message, which could name a host or a query.
 * - Closing the response early (Stop, closed tab) aborts the signal passed to
 *   Agent.run. We listen on res, not req: in current Node a request's "close"
 *   fires as soon as its body is read, which express.json() has already done.
 * - A comment line (":\n\n") every 15 s keeps proxies from closing an idle
 *   connection while the agent thinks; SSE readers skip comments by design.
 */
export function assistantRouter(agent: Agent) {
  const router = Router();

  router.post("/assistant/stream", validate(AgentInput), async (req, res) => {
    const controller = new AbortController();
    // writableFinished separates "we ended it" from "the browser hung up".
    res.on("close", () => {
      if (!res.writableFinished) controller.abort();
    });

    res.setHeader("Content-Type", "text/event-stream");
    // no-transform stops proxies from compressing the stream into one late blob.
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const send = (event: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      // One write keeps an event whole instead of splitting it across packets.
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(":\n\n");
    }, 15_000);

    try {
      for await (const event of agent.run(req.body, controller.signal)) {
        console.log("event",event)
        send(event.type, event);
      }
      send("done", {});
    } catch (error) {
      // Stop or a closed tab: nobody is left to tell.
      if (controller.signal.aborted) return;
      if (error instanceof SalesUnavailable) {
        send("error", { code: "SALES_UNAVAILABLE" });
      } else {
        console.error(error);
        send("error", { code: "AGENT_FAILED" });
      }
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
  });

  return router;
}

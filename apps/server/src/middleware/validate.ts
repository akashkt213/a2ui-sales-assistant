import type { RequestHandler } from "express";
import type { z } from "zod";

/**
 * Checks the JSON body against a schema. On success the body is replaced by
 * the parsed value, so handlers see trimmed, stripped data rather than
 * whatever the client sent.
 */
export function validate(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid request body", issues: parsed.error.issues });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

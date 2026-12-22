import type { RequestHandler } from "express";
import type { z } from "zod";

const invalid = (where: "body" | "query", issues: z.core.$ZodIssue[]) => ({
  error: where === "body" ? "Invalid request body" : "Invalid query string",
  issues,
});

/**
 * Checks the JSON body against a schema. On success the body is replaced by
 * the parsed value, so handlers see trimmed, stripped data rather than
 * whatever the client sent.
 */
export function validate(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(invalid("body", parsed.error.issues));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

/**
 * Checks the query string. Express 5 makes req.query read-only, so the parsed
 * value goes to res.locals.query; read it from there, not from req.query.
 */
export function validateQuery(schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json(invalid("query", parsed.error.issues));
      return;
    }
    res.locals.query = parsed.data;
    next();
  };
}

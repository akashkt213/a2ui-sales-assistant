import type { ErrorRequestHandler, RequestHandler } from "express";

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
};

type HttpError = Error & { status?: number; expose?: boolean };

/**
 * The one place errors become responses. Express 5 forwards rejected promises
 * from async handlers here, so routes need no try/catch or wrapper.
 */
export function errorHandler({
  production,
  log = console.error,
}: {
  production: boolean;
  log?: (...args: unknown[]) => void;
}): ErrorRequestHandler {
  return (err: HttpError, _req, res, next) => {
    // Once a stream has started the status is already sent; let Express
    // close the connection.
    if (res.headersSent) {
      next(err);
      return;
    }
    // Client errors raised by Express itself (malformed JSON, a body that is
    // too large) are marked safe to show, and keep their own status.
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status >= 500) log(err);
    const safe = status < 500 ? err.expose !== false : !production;
    res.status(status).json({ error: safe ? err.message : "Internal server error" });
  };
}

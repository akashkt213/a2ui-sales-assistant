import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  WEB_ORIGIN: z.url().default("http://localhost:5173"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Matches docker-compose.yml, so local development needs no .env file.
  DATABASE_URL: z.url().default("postgres://brightleaf:brightleaf@localhost:5432/brightleaf"),
  /** The company whose sales are shown; the seed creates company 1. */
  COMPANY_ID: z.coerce.number().int().positive().default(1),
});

export type Config = z.infer<typeof Env>;

// Fail at startup rather than on the first request that needs a bad value.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The server's base URL; defaults to http://localhost:8787. */
  readonly VITE_API_URL?: string;
  /**
   * Which agent answers: "server" (POST /assistant/stream, the default) or
   * "local" (in the browser over GET /sales). Typed for autocomplete only:
   * Vite passes through whatever the .env file says, so chooseTransport checks it.
   */
  readonly VITE_AGENT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The server's base URL; defaults to http://localhost:8787. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

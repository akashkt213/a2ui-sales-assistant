import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { RouterContextProvider, createMemoryHistory } from "@tanstack/react-router";
import { createAppRouter } from "@/router";

/**
 * Renders inside the app's router context without route matching, so Links
 * work and `rerender` still swaps the tree directly.
 */
export function renderWithRouter(ui: ReactNode) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: ["/assistant"] }));
  const wrap = (node: ReactNode) => <RouterContextProvider router={router}>{node}</RouterContextProvider>;
  const result = render(wrap(ui));
  return { ...result, router, rerender: (next: ReactNode) => result.rerender(wrap(next)) };
}

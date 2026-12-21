import { render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { createAppRouter } from "./router";

async function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  await router.load();
}

test.each([
  ["/", "Brightleaf Stores"],
  ["/assistant", "Sales assistant"],
  ["/sales", "Sales"],
  ["/products", "Products"],
  ["/stores", "Stores"],
  ["/reports", "Reports"],
])("%s renders its page", async (path, heading) => {
  await renderAt(path);
  expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeTruthy();
});

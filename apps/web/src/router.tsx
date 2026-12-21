import {
  Link,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from "@tanstack/react-router";
import { HomePage } from "@/pages/HomePage";
import { PlaceholderPage } from "@/pages/PlaceholderPage";
import { AssistantPage } from "@/features/assistant/AssistantPage";

const NAV = [
  { to: "/assistant", label: "Assistant" },
  { to: "/sales", label: "Sales" },
  { to: "/products", label: "Products" },
  { to: "/stores", label: "Stores" },
  { to: "/reports", label: "Reports" },
] as const;

function RootLayout() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3 text-sm">
          <Link to="/" className="font-heading font-semibold">Brightleaf</Link>
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="text-muted-foreground hover:text-foreground"
              activeProps={{ className: "text-foreground font-medium", "aria-current": "page" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });

const placeholder = (path: "/sales" | "/products" | "/stores" | "/reports", title: string, description: string) =>
  createRoute({ getParentRoute: () => rootRoute, path, component: () => <PlaceholderPage title={title} description={description} /> });

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: HomePage }),
  createRoute({ getParentRoute: () => rootRoute, path: "/assistant", component: AssistantPage }),
  placeholder("/sales", "Sales", "Revenue, orders and returns over time."),
  placeholder("/products", "Products", "Categories and best sellers."),
  placeholder("/stores", "Stores", "How each store and the online store are doing."),
  placeholder("/reports", "Reports", "Saved and scheduled reports."),
]);

// History is injectable so tests can start on any route with memory history.
export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}

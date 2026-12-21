import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function HomePage() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Brightleaf Stores</h1>
      <p className="mt-2 text-muted-foreground">Sales across your stores, with an assistant to answer questions about them.</p>
      <Button asChild className="mt-6">
        <Link to="/assistant">Open the sales assistant</Link>
      </Button>
    </section>
  );
}

// Stand-in for the pages the assistant's Link component may open. The real
// pages are out of scope; these give the allow-listed routes somewhere to land.
export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <section className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted-foreground">{description}</p>
      <p className="mt-6 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        This page is a placeholder.
      </p>
    </section>
  );
}

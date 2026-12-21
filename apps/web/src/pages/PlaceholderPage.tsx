import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";

// Stand-in for the pages the assistant's Link component may open. The real
// pages are out of scope; these give the allow-listed routes somewhere to land.
export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <PageContainer>
      <PageHeader title={title} description={description} />
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">This page is a placeholder.</p>
    </PageContainer>
  );
}

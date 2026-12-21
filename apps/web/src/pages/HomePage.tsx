import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";

export function HomePage() {
  return (
    <PageContainer>
      <PageHeader title="Brightleaf Stores" description="Sales across your stores, with an assistant to answer questions about them." />
      <div>
        <Button asChild>
          <Link to="/assistant">Open the sales assistant</Link>
        </Button>
      </div>
    </PageContainer>
  );
}

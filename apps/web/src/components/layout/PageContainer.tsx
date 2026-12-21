import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-8", className)}>{children}</section>;
}

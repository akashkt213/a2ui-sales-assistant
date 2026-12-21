import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The user's words sit in a bubble on the right; the assistant's answer is
// not boxed, since it holds cards and charts that need the full width.
export function ChatBubble({ role, children, className }: { role: "user" | "bot"; children: ReactNode; className?: string }) {
  return (
    <div
      data-role={role}
      className={cn(
        "chat-bubble text-sm leading-relaxed",
        role === "user"
          ? "ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-primary px-4 py-2 whitespace-pre-wrap text-primary-foreground"
          : "min-w-0 flex-1 text-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

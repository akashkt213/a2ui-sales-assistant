import { Sparkles, User } from "lucide-react";
import { cn } from "@/lib/utils";

export function ChatAvatar({ role, className }: { role: "user" | "bot"; className?: string }) {
  const Icon = role === "bot" ? Sparkles : User;
  return (
    <span
      aria-hidden="true"
      data-role={role}
      className={cn(
        "chat-avatar flex size-8 shrink-0 items-center justify-center rounded-full",
        role === "bot" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

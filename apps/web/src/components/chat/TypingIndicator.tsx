import { cn } from "@/lib/utils";

export function TypingIndicator({ label = "The assistant is typing", className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("chat-typing flex h-6 items-center gap-1", className)}>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          aria-hidden="true"
          className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-bounce"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
  );
}

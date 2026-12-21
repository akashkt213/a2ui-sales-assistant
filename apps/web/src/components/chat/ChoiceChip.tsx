import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// One option in a set of chips. The pressed state is carried by aria-pressed
// and a check icon, not by colour alone.
export function ChoiceChip({ children, selected, onClick, disabled, className }: { children: ReactNode; selected: boolean; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "chat-choice inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        selected ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent hover:text-accent-foreground",
        className,
      )}
    >
      {selected ? <Check aria-hidden="true" className="size-3.5" /> : null}
      {children}
    </button>
  );
}

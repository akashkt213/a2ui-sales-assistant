import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type ChatComposerProps = {
  onSend: (text: string) => void;
  onStop: () => void;
  busy: boolean;
  placeholder?: string;
  className?: string;
};

export function ChatComposer({ onSend, onStop, busy, placeholder = "Ask about your sales…", className }: ChatComposerProps) {
  const [text, setText] = useState("");

  const send = () => {
    const question = text.trim();
    if (!question) return;
    onSend(question);
    setText("");
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) onStop();
    else send();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing: Enter that confirms an IME candidate must not send.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Sending while busy is allowed: a new question replaces the running answer.
      send();
    }
  };

  return (
    <form onSubmit={onSubmit} className={cn("chat-composer flex items-end gap-2 rounded-2xl border bg-background p-2 shadow-xs", className)}>
      <Textarea
        aria-label="Your question"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        rows={1}
        // field-sizing-content grows the box with its text; max-h caps it.
        className="max-h-40 min-h-9 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      {busy ? (
        <Button type="submit" size="icon" variant="secondary" aria-label="Stop" className="rounded-full">
          <Square className="size-3.5 fill-current" />
        </Button>
      ) : (
        <Button type="submit" size="icon" aria-label="Send" disabled={!text.trim()} className="rounded-full">
          <ArrowUp className="size-4" />
        </Button>
      )}
    </form>
  );
}

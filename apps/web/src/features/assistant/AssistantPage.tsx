import { useCallback, useEffect, useMemo, useRef } from "react";
import { isReady, type A2uiError } from "@brightleaf/a2ui";
import { Button } from "@/components/ui/button";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { ChatBubble } from "@/components/chat/ChatBubble";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { SuggestionChip } from "@/components/chat/SuggestionChip";
import { TypingIndicator } from "@/components/chat/TypingIndicator";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { A2uiSurface } from "./a2ui/A2uiSurface";
import { chooseTransport } from "./transport/chooseTransport";
import type { AgentTransport } from "./transport/types";
import { useAssistant, type Turn } from "./useAssistant";

export const SUGGESTIONS = [
  "How much did we sell?",
  "Show my top products",
  "How did electronics do this quarter?",
  "Break down sales by category",
];

/** Within this distance of the bottom, new content keeps the view pinned. */
const PIN_DISTANCE = 240;

function onError(error: A2uiError) {
  // Not sent to the agent yet; development builds log it.
  if (import.meta.env.DEV) console.warn("[a2ui]", error.code, error.message);
}

export function AssistantPage({ transport }: { transport?: AgentTransport }) {
  // Tests pass their own transport; the page otherwise follows VITE_AGENT.
  // Memoised so useAssistant's callbacks don't change identity every render.
  const agent = useMemo(() => transport ?? chooseTransport(), [transport]);
  const { turns, surfaces, busy, ask, act, stop, reset } = useAssistant(agent);
  const repin = useAutoScroll([turns, surfaces]);

  return (
    <PageContainer className="min-h-[calc(100svh-3.5rem)] pb-0">
      <PageHeader
        title="Sales assistant"
        description="Ask about your sales: what sold, where, and how it changed."
        actions={
          turns.length > 0 ? (
            <Button variant="outline" onClick={reset}>
              New chat
            </Button>
          ) : null
        }
      />

      <div role="log" aria-live="polite" aria-label="Conversation" className="assistant-thread flex flex-1 flex-col gap-8">
        {turns.length === 0 ? (
          <div className="assistant-welcome flex flex-col items-start gap-4 py-8">
            <ChatAvatar role="bot" className="size-10" />
            <h2 className="font-heading text-xl font-semibold">What would you like to know?</h2>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <SuggestionChip key={s} onClick={() => ask(s)}>
                  {s}
                </SuggestionChip>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => (
            <TurnView key={turn.id} turn={turn} surfaces={surfaces} busy={busy} onAction={act} />
          ))
        )}
      </div>

      <div className="assistant-composer sticky bottom-0 -mx-6 bg-background/95 px-6 pt-2 pb-6 backdrop-blur">
        <ChatComposer busy={busy} onSend={(text) => { repin(); ask(text); }} onStop={stop} />
      </div>
    </PageContainer>
  );
}

function TurnView({
  turn,
  surfaces,
  busy,
  onAction,
}: {
  turn: Turn;
  surfaces: ReturnType<typeof useAssistant>["surfaces"];
  busy: boolean;
  onAction: ReturnType<typeof useAssistant>["act"];
}) {
  const streaming = turn.status === "streaming";
  const ready = turn.surfaceIds.map((id) => surfaces[id]).filter((s) => isReady(s));
  const waiting = streaming && !turn.text && ready.length === 0;

  return (
    <article className="assistant-turn flex flex-col gap-4" aria-label={`Answer to: ${turn.question}`}>
      <ChatBubble role="user">{turn.question}</ChatBubble>
      <div className="flex gap-3">
        <ChatAvatar role="bot" />
        <ChatBubble role="bot" className="flex flex-col gap-4">
          {waiting ? <TypingIndicator /> : null}
          {turn.text ? <p className="assistant-lead">{turn.text}</p> : null}
          {ready.map((surface) => (
            <A2uiSurface key={surface!.id} surface={surface!} streaming={streaming} busy={busy} onAction={onAction} onError={onError} />
          ))}
          {turn.status === "stopped" ? <p className="assistant-note text-xs text-muted-foreground">Stopped.</p> : null}
          {turn.status === "error" ? (
            <p role="alert" className="assistant-note text-sm text-destructive">
              {turn.error}
            </p>
          ) : null}
        </ChatBubble>
      </div>
    </article>
  );
}

/**
 * Follows the answer as it grows, unless the user has scrolled up to read.
 * Returns repin(), so sending a question jumps back to the newest answer.
 */
function useAutoScroll(deps: unknown[]) {
  const pinned = useRef(true);

  useEffect(() => {
    const onScroll = () => {
      const fromBottom = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      pinned.current = fromBottom <= PIN_DISTANCE;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (pinned.current) window.scrollTo?.({ top: document.documentElement.scrollHeight });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return useCallback(() => {
    pinned.current = true;
  }, []);
}

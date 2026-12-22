import type { AgentEvent } from "@brightleaf/a2ui";
import type { Step } from "./scripts.ts";

export const FIRST_WORD_DELAY = 250;

export function abortError() {
  return new DOMException("The answer was stopped.", "AbortError");
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function* playSteps(
  steps: Step[],
  signal: AbortSignal,
  speed = 1,
): AsyncIterable<AgentEvent> {
  let first = true;
  for (const step of steps) {
    const extra = first && step.event.type === "text" ? FIRST_WORD_DELAY : 0;
    first = false;
    await wait((step.delay + extra) * speed, signal);
    yield step.event;
  }
}

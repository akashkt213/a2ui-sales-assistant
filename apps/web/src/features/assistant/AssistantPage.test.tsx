import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { brightleafSnapshot } from "@brightleaf/fixtures";
import type { AgentTransport } from "@brightleaf/a2ui";
import { renderWithRouter } from "@/test-utils";
import { AssistantPage, SUGGESTIONS } from "./AssistantPage";
import { SalesUnavailable } from "./data/salesLoader";
import { createLocalAgent } from "./transport/localAgent";

const fastAgent = () => createLocalAgent({ load: async () => structuredClone(brightleafSnapshot), speed: 0 });

// Says one thing, then waits until it is aborted.
const hangingAgent: AgentTransport = {
  async *send(_input, signal) {
    yield { type: "text", delta: "Working on it" };
    await new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
  },
};

const setup = (transport: AgentTransport = fastAgent()) => {
  renderWithRouter(<AssistantPage transport={transport} />);
  return { log: screen.getByRole("log", { name: "Conversation" }) };
};

const answer = (question: string) => screen.getByRole("article", { name: `Answer to: ${question}` });
const findAnswer = (question: string) => screen.findByRole("article", { name: `Answer to: ${question}` });

test("welcomes with the four suggestions and no New chat button", () => {
  setup();
  expect(screen.getByRole("heading", { name: "What would you like to know?" })).toBeTruthy();
  for (const s of SUGGESTIONS) expect(screen.getByRole("button", { name: s })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "New chat" })).toBeNull();
});

test("a suggestion streams a full answer: lead, KPIs, chart and follow-ups", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "How much did we sell?" }));
  const turn = answer("How much did we sell?");
  await within(turn).findByText("You took 54,000 orders worth ₹5 Cr across 7 categories. Electronics bring in the most.");
  await within(turn).findByRole("button", { name: "Show my top products" });
  expect(within(turn).getByRole("meter")).toBeTruthy();
  expect(within(turn).getAllByTestId("rank-bar").length).toBe(7);
  expect(within(turn).queryByTestId("a2ui-skeleton")).toBeNull();
  expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
});

test("typing a question and pressing Enter asks it", async () => {
  setup();
  const box = screen.getByRole("textbox", { name: "Your question" });
  fireEvent.change(box, { target: { value: "Show my top products" } });
  fireEvent.keyDown(box, { key: "Enter" });
  const turn = answer("Show my top products");
  await within(turn).findByRole("link", { name: /products/i });
  expect(within(turn).getByRole("table")).toBeTruthy();
});

test("a follow-up chip asks a new question in a new turn", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "How much did we sell?" }));
  const chip = await within(answer("How much did we sell?")).findByRole("button", { name: "Break down sales by category" });
  fireEvent.click(chip);
  const turn = await findAnswer("Break down sales by category");
  await within(turn).findByRole("list", { name: /share of/i });
});

test("the breakdown toggle updates the same answer in place", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Break down sales by category" }));
  const turn = answer("Break down sales by category");
  const units = () => within(turn).getByRole("button", { name: /units/i }) as HTMLButtonElement;
  // Chips are disabled while the answer is still streaming.
  await waitFor(() => expect(units().disabled).toBe(false));
  expect(units().getAttribute("aria-pressed")).toBe("false");
  expect(within(turn).getByTestId("donut-total").textContent).toBe("₹5 Cr");
  fireEvent.click(units());
  await waitFor(() => expect(units().getAttribute("aria-pressed")).toBe("true"));
  expect(within(turn).getByTestId("donut-total").textContent).toBe("23,990");
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

test("Stop ends the answer and marks it stopped", async () => {
  setup(hangingAgent);
  fireEvent.click(screen.getByRole("button", { name: "How much did we sell?" }));
  await screen.findByText("Working on it");
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(within(answer("How much did we sell?")).getByText("Stopped.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
});

test("New chat clears the conversation", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Show my top products" }));
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.getByRole("heading", { name: "What would you like to know?" })).toBeTruthy();
});

test("a failure shows a friendly error in the turn", async () => {
  const failing: AgentTransport = {
    // eslint-disable-next-line require-yield
    async *send() {
      throw new SalesUnavailable();
    },
  };
  setup(failing);
  fireEvent.click(screen.getByRole("button", { name: "How much did we sell?" }));
  expect((await within(answer("How much did we sell?")).findByRole("alert")).textContent).toBe(
    "I couldn't read your sales data just now. Please try again in a moment.",
  );
});

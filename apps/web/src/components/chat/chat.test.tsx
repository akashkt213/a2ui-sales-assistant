import { fireEvent, render, screen } from "@testing-library/react";
import { ChatAvatar } from "./ChatAvatar";
import { ChatBubble } from "./ChatBubble";
import { ChatComposer } from "./ChatComposer";
import { ChoiceChip } from "./ChoiceChip";
import { SuggestionChip } from "./SuggestionChip";
import { TypingIndicator } from "./TypingIndicator";

test("ChatBubble and ChatAvatar mark who is speaking", () => {
  const { container } = render(
    <>
      <ChatAvatar role="bot" />
      <ChatBubble role="user">How much did we sell?</ChatBubble>
    </>,
  );
  expect(container.querySelector(".chat-avatar")!.getAttribute("data-role")).toBe("bot");
  expect(screen.getByText("How much did we sell?").getAttribute("data-role")).toBe("user");
});

test("TypingIndicator is a status with three dots", () => {
  render(<TypingIndicator />);
  const status = screen.getByRole("status", { name: "The assistant is typing" });
  expect(status.children).toHaveLength(3);
});

describe("ChatComposer", () => {
  function setup(busy = false) {
    const onSend = vi.fn();
    const onStop = vi.fn();
    render(<ChatComposer onSend={onSend} onStop={onStop} busy={busy} />);
    const box = screen.getByRole("textbox", { name: "Your question" }) as HTMLTextAreaElement;
    return { onSend, onStop, box };
  }

  test("Enter sends the trimmed text and clears the box", () => {
    const { onSend, box } = setup();
    fireEvent.change(box, { target: { value: "  Show my top products  " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Show my top products");
    expect(box.value).toBe("");
  });

  test("Shift+Enter doesn't send", () => {
    const { onSend, box } = setup();
    fireEvent.change(box, { target: { value: "line one" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  test("blank text isn't sent and the send button is disabled", () => {
    const { onSend, box } = setup();
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("the send button sends", () => {
    const { onSend, box } = setup();
    fireEvent.change(box, { target: { value: "How did electronics do?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledWith("How did electronics do?");
  });

  test("while busy the button is Stop", () => {
    const { onStop, onSend } = setup(true);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });

  test("while busy Enter still sends a new question", () => {
    const { onSend, box } = setup(true);
    fireEvent.change(box, { target: { value: "Break down sales" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Break down sales");
  });
});

test("SuggestionChip calls back when pressed", () => {
  const onClick = vi.fn();
  render(<SuggestionChip onClick={onClick}>Show my top products</SuggestionChip>);
  fireEvent.click(screen.getByRole("button", { name: "Show my top products" }));
  expect(onClick).toHaveBeenCalledOnce();
});

test("ChoiceChip shows its pressed state with aria-pressed and a check", () => {
  const { rerender, container } = render(<ChoiceChip selected={false} onClick={() => {}}>By units</ChoiceChip>);
  const chip = screen.getByRole("button", { name: "By units" });
  expect(chip.getAttribute("aria-pressed")).toBe("false");
  expect(container.querySelector("svg")).toBeNull();
  rerender(<ChoiceChip selected onClick={() => {}}>By units</ChoiceChip>);
  expect(chip.getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("svg")).toBeTruthy();
});

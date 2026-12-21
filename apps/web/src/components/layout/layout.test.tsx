import { render, screen } from "@testing-library/react";
import { PageContainer } from "./PageContainer";
import { PageHeader } from "./PageHeader";

test("PageHeader shows the title, description and actions", () => {
  render(
    <PageContainer>
      <PageHeader title="Sales assistant" description="Ask about your sales." actions={<button>New chat</button>} />
    </PageContainer>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Sales assistant" })).toBeTruthy();
  expect(screen.getByText("Ask about your sales.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "New chat" })).toBeTruthy();
});

test("PageHeader leaves out what it isn't given", () => {
  const { container } = render(<PageHeader title="Sales" />);
  expect(container.querySelectorAll("p")).toHaveLength(0);
  expect(screen.queryByRole("button")).toBeNull();
});

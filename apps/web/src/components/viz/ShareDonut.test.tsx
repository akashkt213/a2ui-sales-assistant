import { render, screen, within } from "@testing-library/react";
import { ShareDonut, foldItems, sharePercents } from "./ShareDonut";

const items = [
  { label: "Electronics", value: 18_600_000 },
  { label: "Apparel", value: 9_600_000 },
  { label: "Groceries", value: 21_800_000 },
];

test("shows the total and its label in the centre", () => {
  render(<ShareDonut items={items} totalLabel="revenue" format="currency" />);
  expect(screen.getByTestId("donut-total").textContent).toBe("₹5 Cr");
  expect(screen.getByText("revenue")).toBeTruthy();
});

test("the legend gives each item's share", () => {
  render(<ShareDonut items={items} totalLabel="revenue" format="currency" />);
  const legend = screen.getByRole("list", { name: "Share of revenue" });
  expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Electronics37%",
    "Apparel19%",
    "Groceries44%",
  ]);
});

test("shares add up to 100", () => {
  expect(sharePercents(items).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
});

test("more items than colours fold into Other", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ label: `C${i}`, value: 10 - i }));
  const folded = foldItems(many);
  expect(folded).toHaveLength(8);
  expect(folded.at(-1)).toEqual({ label: "Other", value: 3 + 2 + 1 });
});

test("an empty or all-zero list shows No data.", () => {
  const { rerender } = render(<ShareDonut items={[]} totalLabel="revenue" />);
  expect(screen.getByText("No data.")).toBeTruthy();
  rerender(<ShareDonut items={[{ label: "A", value: 0 }]} totalLabel="revenue" />);
  expect(screen.getByText("No data.")).toBeTruthy();
});

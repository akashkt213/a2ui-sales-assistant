import { render, screen } from "@testing-library/react";
import { RankBars } from "./RankBars";

test("ranks items by value with labels, notes and formatted values", () => {
  render(
    <RankBars
      format="currency"
      items={[
        { label: "Bandra", value: 10_400_000, note: "Mumbai" },
        { label: "Koramangala", value: 11_200_000, note: "Bengaluru" },
      ]}
    />,
  );
  const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(rows).toEqual(["KoramangalaBengaluru₹1.12 Cr", "BandraMumbai₹1.04 Cr"]);
});

test("bar widths are relative to the largest value", () => {
  render(<RankBars items={[{ label: "A", value: 50 }, { label: "B", value: 100 }]} />);
  expect(screen.getAllByTestId("rank-bar").map((b) => b.style.width)).toEqual(["100%", "50%"]);
});

test("an empty list shows the empty text", () => {
  const { rerender } = render(<RankBars items={[]} />);
  expect(screen.getByText("No data.")).toBeTruthy();
  rerender(<RankBars items={[]} empty="No stores yet." />);
  expect(screen.getByText("No stores yet.")).toBeTruthy();
});

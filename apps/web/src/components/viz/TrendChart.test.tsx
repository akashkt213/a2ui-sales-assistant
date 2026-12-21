import { render, screen, within } from "@testing-library/react";
import { TrendChart } from "./TrendChart";

const data = [
  { label: "Oct", revenue: 9_400_000, returns: 440_000, last: 7_000_000 },
  { label: "Nov", revenue: 11_200_000, returns: 620_000, last: 8_000_000 },
  { label: "Dec", revenue: 7_500_000, returns: 380_000, last: null },
];

test("is labelled and states its data as a table", () => {
  render(
    <TrendChart
      ariaLabel="Monthly sales"
      format="currency"
      data={data}
      series={[{ key: "revenue", label: "Revenue" }, { key: "returns", label: "Returns" }]}
    />,
  );
  expect(screen.getByRole("img", { name: "Monthly sales" })).toBeTruthy();
  const table = screen.getByRole("table", { name: "Monthly sales" });
  expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Period", "Revenue", "Returns"]);
  expect(within(table).getByRole("row", { name: /Nov/ }).textContent).toContain("₹1.12 Cr");
});

test("a ghost series appears in the table, with missing values as dashes", () => {
  render(<TrendChart ariaLabel="Trend" data={data} format="currency" series={[{ key: "revenue", label: "Revenue" }, { key: "last", label: "Last year", ghost: true }]} />);
  const dec = screen.getByRole("row", { name: /Dec/ });
  expect(dec.textContent).toContain("—");
});

test.each(["area", "line", "bar"] as const)("renders as %s without crashing", (kind) => {
  const { container } = render(<TrendChart ariaLabel="Trend" kind={kind} data={data} series={[{ key: "revenue", label: "Revenue" }]} />);
  expect(container.querySelector("[data-slot='chart']")).toBeTruthy();
});

test("no data shows a message instead of an empty chart", () => {
  render(<TrendChart ariaLabel="Trend" data={[]} series={[{ key: "revenue", label: "Revenue" }]} />);
  expect(screen.getByText("No data.")).toBeTruthy();
});

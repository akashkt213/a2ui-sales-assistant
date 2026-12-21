import { render, screen } from "@testing-library/react";
import { KpiTile } from "./KpiTile";

test("shows the label, the formatted value and the note", () => {
  render(<KpiTile label="Revenue" value={50_000_000} format="currency" note="last six months" />);
  expect(screen.getByText("Revenue")).toBeTruthy();
  expect(screen.getAllByText("₹5 Cr").length).toBeGreaterThan(0);
  expect(screen.getByText("last six months")).toBeTruthy();
});

test("null shows a dash", () => {
  render(<KpiTile label="Revenue" value={null} />);
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
});

test.each([
  [12.4, "up", "good", "+12.4%"],
  [12.4, "down", "bad", "+12.4%"],
  [-3, "down", "good", "−3%"],
  [-3, "up", "bad", "−3%"],
  [0, "up", "neutral", "0%"],
] as const)("change %d with goodWhen %s is %s", (change, goodWhen, tone, text) => {
  render(<KpiTile label="Returns" value={1} change={change} goodWhen={goodWhen} />);
  const badge = screen.getByTestId("kpi-change");
  expect(badge.dataset.tone).toBe(tone);
  expect(badge.textContent).toContain(text);
});

test("no change badge without a change", () => {
  render(<KpiTile label="Orders" value={54_000} />);
  expect(screen.queryByTestId("kpi-change")).toBeNull();
});

test("draws a sparkline only with at least two points", () => {
  const { rerender } = render(<KpiTile label="Revenue" value={1} trend={[{ label: "Jul", value: 1 }]} />);
  expect(screen.queryByTestId("sparkline")).toBeNull();
  rerender(<KpiTile label="Revenue" value={1} trend={[{ label: "Jul", value: 1 }, { label: "Aug", value: 2 }]} />);
  expect(screen.getByTestId("sparkline")).toBeTruthy();
});

test("with reduced motion the final value shows at once", () => {
  const { container } = render(<KpiTile label="Orders" value={54_000} />);
  expect(container.querySelector("[aria-hidden='true']")!.textContent).toBe("54,000");
});

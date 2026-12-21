import { render, screen } from "@testing-library/react";
import { Gauge } from "./Gauge";

test("is a meter with its value and tone in words", () => {
  render(<Gauge label="Monthly target" value={87} tone="good" />);
  const meter = screen.getByRole("meter", { name: "Monthly target" });
  expect(meter.getAttribute("aria-valuenow")).toBe("87");
  expect(meter.getAttribute("aria-valuetext")).toBe("87%, on track");
  expect(screen.getByText("87%")).toBeTruthy();
  expect(screen.getByText("On track")).toBeTruthy();
});

test.each([
  ["warn", "Needs attention"],
  ["bad", "Behind"],
] as const)("tone %s says %s", (tone, text) => {
  render(<Gauge label="Target" value={40} tone={tone} />);
  expect(screen.getByText(text)).toBeTruthy();
});

test("values beyond 100 fill the arc but show as given", () => {
  render(<Gauge label="Target" value={120} />);
  expect(screen.getByTestId("gauge-fill").getAttribute("stroke-dasharray")).toBe("100 100");
  expect(screen.getByText("120%")).toBeTruthy();
});

test("null shows a dash and no fill", () => {
  render(<Gauge label="Target" value={null} />);
  expect(screen.getByText("—")).toBeTruthy();
  expect(screen.queryByTestId("gauge-fill")).toBeNull();
  expect(screen.getByRole("meter").getAttribute("aria-valuetext")).toBe("No data");
});

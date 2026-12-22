// import { formatChange, formatFigure, formatTick, inrShort } from "./format";

import { formatChange, formatFigure, formatTick, inrShort } from "./format.ts";

test.each([
  [0, "₹0"],
  [1840, "₹1,840"],
  [99_999, "₹99,999"],
  [100_000, "₹1 L"],
  [184_000, "₹1.84 L"],
  [9_600_000, "₹96 L"],
  [9_999_999, "₹1 Cr"],
  [18_600_000, "₹1.86 Cr"],
  [50_000_000, "₹5 Cr"],
  [1_234_567_890, "₹123.46 Cr"],
  [-184_000, "−₹1.84 L"],
])("inrShort(%d) is %s", (value, text) => {
  expect(inrShort(value)).toBe(text);
});

test.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY])("inrShort(%s) is a dash", (value) => {
  expect(inrShort(value)).toBe("—");
});

test("formatFigure", () => {
  expect(formatFigure(54_000, "number")).toBe("54,000");
  expect(formatFigure(1_234_567)).toBe("12,34,567");
  expect(formatFigure(9259.26, "number")).toBe("9,259.3");
  expect(formatFigure(50_000_000, "currency")).toBe("₹5 Cr");
  expect(formatFigure(4.8, "percent")).toBe("4.8%");
  expect(formatFigure(87, "percent")).toBe("87%");
  expect(formatFigure(null, "percent")).toBe("—");
});

test("formatChange is signed and rounded to one decimal", () => {
  expect(formatChange(12.44)).toBe("+12.4%");
  expect(formatChange(-3)).toBe("−3%");
  expect(formatChange(0.01)).toBe("0%");
  expect(formatChange(null)).toBe("—");
});

test("formatTick keeps axis labels short", () => {
  expect(formatTick(7_500_000, "currency")).toBe("₹75 L");
  expect(formatTick(7_850)).toBe("7,850");
  expect(formatTick(250_000)).toBe("2.5 L");
  expect(formatTick(12.4, "percent")).toBe("12%");
});

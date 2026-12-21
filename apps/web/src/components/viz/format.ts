// Indian number style: en-IN grouping (1,23,456) and ₹ in lakh / crore.
export type FigureFormat = "number" | "currency" | "percent";

const LAKH = 100_000;
const CRORE = 10_000_000;
const MISSING = "—";

const grouped = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const oneDecimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

const isNumber = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** ₹1,840 · ₹1.84 L · ₹5 Cr. Null or non-finite shows "—". */
export function inrShort(value: number | null | undefined): string {
  if (!isNumber(value)) return MISSING;
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  // Rounding can carry a value into the next unit (₹99.999 L → ₹1 Cr).
  if (abs >= CRORE || Math.round((abs / LAKH) * 100) / 100 >= 100) return `${sign}₹${short.format(abs / CRORE)} Cr`;
  if (abs >= LAKH) return `${sign}₹${short.format(abs / LAKH)} L`;
  return `${sign}₹${grouped.format(abs)}`;
}

export function formatFigure(value: number | null | undefined, format: FigureFormat = "number"): string {
  if (!isNumber(value)) return MISSING;
  switch (format) {
    case "currency":
      return inrShort(value);
    case "percent":
      return `${oneDecimal.format(value)}%`;
    case "number":
      return Number.isInteger(value) ? grouped.format(value) : oneDecimal.format(value);
  }
}

/** A signed percentage change: "+12.4%", "−3%". */
export function formatChange(pct: number | null | undefined): string {
  if (!isNumber(pct)) return MISSING;
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return "0%";
  return `${rounded > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(rounded))}%`;
}

/** Axis ticks have little room: ₹50 L, 7,850, 12%. */
export function formatTick(value: number, format: FigureFormat = "number"): string {
  if (format === "currency") return inrShort(value);
  if (format === "percent") return `${Math.round(value)}%`;
  if (Math.abs(value) >= LAKH) return `${short.format(value / LAKH)} L`;
  return grouped.format(value);
}

// "Brightleaf Stores": six months of retail sales, Jul–Dec 2026. Figures are
// fixed by the project spec; fixture.test.ts checks that they add up.
import type { SalesSnapshot } from "./types.ts";

/** ₹ lakh → ₹. Rounded so float maths never leaks into the data. */
const lakh = (n: number) => Math.round(n * 100_000);
const lakhs = (...ns: number[]) => ns.map(lakh);

export const brightleafSnapshot: SalesSnapshot = {
  company: { id: 1, name: "Brightleaf Stores" },
  figures: {
    orders: 54_000,
    units: 23_990,
    new_customers_30d: 1_284,
    return_rate_pct: 4.8,
    target_pct: 87,
  },
  revenue: { value: lakh(500), orders: 54_000 },
  // Jul → Dec. Electronics, apparel and home peak in the Oct–Nov festive season.
  categories: [
    { name: "Electronics", units: 1_240, revenue: lakh(186), monthly: lakhs(24.9, 23.0, 28.5, 37.1, 46.0, 26.5) },
    { name: "Apparel", units: 4_820, revenue: lakh(96), monthly: lakhs(12.8, 11.9, 14.7, 19.1, 23.8, 13.7) },
    { name: "Home & kitchen", units: 2_310, revenue: lakh(74), monthly: lakhs(10.0, 9.2, 11.3, 14.7, 18.3, 10.5) },
    { name: "Groceries", units: 9_650, revenue: lakh(58), monthly: lakhs(9.8, 9.6, 9.9, 9.3, 9.6, 9.8) },
    { name: "Beauty & personal care", units: 3_140, revenue: lakh(41), monthly: lakhs(6.9, 6.8, 7.0, 6.6, 6.8, 6.9) },
    { name: "Sports & outdoors", units: 870, revenue: lakh(33), monthly: lakhs(5.5, 5.5, 5.6, 5.3, 5.5, 5.6) },
    { name: "Books & stationery", units: 1_960, revenue: lakh(12), monthly: lakhs(2.1, 2.0, 2.0, 1.9, 2.0, 2.0) },
  ],
  months: [
    { month: "2026-07", label: "Jul", revenue: lakh(72), returns: lakh(3.1), orders: 7_850 },
    { month: "2026-08", label: "Aug", revenue: lakh(68), returns: lakh(2.9), orders: 7_420 },
    { month: "2026-09", label: "Sep", revenue: lakh(79), returns: lakh(3.6), orders: 8_610 },
    { month: "2026-10", label: "Oct", revenue: lakh(94), returns: lakh(4.4), orders: 9_980 },
    { month: "2026-11", label: "Nov", revenue: lakh(112), returns: lakh(6.2), orders: 11_940 },
    { month: "2026-12", label: "Dec", revenue: lakh(75), returns: lakh(3.8), orders: 8_200 },
  ],
  stores: [
    { name: "Koramangala", city: "Bengaluru", orders: 11_200, revenue: lakh(112), return_rate_pct: 4.2 },
    { name: "Bandra", city: "Mumbai", orders: 10_400, revenue: lakh(104), return_rate_pct: 5.1 },
    { name: "Online store", city: null, orders: 10_400, revenue: lakh(86), return_rate_pct: 6.8 },
    { name: "Indiranagar", city: "Bengaluru", orders: 9_300, revenue: lakh(86), return_rate_pct: 4.6 },
    { name: "Koregaon Park", city: "Pune", orders: 7_100, revenue: lakh(63), return_rate_pct: 3.9 },
    { name: "Banjara Hills", city: "Hyderabad", orders: 5_600, revenue: lakh(49), return_rate_pct: 4.4 },
  ],
  topProducts: [
    { id: 101, name: 'Aurora 55" 4K Smart TV', category: "Electronics", units: 64, revenue: lakh(38.4) },
    { id: 102, name: "Pulse X2 wireless earbuds", category: "Electronics", units: 520, revenue: lakh(20.8) },
    { id: 103, name: "Brightleaf cotton kurta set", category: "Apparel", units: 1_150, revenue: lakh(14.9) },
    { id: 104, name: "Steelcraft 5-piece cookware set", category: "Home & kitchen", units: 410, revenue: lakh(12.3) },
    { id: 105, name: "Trailblazer running shoes", category: "Sports & outdoors", units: 380, revenue: lakh(11.4) },
  ],
};

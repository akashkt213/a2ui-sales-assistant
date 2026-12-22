// Rule-based intent matching for the local agent. Order matters: the first
// rule that matches wins, so the broader ones come last.
import type { CategorySales } from "@brightleaf/fixtures";

export type Intent = "breakdown" | "performance" | "sales" | "products" | "help";

const RULES: [Intent, RegExp][] = [
  ["breakdown", /\b(break\s*down|breakdown|split|share|mix|by category|distribut)/],
  ["performance", /\bhow (did|have|has|are|is)\b|\bperform|\bquarter\b|\bthis month\b|\btrend|\bdoing\b|\bgrowth\b|\bchange/],
  ["sales", /\btotal\b|\bhow much\b|\bsold\b|\bsell\b|\brevenue\b|\bhow many\b|\borders?\b/],
  ["products", /\bproducts?\b|\bbest sell|\btop\b|\bshow my\b|\blist\b|\bcatalog/],
];

export function matchIntent(question: string): Intent {
  const q = question.toLowerCase();
  return RULES.find(([, re]) => re.test(q))?.[0] ?? "help";
}

const words = (text: string) => text.toLowerCase().match(/[a-z]+/g) ?? [];
// Good enough for category names: "electronics" ↔ "electronic", "books" ↔ "book".
const stem = (word: string) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);
const NAME_FILLER = new Set(["and"]);

/**
 * The category a question is about: its full name, or any word of its name
 * as a whole word ("kitchen" finds "Home & kitchen"), plurals stemmed.
 */
export function findCategory(question: string, categories: readonly CategorySales[]): CategorySales | undefined {
  const q = question.toLowerCase();
  const asked = new Set(words(q).map(stem));
  return (
    categories.find((c) => q.includes(c.name.toLowerCase())) ??
    categories.find((c) => words(c.name).some((w) => !NAME_FILLER.has(w) && w.length > 2 && asked.has(stem(w))))
  );
}

// Words that carry no subject: question scaffolding, time words, and generic
// words for the business as a whole.
const NOT_A_SUBJECT = new Set(
  `how did do does doing done have has had are is was were been be being my our your their the a an this that these those
   last past previous next month months monthly quarter quarters year years week weeks today recently lately so far
   in on at of for to with by from vs versus compared against and or it its we i me us you what whats which when
   perform performed performing performance trend trends trending growth grow growing grew change changed changes changing
   go going went well up down
   sales sale store stores shop shops business everything overall total all things anything numbers`.split(/\s+/),
);

/** "how did my shoes do" → "shoes": what the question is about, if not a category. */
export function findUnknownTerm(question: string): string | undefined {
  const rest = words(question).filter((w) => !NOT_A_SUBJECT.has(w));
  return rest.length > 0 ? rest.join(" ") : undefined;
}

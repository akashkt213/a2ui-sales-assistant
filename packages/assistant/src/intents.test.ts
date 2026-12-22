import { brightleafSnapshot } from "@brightleaf/fixtures";
import { findCategory, findUnknownTerm, matchIntent } from "./intents.ts";

test.each([
  ["Break down sales by category", "breakdown"],
  ["What's the split between stores?", "breakdown"],
  ["What share do groceries have?", "breakdown"],
  ["How is the revenue distributed?", "breakdown"],
  ["How did electronics do this quarter?", "performance"],
  ["How are we doing?", "performance"],
  ["Show the trend for this month", "performance"],
  ["What's our growth?", "performance"],
  ["How much did we sell?", "sales"],
  ["What was total revenue?", "sales"],
  ["How many orders came in?", "sales"],
  ["Show my top products", "products"],
  ["List best sellers", "products"],
  ["What's in the catalog?", "products"],
  ["Hello there", "help"],
  ["", "help"],
] as const)("%s → %s", (question, intent) => {
  expect(matchIntent(question)).toBe(intent);
});

const cats = brightleafSnapshot.categories;

test.each([
  ["How did electronics do?", "Electronics"],
  ["how did ELECTRONICS do", "Electronics"],
  ["How did the electronic range do?", "Electronics"],
  ["How is kitchen doing?", "Home & kitchen"],
  ["How did home & kitchen perform?", "Home & kitchen"],
  ["how are books doing", "Books & stationery"],
  ["How did sport do?", "Sports & outdoors"],
])("findCategory(%s) is %s", (question, name) => {
  expect(findCategory(question, cats)?.name).toBe(name);
});

test("findCategory needs a whole word", () => {
  expect(findCategory("How did the bookshop do?", cats)).toBeUndefined();
  expect(findCategory("How did we do?", cats)).toBeUndefined();
});

test.each([
  ["How did my shoes do?", "shoes"],
  ["How have our garden chairs performed this quarter?", "garden chairs"],
  ["How did sales do this month?", undefined],
  ["How is the business doing overall?", undefined],
  ["How are my stores doing?", undefined],
  ["How did everything go?", undefined],
])("findUnknownTerm(%s) is %s", (question, term) => {
  expect(findUnknownTerm(question)).toBe(term);
});

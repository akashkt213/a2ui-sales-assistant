import { brightleafSnapshot, type SalesSnapshot } from "@brightleaf/fixtures";

/** Where the assistant gets its numbers. Only the fixture exists for now. */
export type SalesLoader = () => Promise<SalesSnapshot>;

/** Its message is shown to the user as-is, so it's written for them. */
export class SalesUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super("I couldn't read your sales data just now. Please try again in a moment.", options);
    this.name = "SalesUnavailable";
  }
}

export const fixtureLoader: SalesLoader = async () => brightleafSnapshot;

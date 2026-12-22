/**
 * The sales data couldn't be read. Shared by the browser and the server: the
 * server uses it to tell a data failure from any other, and the browser shows
 * its message to the user as-is, so it's written for them.
 */
export class SalesUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super("I couldn't read your sales data just now. Please try again in a moment.", options);
    this.name = "SalesUnavailable";
  }
}

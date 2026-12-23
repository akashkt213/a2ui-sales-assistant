// A minimal Server-Sent Events parser. EventSource can only GET, and the
// assistant needs a POST body, so the response is read with fetch and parsed
// here. It is pure: text in, events out, which keeps the chunking rules
// testable without a network.

export type SseEvent = { event: string; data: string };

/** Feed it text as it arrives; it returns the events completed so far. */
export function createSseParser() {
  // The network splits bytes wherever it likes, so an event can arrive in
  // pieces. Whatever follows the last blank line waits here for the rest.
  let buffer = "";
  return {
    push(chunk: string): SseEvent[] {
      buffer += chunk;
      // The spec allows CRLF and CR line ends too. A trailing "\r" might be
      // the first half of a CRLF, so it waits for the next chunk.
      const cut = buffer.endsWith("\r") ? buffer.length - 1 : buffer.length;
      const text = buffer.slice(0, cut).replace(/\r\n?/g, "\n");
      const blocks = text.split("\n\n");
      buffer = blocks.pop()! + buffer.slice(cut);
      return blocks.flatMap(parseBlock);
    },
  };
}

function parseBlock(block: string): SseEvent[] {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    // Comment lines carry the heartbeat; readers skip them by design.
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    // One optional space after the colon belongs to the syntax, not the value.
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  // A block without data (a lone heartbeat, say) is not an event.
  return data.length === 0 ? [] : [{ event, data: data.join("\n") }];
}

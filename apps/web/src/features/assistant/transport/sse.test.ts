import { createSseParser } from "./sse";

const text = 'event: text\ndata: {"type":"text","delta":"Hi "}\n\n';
const textEvent = { event: "text", data: '{"type":"text","delta":"Hi "}' };

test("one complete event", () => {
  expect(createSseParser().push(text)).toEqual([textEvent]);
});

test("an event split inside its JSON waits for the rest", () => {
  const parser = createSseParser();
  expect(parser.push(text.slice(0, 25))).toEqual([]);
  expect(parser.push(text.slice(25))).toEqual([textEvent]);
});

test("a split between the two newlines that end an event", () => {
  const parser = createSseParser();
  expect(parser.push(text.slice(0, -1))).toEqual([]);
  expect(parser.push("\n")).toEqual([textEvent]);
});

test("every possible split point gives the same single event", () => {
  for (let i = 1; i < text.length; i++) {
    const parser = createSseParser();
    expect([...parser.push(text.slice(0, i)), ...parser.push(text.slice(i))]).toEqual([textEvent]);
  }
});

test("two events in one chunk come out in order", () => {
  const done = "event: done\ndata: {}\n\n";
  expect(createSseParser().push(text + done)).toEqual([textEvent, { event: "done", data: "{}" }]);
});

test("heartbeat comments are skipped, alone or between events", () => {
  const parser = createSseParser();
  expect(parser.push(":\n\n")).toEqual([]);
  expect(parser.push(`${text}:\n\n${text}`)).toEqual([textEvent, textEvent]);
});

test("CRLF line ends, even when a chunk ends between \\r and \\n", () => {
  const crlf = text.replace(/\n/g, "\r\n");
  const parser = createSseParser();
  const cut = crlf.indexOf("\r\n") + 1;
  expect([...parser.push(crlf.slice(0, cut)), ...parser.push(crlf.slice(cut))]).toEqual([textEvent]);
});

test("an event without a name is a message; several data lines join with newlines", () => {
  expect(createSseParser().push("data: a\ndata: b\n\n")).toEqual([{ event: "message", data: "a\nb" }]);
});

test("the space after the colon is optional and only one is dropped", () => {
  expect(createSseParser().push("event:text\ndata:  x\n\n")).toEqual([{ event: "text", data: " x" }]);
});

test("an incomplete trailing event is never emitted", () => {
  expect(createSseParser().push('event: text\ndata: {"type"')).toEqual([]);
});

import { describe, expect, it } from "vitest";
import { replyText } from "../src/agents/pi.js";

const assistant = (content: unknown[], extra: Record<string, unknown> = {}) => ({
  role: "assistant",
  content,
  stopReason: "stop",
  ...extra,
});

describe("replyText", () => {
  it("returns the text of the last assistant turn", () => {
    const messages = [
      { role: "user", content: "hola" },
      assistant([{ type: "thinking", thinking: "…" }, { type: "text", text: '{"ok": true}' }]),
    ];
    expect(replyText(messages)).toBe('{"ok": true}');
  });

  it("reports a failed turn with its error", () => {
    const messages = [assistant([], { stopReason: "error", errorMessage: "rate limited" })];
    expect(() => replyText(messages)).toThrow("ended with error: rate limited");
  });

  it("reports a turn with no assistant message or no text", () => {
    expect(() => replyText([{ role: "user", content: "hola" }])).toThrow("no reply");
    expect(() => replyText([assistant([{ type: "text", text: "  " }])])).toThrow("no text");
  });
});

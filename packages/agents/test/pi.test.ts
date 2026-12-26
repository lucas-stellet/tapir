import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  model: undefined as unknown,
  messages: [] as unknown[],
  prompt: vi.fn(),
  abort: vi.fn(),
  dispose: vi.fn(),
}));
const createAgentSession = vi.hoisted(() => vi.fn());

vi.mock("@earendil-works/pi-coding-agent", () => ({
  createAgentSession,
  SessionManager: { inMemory: () => ({}) },
}));

import { createPiPrompter, replyText } from "../src/agents/pi.js";
import { createCrew } from "../src/agents/crew.js";
import { MemoryRunStore, PermanentAgentError } from "../src/agents/runner.js";

const assistant = (content: unknown[], extra: Record<string, unknown> = {}) => ({
  role: "assistant",
  content,
  stopReason: "stop",
  ...extra,
});

beforeEach(() => {
  session.model = { id: "test-model" };
  session.messages = [];
  session.prompt.mockReset();
  session.abort.mockReset().mockResolvedValue(undefined);
  session.dispose.mockReset();
  createAgentSession.mockReset().mockResolvedValue({ session, modelFallbackMessage: undefined });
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

describe("createPiPrompter", () => {
  it("prompts a tool-less session and returns the model's reply", async () => {
    session.prompt.mockImplementation(async () => {
      session.messages = [{ role: "user", content: "q" }, assistant([{ type: "text", text: '{"note": "Listo."}' }])];
    });

    const reply = await createPiPrompter({ cwd: "/work" }).complete("cotizá");

    expect(reply).toBe('{"note": "Listo."}');
    expect(createAgentSession).toHaveBeenCalledWith(expect.objectContaining({ cwd: "/work", noTools: "all" }));
    expect(session.prompt).toHaveBeenCalledWith("cotizá");
    expect(session.dispose).toHaveBeenCalledOnce();
  });

  it("refuses without retrying when no model is available", async () => {
    session.model = undefined;
    createAgentSession.mockResolvedValue({ session, modelFallbackMessage: "log in to a provider" });

    const failure = await createPiPrompter().complete("hola").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PermanentAgentError);
    expect(failure).toMatchObject({ message: "log in to a provider" });
    expect(session.prompt).not.toHaveBeenCalled();
    expect(session.dispose).toHaveBeenCalledOnce();
  });

  it("abandons a turn that runs past the timeout and disposes the session", async () => {
    session.prompt.mockReturnValue(new Promise(() => undefined));

    await expect(createPiPrompter({ timeoutMs: 10 }).complete("hola")).rejects.toThrow("did not reply within 10 ms");
    expect(session.abort).toHaveBeenCalledOnce();
    expect(session.dispose).toHaveBeenCalledOnce();
  });
});

describe("createCrew", () => {
  it("uses the Pi SDK prompter by default", async () => {
    session.prompt.mockImplementation(async () => {
      session.messages = [assistant([{ type: "text", text: '{"note": "Listo, sale hoy."}' }])];
    });
    const store = new MemoryRunStore();
    const crew = createCrew({ store, backoffMs: 0 });

    const result = await crew.run("quote", { origin: "ASU", destination: "CDE", weightKg: 2.4, express: false });

    expect(result).toMatchObject({ ok: true, role: "quote" });
    expect(result.output).toMatchObject({ note: "Listo, sale hoy." });
    expect(session.prompt).toHaveBeenCalledOnce();
  });
});

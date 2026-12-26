/**
 * The Pi SDK edge: one prompt in, one text reply out, from a Pi coding-agent
 * session with its tools switched off. Agents ask for JSON and validate it
 * themselves; nothing here knows about roles or money.
 */

import { createAgentSession, SessionManager } from "@earendil-works/pi-coding-agent";

export interface Prompter {
  complete(prompt: string): Promise<string>;
}

type SessionOptions = NonNullable<Parameters<typeof createAgentSession>[0]>;

export interface PiPrompterOptions {
  cwd?: string;
  agentDir?: string;
  model?: SessionOptions["model"];
}

export function createPiPrompter(options: PiPrompterOptions = {}): Prompter {
  return {
    async complete(prompt) {
      const { session } = await createAgentSession({
        ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
        ...(options.agentDir !== undefined ? { agentDir: options.agentDir } : {}),
        ...(options.model !== undefined ? { model: options.model } : {}),
        noTools: "all",
        sessionManager: SessionManager.inMemory(options.cwd),
      });
      try {
        await session.prompt(prompt);
        return replyText(session.messages);
      } finally {
        session.dispose();
      }
    },
  };
}

interface MessageLike {
  role?: unknown;
  content?: unknown;
  stopReason?: unknown;
  errorMessage?: unknown;
}

/** The text of the last assistant message; a failed or empty turn is an error. */
export function replyText(messages: readonly unknown[]): string {
  const last = [...messages].reverse().find((m): m is MessageLike => isMessage(m) && m.role === "assistant");
  if (last === undefined) throw new Error("the model produced no reply");
  if (last.stopReason === "error" || last.stopReason === "aborted") {
    throw new Error(`the model turn ended with ${String(last.stopReason)}: ${String(last.errorMessage ?? "no detail")}`);
  }
  const text = Array.isArray(last.content)
    ? last.content
        .filter((part): part is { type: "text"; text: string } => isTextPart(part))
        .map((part) => part.text)
        .join("")
    : "";
  if (text.trim() === "") throw new Error("the model reply had no text");
  return text;
}

function isMessage(value: unknown): value is MessageLike {
  return typeof value === "object" && value !== null;
}

function isTextPart(value: unknown): value is { type: "text"; text: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "text" &&
    typeof (value as { text?: unknown }).text === "string"
  );
}

import { type Prompter } from "../../src/agents/pi.js";

/** Plays back canned replies in order and records every prompt it was sent. */
export class ScriptedPrompter implements Prompter {
  readonly prompts: string[] = [];

  constructor(private readonly replies: string[]) {}

  async complete(prompt: string): Promise<string> {
    this.prompts.push(prompt);
    const reply = this.replies.shift();
    if (reply === undefined) throw new Error("no scripted reply left");
    return reply;
  }
}

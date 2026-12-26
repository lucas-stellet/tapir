import { type RateBook } from "../quote/engine.js";
import { CustomsAgent } from "./customs-agent.js";
import { type Prompter } from "./pi.js";
import { QuoteAgent } from "./quote-agent.js";
import { RouteAgent } from "./route-agent.js";
import { AgentRunner, type RunStore } from "./runner.js";
import { TrackingAgent } from "./tracking-agent.js";

export interface CrewOptions {
  prompter: Prompter;
  store?: RunStore;
  backoffMs?: number;
  rates?: RateBook;
}

/** The four roles, registered on one dispatcher that retries and persists every run. */
export function createCrew(options: CrewOptions): AgentRunner {
  const runner = new AgentRunner({
    ...(options.store !== undefined ? { store: options.store } : {}),
    ...(options.backoffMs !== undefined ? { backoffMs: options.backoffMs } : {}),
  });
  runner.register(new QuoteAgent(options.prompter, options.rates));
  runner.register(new RouteAgent(options.prompter));
  runner.register(new CustomsAgent(options.prompter));
  runner.register(new TrackingAgent(options.prompter));
  return runner;
}

import { type RateBook } from "@tapir/quote";
import { CustomsAgent } from "./customs-agent.js";
import { CustomsPlaceholderAgent, quoteFallback, RoutePlaceholderAgent, trackingFallback } from "./fallbacks.js";
import { createPiPrompter, type Prompter } from "./pi.js";
import { QuoteAgent } from "./quote-agent.js";
import { RouteAgent } from "./route-agent.js";
import { AgentRunner, type RunStore } from "./runner.js";
import { TrackingAgent } from "./tracking-agent.js";

export interface CrewOptions {
  /** Defaults to a Pi SDK session per model turn. */
  prompter?: Prompter;
  store?: RunStore;
  backoffMs?: number;
  rates?: RateBook;
}

/** The four roles, registered on one dispatcher that retries and persists every run. */
export function createCrew(options: CrewOptions = {}): AgentRunner {
  const prompter = options.prompter ?? createPiPrompter();
  const runner = new AgentRunner({
    ...(options.store !== undefined ? { store: options.store } : {}),
    ...(options.backoffMs !== undefined ? { backoffMs: options.backoffMs } : {}),
  });
  runner.register(new QuoteAgent(prompter, options.rates), quoteFallback(options.rates));
  runner.register(new RouteAgent(prompter), new RoutePlaceholderAgent());
  runner.register(new CustomsAgent(prompter), new CustomsPlaceholderAgent());
  runner.register(new TrackingAgent(prompter), trackingFallback());
  return runner;
}

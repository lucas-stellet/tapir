/**
 * Scripted fallbacks for runs without model credentials. Quote and tracking keep
 * the domain's answer and replace only the model's note; route and customs
 * return placeholders, marked as such, because no domain answer exists for them.
 */

import { type RateBook } from "@tapir/quote";
import { parseCustomsInput } from "./customs-agent.js";
import { type Prompter } from "./pi.js";
import { QuoteAgent } from "./quote-agent.js";
import { parseRouteInput } from "./route-agent.js";
import { type Agent } from "./runner.js";
import { TrackingAgent } from "./tracking-agent.js";

const ROUTE_PLACEHOLDER = "Placeholder: no model is available, so this route was not planned.";

function fixedReply(reply: unknown): Prompter {
  const text = JSON.stringify(reply);
  return { complete: async () => text };
}

export function quoteFallback(rates?: RateBook): QuoteAgent {
  return new QuoteAgent(
    fixedReply({ note: "No model is available; the fare is the rate book's own figure." }),
    rates,
  );
}

export function trackingFallback(): TrackingAgent {
  return new TrackingAgent(
    fixedReply({ summary: "No model is available; the status and expected delivery come from the domain tracker." }),
  );
}

export class RoutePlaceholderAgent implements Agent {
  readonly role = "route" as const;

  async run(input: unknown): Promise<unknown> {
    parseRouteInput(input);
    return { placeholder: ROUTE_PLACEHOLDER, path: [], legs: [], distanceKm: 0, transitHours: 0 };
  }
}

export class CustomsPlaceholderAgent implements Agent {
  readonly role = "customs" as const;

  async run(input: unknown): Promise<unknown> {
    const request = parseCustomsInput(input);
    return {
      placeholder: "Placeholder: no model is available, so no customs checklist was prepared.",
      corridor: { origin: request.origin, destination: request.destination },
      required: null,
      documents: [],
    };
  }
}

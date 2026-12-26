import { type CityCode } from "../domain/corridor.js";
import { Money } from "../domain/money.js";
import { quote, type Quote, type RateBook } from "../quote/engine.js";
import { type Prompter } from "./pi.js";
import { cityCode, parseJsonReply, text, weightKg, inputObject } from "./reply.js";
import { PermanentAgentError, type Agent } from "./runner.js";

export interface QuoteInput {
  origin: CityCode;
  destination: CityCode;
  weightKg: number;
  express: boolean;
}

export interface MoneyJson {
  currency: Money["currency"];
  minor: string;
  display: string;
}

export interface QuoteOutput {
  corridor: { origin: CityCode; destination: CityCode; distanceKm: number };
  base: MoneyJson;
  weightCharge: MoneyJson;
  surcharges: { label: string; amount: MoneyJson }[];
  total: MoneyJson;
  note: string;
}

export function moneyJson(amount: Money): MoneyJson {
  return { currency: amount.currency, minor: amount.minor.toString(), display: amount.format() };
}

/**
 * The quote desk. The fare is the domain's `quote()`, never the model's; the
 * model writes the note the customer reads alongside it.
 */
export class QuoteAgent implements Agent {
  readonly role = "quote" as const;

  constructor(
    private readonly prompter: Prompter,
    private readonly rates?: RateBook,
  ) {}

  async run(input: unknown): Promise<QuoteOutput> {
    const request = parseQuoteInput(input);
    let fare: Quote;
    try {
      fare = quote(request, this.rates);
    } catch (error) {
      throw new PermanentAgentError(error instanceof Error ? error.message : String(error));
    }

    const lines = [
      `base fare: ${fare.base.format()}`,
      `weight charge (${fare.weightKg} kg): ${fare.weightCharge.format()}`,
      ...fare.surcharges.map((s) => `${s.label}: ${s.amount.format()}`),
      `total: ${fare.total.format()}`,
    ];
    const prompt = [
      "You are the quote desk of Tapir, a parcel courier in Paraguay.",
      `Leg: ${fare.corridor.origin} to ${fare.corridor.destination}, ${fare.corridor.distanceKm} km${fare.express ? ", express" : ""}.`,
      "The fare below is final. Do not change or recompute any amount.",
      ...lines,
      'Reply with JSON only: {"note": "<one or two sentences for the customer>"}',
    ].join("\n");
    const reply = parseJsonReply(await this.prompter.complete(prompt)) as { note?: unknown };

    return {
      corridor: { origin: fare.corridor.origin, destination: fare.corridor.destination, distanceKm: fare.corridor.distanceKm },
      base: moneyJson(fare.base),
      weightCharge: moneyJson(fare.weightCharge),
      surcharges: fare.surcharges.map((s) => ({ label: s.label, amount: moneyJson(s.amount) })),
      total: moneyJson(fare.total),
      note: text(reply.note, "note"),
    };
  }
}

export function parseQuoteInput(input: unknown): QuoteInput {
  const raw = inputObject(input, "quote");
  if (raw.express !== undefined && typeof raw.express !== "boolean") {
    throw new PermanentAgentError("express must be true or false");
  }
  return {
    origin: cityCode(raw.origin, "origin"),
    destination: cityCode(raw.destination, "destination"),
    weightKg: weightKg(raw.weightKg),
    express: raw.express === true,
  };
}

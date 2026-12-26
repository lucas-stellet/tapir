import type { Money } from "@tapir/core";
import type { Quote } from "@tapir/quote";

export interface JsonAmount {
  currency: "PYG" | "USD";
  amount: number;
}

export interface JsonQuote {
  corridor: { origin: string; destination: string; distanceKm: number; remote: boolean };
  weightKg: number;
  express: boolean;
  base: JsonAmount;
  weightCharge: JsonAmount;
  surcharges: { label: string; amount: JsonAmount }[];
  insurance: JsonAmount;
  total: JsonAmount;
  totalUsd?: JsonAmount;
}

const amount = (money: Money): JsonAmount => ({ currency: money.currency, amount: money.major() });

export function quoteToJson(result: Quote & { totalUsd?: Money | undefined }): JsonQuote {
  return {
    corridor: {
      origin: result.corridor.origin,
      destination: result.corridor.destination,
      distanceKm: result.corridor.distanceKm,
      remote: result.corridor.remote,
    },
    weightKg: result.weightKg,
    express: result.express,
    base: amount(result.base),
    weightCharge: amount(result.weightCharge),
    surcharges: result.surcharges.map((surcharge) => ({ label: surcharge.label, amount: amount(surcharge.amount) })),
    insurance: amount(result.insurance),
    total: amount(result.total),
    ...(result.totalUsd !== undefined ? { totalUsd: amount(result.totalUsd) } : {}),
  };
}

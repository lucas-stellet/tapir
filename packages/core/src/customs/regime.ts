/**
 * The courier regime (Remesa Expresa) and the simplified declarations it runs
 * on. Thresholds follow the DNA's Resolución 1057/2019: a parcel's FOB value
 * decides which declaration tier clears it.
 *
 *   up to US$ 100   IRE2 — duty-exempt; IVA still due
 *   up to US$ 1.000 IRE3 — duty due, filed by the sender's courier
 *                  IRE4 — duty due, filed through a customs broker
 *   above US$ 1.000 outside the courier regime: a full import declaration
 *
 * These are planning figures. Confirm them against the current resolution
 * before a parcel is filed.
 */

import { Money } from "../domain/money.js";

export type RegimeTier = "IRE2" | "IRE3" | "IRE4";

export const DUTY_EXEMPT_MAX_USD = Money.usd(100);
export const REGIME_MAX_USD = Money.usd(1000);

export class OutsideRegimeError extends Error {
  constructor(readonly fob: Money) {
    super(`FOB ${fob.format()} is above the courier regime limit of ${REGIME_MAX_USD.format()}`);
  }
}

export function classifyRegime(fob: Money, withBroker: boolean): RegimeTier {
  if (fob.currency !== "USD") throw new Error(`courier regime is valued in USD: ${fob.currency}`);
  if (fob.compareTo(DUTY_EXEMPT_MAX_USD) <= 0) return "IRE2";
  if (fob.compareTo(REGIME_MAX_USD) > 0) throw new OutsideRegimeError(fob);
  return withBroker ? "IRE4" : "IRE3";
}

export function isDutyExempt(tier: RegimeTier): boolean {
  return tier === "IRE2";
}

export const IVA_RATES = { standard: 0.1, reduced: 0.05 } as const;

export type IvaCategory = keyof typeof IVA_RATES;

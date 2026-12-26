/**
 * The v0 quote engine: a leg's base fare plus weight, with the surcharges the
 * Paraguayan roads teach you — remote legs, express, and a floor below which
 * the truck does not leave the yard.
 *
 * All amounts are guaraníes. Dollars are a presentation concern (convert at
 * the day's rate), never a storage one.
 */

import { findCorridor, type Corridor } from "../domain/corridor.js";
import { type Shipment } from "../domain/shipment.js";
import { Money } from "../domain/money.js";

export interface Surcharge {
  label: string;
  amount: Money;
}

export interface Quote {
  corridor: Corridor;
  weightKg: number;
  express: boolean;
  base: Money;
  weightCharge: Money;
  surcharges: readonly Surcharge[];
  total: Money;
}

/** Fare book: guaraníes per leg. */
export interface RateBook {
  /** Flat fare for the leg, before weight. */
  baseFare: (corridor: Corridor) => Money;
  /** Guaraníes per chargeable kilogram. */
  perKg: Money;
  /** The minimum any shipment pays. */
  minimum: Money;
  /** Remote legs pay this on top. */
  remoteSurcharge: Money;
  /** Express multiplies the whole subtotal. */
  expressFactor: number;
}

export const DEFAULT_RATES: RateBook = {
  baseFare: (corridor) => Money.pyg(30_000 + corridor.distanceKm * 100),
  perKg: Money.pyg(12_000),
  minimum: Money.pyg(60_000),
  remoteSurcharge: Money.pyg(25_000),
  expressFactor: 1.8,
};

export class QuoteError extends Error {}

export function quote(
  shipment: Pick<Shipment, "origin" | "destination" | "weightKg" | "express">,
  rates: RateBook = DEFAULT_RATES,
): Quote {
  if (shipment.weightKg <= 0) throw new QuoteError(`weight must be positive: ${shipment.weightKg}`);

  const corridor = findCorridor(shipment.origin, shipment.destination);
  const base = rates.baseFare(corridor);
  const weightCharge = rates.perKg.multiply(shipment.weightKg);

  const surcharges: Surcharge[] = [];
  if (corridor.remote) surcharges.push({ label: "remote leg", amount: rates.remoteSurcharge });

  let subtotal = base.add(weightCharge);
  for (const surcharge of surcharges) subtotal = subtotal.add(surcharge.amount);
  if (shipment.express) subtotal = subtotal.multiply(rates.expressFactor);

  const total = subtotal.compareTo(rates.minimum) < 0 ? rates.minimum : subtotal;

  return { corridor, weightKg: shipment.weightKg, express: shipment.express, base, weightCharge, surcharges, total };
}

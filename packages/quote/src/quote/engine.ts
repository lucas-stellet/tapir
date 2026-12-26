/**
 * The quote engine: a leg's base fare plus weight, banded by how heavy the
 * parcel is, with the surcharges the Paraguayan roads teach you — remote legs,
 * the fuel the truck burns on the way, express, declared-value insurance, and
 * a floor below which the truck does not leave the yard.
 *
 * All amounts are guaraníes. Dollars are a presentation concern (convert at
 * the day's rate in one call with `quoteUsd`), never a storage one.
 */

import { ENVELOPE_MAX_KG, findCorridor, type Corridor } from "@tapir/core";
import { type Shipment } from "@tapir/core";
import { convert, Money } from "@tapir/core";

export interface Surcharge {
  label: string;
  amount: Money;
}

export interface QuoteRequest extends Pick<Shipment, "origin" | "destination" | "weightKg" | "express"> {
  /** What the sender declares the parcel is worth, in guaraníes. Insured at a rate. */
  declaredValue?: Money;
}

export interface Quote {
  corridor: Corridor;
  weightKg: number;
  express: boolean;
  base: Money;
  weightCharge: Money;
  surcharges: readonly Surcharge[];
  insurance: Money;
  total: Money;
}

export interface UsdQuote extends Quote {
  totalUsd: Money;
}

/** One step of the weight ladder: kilograms up to `upToKg` cost `perKg` each. */
export interface WeightBand {
  upToKg: number;
  perKg: Money;
}

/** Fare book: guaraníes per leg. */
export interface RateBook {
  /** Flat fare for the leg, before weight. */
  baseFare: (corridor: Corridor) => Money;
  /** Flat fare for the leg of a document envelope (up to ENVELOPE_MAX_KG), in place of base and weight. */
  envelopeFare: (corridor: Corridor) => Money;
  /** Marginal weight bands, lightest first; the last band must be open-ended. */
  weightBands: readonly WeightBand[];
  /** Remote legs pay this on top. */
  remoteSurcharge: Money;
  /** Fuel, as a share of the freight before express (base, weight, remote). */
  fuelSurchargeRate: number;
  /** Insurance, as a share of the declared value. */
  insuranceRate: number;
  /** The least any insured parcel pays to be insured. */
  insuranceMinimum: Money;
  /** The minimum any shipment pays for its freight. */
  minimum: Money;
  /** Express multiplies the whole freight subtotal. Insurance is not express-priced. */
  expressFactor: number;
}

export const DEFAULT_RATES: RateBook = {
  baseFare: (corridor) => Money.pyg(30_000 + corridor.distanceKm * 100),
  envelopeFare: () => Money.pyg(45_000),
  weightBands: [
    { upToKg: 5, perKg: Money.pyg(12_000) },
    { upToKg: 20, perKg: Money.pyg(10_000) },
    { upToKg: Infinity, perKg: Money.pyg(8_000) },
  ],
  remoteSurcharge: Money.pyg(25_000),
  fuelSurchargeRate: 0.06,
  insuranceRate: 0.015,
  insuranceMinimum: Money.pyg(10_000),
  minimum: Money.pyg(60_000),
  expressFactor: 1.8,
};

export class QuoteError extends Error {}

export function quote(request: QuoteRequest, rates: RateBook = DEFAULT_RATES): Quote {
  if (request.weightKg <= 0) throw new QuoteError(`weight must be positive: ${request.weightKg}`);
  if (request.declaredValue !== undefined && request.declaredValue.currency !== "PYG") {
    throw new QuoteError(`declared value must be in guaraníes: ${request.declaredValue.currency}`);
  }

  const corridor = findCorridor(request.origin, request.destination);
  const envelope = request.weightKg <= ENVELOPE_MAX_KG;
  const base = envelope ? rates.envelopeFare(corridor) : rates.baseFare(corridor);
  const weightCharge = envelope ? Money.zero("PYG") : weightCost(request.weightKg, rates.weightBands);

  const surcharges: Surcharge[] = [];
  let freight = base.add(weightCharge);
  if (corridor.remote) {
    surcharges.push({ label: "remote leg", amount: rates.remoteSurcharge });
    freight = freight.add(rates.remoteSurcharge);
  }
  const fuel = freight.multiply(rates.fuelSurchargeRate);
  surcharges.push({ label: "fuel", amount: fuel });
  freight = freight.add(fuel);

  if (request.express) freight = freight.multiply(rates.expressFactor);
  if (freight.compareTo(rates.minimum) < 0) freight = rates.minimum;

  const insurance = insuranceFee(request.declaredValue, rates);
  const total = freight.add(insurance);

  return {
    corridor,
    weightKg: request.weightKg,
    express: request.express,
    base,
    weightCharge,
    surcharges,
    insurance,
    total,
  };
}

/** The same quote, with the total also in dollars at the day's PYG-per-USD rate. */
export function quoteUsd(request: QuoteRequest, pygPerUsd: number, rates: RateBook = DEFAULT_RATES): UsdQuote {
  const result = quote(request, rates);
  return { ...result, totalUsd: convert(result.total, "USD", pygPerUsd) };
}

function weightCost(weightKg: number, bands: readonly WeightBand[]): Money {
  let cost = Money.zero("PYG");
  let floor = 0;
  for (const band of bands) {
    const kgInBand = Math.min(weightKg, band.upToKg) - floor;
    if (kgInBand > 0) cost = cost.add(band.perKg.multiply(kgInBand));
    floor = band.upToKg;
    if (weightKg <= band.upToKg) break;
  }
  return cost;
}

function insuranceFee(declaredValue: Money | undefined, rates: RateBook): Money {
  if (declaredValue === undefined) return Money.zero("PYG");
  const premium = declaredValue.multiply(rates.insuranceRate);
  return premium.compareTo(rates.insuranceMinimum) < 0 ? rates.insuranceMinimum : premium;
}

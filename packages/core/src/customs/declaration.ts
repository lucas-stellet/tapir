/**
 * The simplified declaration for a cross-border parcel: each line valued in
 * dollars and in guaraníes at the day's rate, IVA on every line at its rate,
 * the regime tier, and the documents the parcel needs to clear.
 *
 * Only legs that cross a border go through customs. IVA is computed on the
 * guaraní value, rounded half-up to whole guaraníes by Money.
 */

import { findCorridor, type CityCode } from "../domain/corridor.js";
import { convert, Money } from "../domain/money.js";
import { customsDocuments } from "./documents.js";
import { classifyRegime, IVA_RATES, isDutyExempt, type IvaCategory, type RegimeTier } from "./regime.js";

export interface DeclarationItem {
  description: string;
  quantity: number;
  /** Unit value, FOB, in US dollars. */
  unitFob: Money;
  iva?: IvaCategory;
}

export interface DeclarationInput {
  shipmentId: string;
  origin: CityCode;
  destination: CityCode;
  items: readonly DeclarationItem[];
  /** Guaraníes per US dollar, the day's rate. */
  pygPerUsd: number;
  withBroker?: boolean;
}

export interface DeclarationLine {
  description: string;
  quantity: number;
  fob: Money;
  fobPyg: Money;
  iva: IvaCategory;
  ivaPyg: Money;
}

export interface SimplifiedDeclaration {
  shipmentId: string;
  tier: RegimeTier;
  dutyExempt: boolean;
  fob: Money;
  fobPyg: Money;
  ivaPyg: Money;
  lines: readonly DeclarationLine[];
  documents: readonly string[];
}

export class DeclarationError extends Error {}

export function declare(input: DeclarationInput): SimplifiedDeclaration {
  if (!findCorridor(input.origin, input.destination).crossBorder) {
    throw new DeclarationError(`${input.origin}–${input.destination} does not cross a border: no customs`);
  }
  if (input.items.length === 0) throw new DeclarationError("a declaration needs at least one item");

  const lines = input.items.map((item) => declareLine(item, input.pygPerUsd));
  const fob = lines.reduce((sum, line) => sum.add(line.fob), Money.zero("USD"));
  const fobPyg = lines.reduce((sum, line) => sum.add(line.fobPyg), Money.zero("PYG"));
  const ivaPyg = lines.reduce((sum, line) => sum.add(line.ivaPyg), Money.zero("PYG"));
  const tier = classifyRegime(fob, input.withBroker ?? false);

  return {
    shipmentId: input.shipmentId,
    tier,
    dutyExempt: isDutyExempt(tier),
    fob,
    fobPyg,
    ivaPyg,
    lines,
    documents: customsDocuments(tier),
  };
}

function declareLine(item: DeclarationItem, pygPerUsd: number): DeclarationLine {
  if (item.description.trim() === "") throw new DeclarationError("every item needs a description");
  if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
    throw new DeclarationError(`quantity must be a positive whole number: ${item.quantity}`);
  }
  if (item.unitFob.currency !== "USD" || item.unitFob.isZero()) {
    throw new DeclarationError(`${item.description} needs a positive FOB value in USD`);
  }

  const iva = item.iva ?? "standard";
  const fob = item.unitFob.multiply(item.quantity);
  const fobPyg = convert(fob, "PYG", pygPerUsd);
  const ivaPyg = fobPyg.multiply(IVA_RATES[iva]);
  return { description: item.description, quantity: item.quantity, fob, fobPyg, iva, ivaPyg };
}

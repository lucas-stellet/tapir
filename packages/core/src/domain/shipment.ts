/**
 * A shipment moving on a corridor, and the states it can be in. The state
 * machine is deliberately strict: a package cannot be delivered before it is
 * picked up, and every event the tracker records has to walk a legal edge.
 */

import type { CityCode } from "./corridor.js";

export type ShipmentStatus =
  | "created"
  | "picked_up"
  | "in_transit"
  | "customs_hold"
  | "customs_cleared"
  | "out_for_delivery"
  | "delivered"
  | "returned";

export interface Shipment {
  id: string;
  origin: CityCode;
  destination: CityCode;
  /** Chargeable weight, kg. Envelopes are anything up to ENVELOPE_MAX_KG. */
  weightKg: number;
  express: boolean;
  createdAt: string;
}

/** Lighter than this and the shipment travels as a document envelope. */
export const ENVELOPE_MAX_KG = 0.5;

/** The only legal walks through the state machine. */
const TRANSITIONS: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  created: ["picked_up", "returned"],
  picked_up: ["in_transit", "returned"],
  in_transit: ["customs_hold", "customs_cleared", "out_for_delivery", "returned"],
  customs_hold: ["customs_cleared", "returned"],
  customs_cleared: ["out_for_delivery", "returned"],
  out_for_delivery: ["delivered", "returned"],
  delivered: [],
  returned: [],
};

export function canTransition(from: ShipmentStatus, to: ShipmentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminal(status: ShipmentStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function validateShipment(shipment: Shipment): void {
  if (!/^[A-Z]{3}-\d{6}$/.test(shipment.id)) {
    throw new Error(`shipment id must look like CDE-012345: ${shipment.id}`);
  }
  if (shipment.weightKg <= 0 || shipment.weightKg > 70) {
    throw new Error(`weight must be over 0 and up to 70 kg: ${shipment.weightKg}`);
  }
  if (Number.isNaN(Date.parse(shipment.createdAt))) {
    throw new Error(`createdAt is not a date: ${shipment.createdAt}`);
  }
}

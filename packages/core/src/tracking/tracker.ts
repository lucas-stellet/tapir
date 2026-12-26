/**
 * The tracker: an append-only log of where a shipment was and what happened to
 * it, with the two rules reality enforces — events only walk legal edges of
 * the state machine, and time never runs backwards.
 */

import { findCorridor, type CityCode } from "../domain/corridor.js";
import {
  canTransition,
  isTerminal,
  type Shipment,
  type ShipmentStatus,
} from "../domain/shipment.js";

export interface TrackingEvent {
  at: string;
  status: ShipmentStatus;
  location: CityCode;
  note?: string;
}

export class TrackerError extends Error {}

/** Hours customs holds a cross-border shipment, on average. */
const CUSTOMS_HOURS_CROSS_BORDER = 4;
const CUSTOMS_HOURS_DOMESTIC = 1;

export class Tracker {
  private events: TrackingEvent[] = [];
  private status: ShipmentStatus = "created";

  constructor(private readonly shipment: Shipment) {}

  record(event: TrackingEvent): void {
    if (isTerminal(this.status)) {
      throw new TrackerError(`shipment is ${this.status}; the log is closed`);
    }
    if (!canTransition(this.status, event.status)) {
      throw new TrackerError(`cannot go from ${this.status} to ${event.status}`);
    }
    const last = this.events[this.events.length - 1];
    if (last !== undefined && Date.parse(event.at) < Date.parse(last.at)) {
      throw new TrackerError(`event is before the previous one: ${event.at}`);
    }
    this.events.push(event);
    this.status = event.status;
  }

  timeline(): readonly TrackingEvent[] {
    return [...this.events];
  }

  currentStatus(): ShipmentStatus {
    return this.status;
  }

  /**
   * When the shipment should reach the given status, counting the corridor's
   * transit hours plus a customs buffer on cross-border legs.
   */
  eta(status: "delivered"): Date {
    const corridor = findCorridor(this.shipment.origin, this.shipment.destination);
    const customsHours = corridor.crossBorder ? CUSTOMS_HOURS_CROSS_BORDER : CUSTOMS_HOURS_DOMESTIC;
    const hours = corridor.transitHours + customsHours;
    return new Date(Date.parse(this.shipment.createdAt) + hours * 3_600_000);
  }
}

import { validateShipment, type Shipment, type ShipmentStatus } from "../domain/shipment.js";
import { Tracker, TrackerError, type TrackingEvent } from "../tracking/tracker.js";
import { type Prompter } from "./pi.js";
import { cityCode, inputObject, parseJsonReply, text, weightKg } from "./reply.js";
import { PermanentAgentError, type Agent } from "./runner.js";

export interface TrackingInput {
  shipment: Shipment;
  events: TrackingEvent[];
}

export interface TrackingOutput {
  shipmentId: string;
  status: ShipmentStatus;
  expectedDelivery: string;
  summary: string;
}

/**
 * The tracking watcher. The event log is replayed through the domain's
 * tracker, so the status and the ETA come from the state machine; the model
 * writes the summary a person reads.
 */
export class TrackingAgent implements Agent {
  readonly role = "tracking" as const;

  constructor(private readonly prompter: Prompter) {}

  async run(input: unknown): Promise<TrackingOutput> {
    const { shipment, events } = parseTrackingInput(input);
    const tracker = new Tracker(shipment);
    try {
      for (const event of events) tracker.record(event);
    } catch (error) {
      if (error instanceof TrackerError) throw new PermanentAgentError(error.message);
      throw error;
    }

    const status = tracker.currentStatus();
    const expectedDelivery = tracker.eta("delivered").toISOString();
    const timeline = tracker
      .timeline()
      .map((e) => `${e.at} ${e.status} at ${e.location}${e.note ? ` (${e.note})` : ""}`)
      .join("\n");
    const prompt = [
      "You write the status update for a parcel courier customer in Paraguay.",
      `Shipment ${shipment.id}: ${shipment.origin} to ${shipment.destination}, now ${status}.`,
      `Expected delivery: ${expectedDelivery}.`,
      `Events so far:\n${timeline || "(none yet)"}`,
      'Reply with JSON only: {"summary": "<one or two sentences for the customer>"}',
    ].join("\n");
    const reply = parseJsonReply(await this.prompter.complete(prompt)) as { summary?: unknown };

    return { shipmentId: shipment.id, status, expectedDelivery, summary: text(reply.summary, "summary") };
  }
}

export function parseTrackingInput(input: unknown): TrackingInput {
  const raw = inputObject(input, "tracking");
  const shipment = parseShipment(raw.shipment);
  if (!Array.isArray(raw.events)) throw new PermanentAgentError("events must be a list");
  return { shipment, events: raw.events.map(parseEvent) };
}

function parseShipment(value: unknown): Shipment {
  const raw = inputObject(value, "shipment");
  const shipment: Shipment = {
    id: text(raw.id, "shipment.id"),
    origin: cityCode(raw.origin, "shipment.origin"),
    destination: cityCode(raw.destination, "shipment.destination"),
    weightKg: weightKg(raw.weightKg),
    express: raw.express === true,
    createdAt: text(raw.createdAt, "shipment.createdAt"),
  };
  try {
    validateShipment(shipment);
  } catch (error) {
    throw new PermanentAgentError(error instanceof Error ? error.message : String(error));
  }
  if (shipment.origin === shipment.destination) throw new PermanentAgentError("shipment origin and destination must differ");
  return shipment;
}

function parseEvent(value: unknown): TrackingEvent {
  const raw = inputObject(value, "event");
  const location = cityCode(raw.location, "event.location");
  if (typeof raw.status !== "string") throw new PermanentAgentError("event.status must be a status");
  if (typeof raw.at !== "string" || Number.isNaN(Date.parse(raw.at))) {
    throw new PermanentAgentError(`event.at must be a date: ${String(raw.at)}`);
  }
  return {
    at: raw.at,
    status: raw.status as ShipmentStatus,
    location,
    ...(typeof raw.note === "string" ? { note: raw.note } : {}),
  };
}

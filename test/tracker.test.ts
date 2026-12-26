import { describe, expect, it } from "vitest";
import { canTransition, isTerminal, validateShipment, type Shipment } from "../src/domain/shipment.js";
import { Tracker, TrackerError, type TrackingEvent } from "../src/tracking/tracker.js";

function shipment(overrides: Partial<Shipment> = {}): Shipment {
  return {
    id: "CDE-012345",
    origin: "ASU",
    destination: "CDE",
    weightKg: 2,
    express: false,
    createdAt: "2026-12-26T08:00:00.000Z",
    ...overrides,
  };
}

function event(at: string, status: TrackingEvent["status"], location: TrackingEvent["location"] = "ASU"): TrackingEvent {
  return { at, status, location };
}

describe("shipment", () => {
  it("validates ids, weights and dates", () => {
    expect(() => validateShipment(shipment())).not.toThrow();
    expect(() => validateShipment(shipment({ id: "XX-1" }))).toThrow("shipment id");
    expect(() => validateShipment(shipment({ weightKg: 71 }))).toThrow("weight");
    expect(() => validateShipment(shipment({ createdAt: "not a date" }))).toThrow("createdAt");
  });

  it("knows its legal walks and its terminals", () => {
    expect(canTransition("created", "picked_up")).toBe(true);
    expect(canTransition("created", "delivered")).toBe(false);
    expect(canTransition("customs_hold", "customs_cleared")).toBe(true);
    expect(isTerminal("delivered")).toBe(true);
    expect(isTerminal("returned")).toBe(true);
    expect(isTerminal("in_transit")).toBe(false);
  });
});

describe("Tracker", () => {
  it("walks a happy cross-border delivery", () => {
    const tracker = new Tracker(shipment());
    tracker.record(event("2026-12-26T09:00:00.000Z", "picked_up"));
    tracker.record(event("2026-12-26T12:00:00.000Z", "in_transit", "CVO"));
    tracker.record(event("2026-12-26T17:00:00.000Z", "customs_hold", "CDE"));
    tracker.record(event("2026-12-26T21:00:00.000Z", "customs_cleared", "CDE"));
    tracker.record(event("2026-12-27T08:00:00.000Z", "out_for_delivery", "CDE"));
    tracker.record(event("2026-12-27T11:00:00.000Z", "delivered", "CDE"));
    expect(tracker.currentStatus()).toBe("delivered");
    expect(tracker.timeline()).toHaveLength(6);
  });

  it("refuses illegal walks of the state machine", () => {
    const tracker = new Tracker(shipment());
    expect(() => tracker.record(event("2026-12-26T09:00:00.000Z", "delivered"))).toThrow(TrackerError);
  });

  it("refuses time running backwards", () => {
    const tracker = new Tracker(shipment());
    tracker.record(event("2026-12-26T09:00:00.000Z", "picked_up"));
    expect(() => tracker.record(event("2026-12-26T08:00:00.000Z", "in_transit"))).toThrow("before the previous");
  });

  it("closes the log on terminal statuses", () => {
    const tracker = new Tracker(shipment());
    tracker.record(event("2026-12-26T09:00:00.000Z", "picked_up"));
    tracker.record(event("2026-12-26T10:00:00.000Z", "returned"));
    expect(() => tracker.record(event("2026-12-26T11:00:00.000Z", "in_transit"))).toThrow("the log is closed");
  });

  it("counts the customs buffer in the ETA: cross-border legs wait longer", () => {
    const cross = new Tracker(shipment({ origin: "ASU", destination: "CDE" }));
    // ASU→CDE: 5h transit + 4h customs = 9h
    expect(cross.eta("delivered").toISOString()).toBe("2026-12-26T17:00:00.000Z");

    const domestic = new Tracker(shipment({ origin: "ASU", destination: "CVO" }));
    // ASU→CVO: 2.5h transit + 1h = 3.5h
    expect(domestic.eta("delivered").toISOString()).toBe("2026-12-26T11:30:00.000Z");
  });
});

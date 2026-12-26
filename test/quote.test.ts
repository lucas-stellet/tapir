import { describe, expect, it } from "vitest";
import { CORRIDORS, findCorridor, UnknownCorridorError } from "../src/domain/corridor.js";import { Money } from "../src/domain/money.js";
import { quote, QuoteError, DEFAULT_RATES } from "../src/quote/engine.js";

describe("corridors", () => {
  it("finds every leg in both directions", () => {
    for (const corridor of CORRIDORS) {
      expect(findCorridor(corridor.origin, corridor.destination)).toBe(corridor);
      expect(findCorridor(corridor.destination, corridor.origin)).toBe(corridor);
    }
  });

  it("rejects unknown legs and round trips to nowhere", () => {
    expect(() => findCorridor("ASU", "ASU")).toThrow(UnknownCorridorError);
    // Coronel Oviedo to Encarnación: not a leg Tapir flies (yet)
    expect(() => findCorridor("CVO", "ENY")).toThrow(UnknownCorridorError);
  });
});

describe("quote", () => {
  it("prices a standard domestic parcel: base + per kg", () => {
    // ASU–CVO: 132 km → base ₲ 30.000 + 132×100 = ₲ 43.200; 2 kg → +₲ 24.000
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: false });
    expect(q.base.format()).toBe("₲ 43.200");
    expect(q.weightCharge.format()).toBe("₲ 24.000");
    expect(q.total.format()).toBe("₲ 67.200");
    expect(q.surcharges).toHaveLength(0);
  });

  it("surcharges the remote legs", () => {
    // ASU–CDE: 327 km → base ₲ 62.700, remote +₲ 25.000, 2 kg +₲ 24.000
    const q = quote({ origin: "ASU", destination: "CDE", weightKg: 2, express: false });
    expect(q.total.format()).toBe("₲ 111.700");
    expect(q.surcharges.map((s) => s.label)).toContain("remote leg");
  });

  it("multiplies the whole subtotal for express", () => {
    // ASU–CVO 2 kg standard is ₲ 67.200 → express × 1.8 = ₲ 120.960
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: true });
    expect(q.total.format()).toBe("₲ 120.960");
  });

  it("never quotes below the minimum", () => {
    // ASU–CVO 0.1 kg would be ₲ 43.200 + ₲ 1.200 = ₲ 44.400 < ₲ 60.000
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 0.1, express: false });
    expect(q.total.format()).toBe("₲ 60.000");
  });

  it("works in both directions of a leg", () => {
    const there = quote({ origin: "ASU", destination: "CDE", weightKg: 2, express: false });
    const back = quote({ origin: "CDE", destination: "ASU", weightKg: 2, express: false });
    expect(back.total).toStrictEqual(there.total);
  });

  it("rejects unknown corridors and silly weights", () => {
    expect(() => quote({ origin: "ASU", destination: "PJC", weightKg: -1, express: false })).toThrow(QuoteError);
    expect(() => quote({ origin: "CVO", destination: "ENY", weightKg: 1, express: false })).toThrow(UnknownCorridorError);
  });

  it("lets a rate book be swapped", () => {
    const expensive: typeof DEFAULT_RATES = {
      ...DEFAULT_RATES,
      minimum: Money.pyg(500_000),
    };
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: false }, expensive);
    expect(q.total.format()).toBe("₲ 500.000");
  });
});

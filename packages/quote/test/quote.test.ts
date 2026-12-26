import { describe, expect, it } from "vitest";
import { CORRIDORS, findCorridor, UnknownCorridorError } from "@tapir/core";
import { Money } from "@tapir/core";
import { quote, quoteUsd, QuoteError, DEFAULT_RATES } from "../src/quote/engine.js";

describe("corridors", () => {
  it("finds every leg in both directions", () => {
    for (const corridor of CORRIDORS) {
      expect(findCorridor(corridor.origin, corridor.destination)).toBe(corridor);
      expect(findCorridor(corridor.destination, corridor.origin)).toBe(corridor);
    }
  });

  it("finds the LUC-3 legs with their distances and remote flags", () => {
    expect(findCorridor("SDG", "ASU")).toMatchObject({ distanceKm: 410, transitHours: 6.5, remote: true, crossBorder: false });
    expect(findCorridor("PJC", "CVO")).toMatchObject({ distanceKm: 404, transitHours: 6, remote: true, crossBorder: true });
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
    // fuel 6% of ₲ 67.200 → +₲ 4.032
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: false });
    expect(q.base.format()).toBe("₲ 43.200");
    expect(q.weightCharge.format()).toBe("₲ 24.000");
    expect(q.total.format()).toBe("₲ 71.232");
    expect(q.surcharges.map((s) => s.label)).toEqual(["fuel"]);
    expect(q.insurance.format()).toBe("₲ 0");
  });

  it("surcharges the remote legs", () => {
    // ASU–CDE: 327 km → base ₲ 62.700, remote +₲ 25.000, 2 kg +₲ 24.000
    // fuel 6% of ₲ 111.700 → +₲ 6.702
    const q = quote({ origin: "ASU", destination: "CDE", weightKg: 2, express: false });
    expect(q.total.format()).toBe("₲ 118.402");
    expect(q.surcharges.map((s) => s.label)).toEqual(["remote leg", "fuel"]);
  });

  it("multiplies the whole freight subtotal for express", () => {
    // ASU–CVO 2 kg standard freight is ₲ 71.232 → express × 1.8 = ₲ 128.218
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: true });
    expect(q.total.format()).toBe("₲ 128.218");
  });

  it("never quotes freight below the minimum", () => {
    // ASU–CVO 0.1 kg: ₲ 43.200 + ₲ 1.200 + fuel = ₲ 47.064 < ₲ 60.000
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 0.1, express: false });
    expect(q.total.format()).toBe("₲ 60.000");
  });

  it("charges weight in bands, each band at its own rate", () => {
    // 5 kg at ₲ 12.000 = ₲ 60.000
    expect(quote({ origin: "ASU", destination: "CVO", weightKg: 5, express: false }).weightCharge.format()).toBe("₲ 60.000");
    // 5 kg at ₲ 12.000 + 5 kg at ₲ 10.000 = ₲ 110.000
    expect(quote({ origin: "ASU", destination: "CVO", weightKg: 10, express: false }).weightCharge.format()).toBe("₲ 110.000");
    // 5 at ₲ 12.000 + 15 at ₲ 10.000 + 10 at ₲ 8.000 = ₲ 290.000
    expect(quote({ origin: "ASU", destination: "CVO", weightKg: 30, express: false }).weightCharge.format()).toBe("₲ 290.000");
  });

  it("prices fractional kilos inside a band", () => {
    // 5.5 kg: 5 at ₲ 12.000 + 0.5 at ₲ 10.000 = ₲ 65.000
    expect(quote({ origin: "ASU", destination: "CVO", weightKg: 5.5, express: false }).weightCharge.format()).toBe("₲ 65.000");
  });

  it("insures the declared value at 1.5%, never below the insurance minimum", () => {
    // ₲ 2.000.000 × 1.5% = ₲ 30.000, on top of the ₲ 71.232 freight
    const insured = quote({
      origin: "ASU",
      destination: "CVO",
      weightKg: 2,
      express: false,
      declaredValue: Money.pyg(2_000_000),
    });
    expect(insured.insurance.format()).toBe("₲ 30.000");
    expect(insured.total.format()).toBe("₲ 101.232");

    // ₲ 100.000 × 1.5% = ₲ 1.500, lifted to the ₲ 10.000 minimum
    const small = quote({
      origin: "ASU",
      destination: "CVO",
      weightKg: 2,
      express: false,
      declaredValue: Money.pyg(100_000),
    });
    expect(small.insurance.format()).toBe("₲ 10.000");
  });

  it("does not multiply insurance by express", () => {
    // freight ₲ 128.218 express + insurance ₲ 30.000 (not ₲ 54.000)
    const q = quote({
      origin: "ASU",
      destination: "CVO",
      weightKg: 2,
      express: true,
      declaredValue: Money.pyg(2_000_000),
    });
    expect(q.total.format()).toBe("₲ 158.218");
  });

  it("refuses a declared value that is not in guaraníes", () => {
    expect(() =>
      quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: false, declaredValue: Money.usd(100) }),
    ).toThrow(QuoteError);
  });

  it("quotes in dollars in the same call", () => {
    // ₲ 71.232 at 7.850 ₲/USD = $ 9.07 (9.0744…)
    const q = quoteUsd({ origin: "ASU", destination: "CVO", weightKg: 2, express: false }, 7_850);
    expect(q.total.format()).toBe("₲ 71.232");
    expect(q.totalUsd.format()).toBe("$ 9.07");
  });

  it("works in both directions of a leg", () => {
    const there = quote({ origin: "ASU", destination: "CDE", weightKg: 2, express: false });
    const back = quote({ origin: "CDE", destination: "ASU", weightKg: 2, express: false });
    expect(back.total).toStrictEqual(there.total);
  });

  it("prices SDG–ASU the same in both directions, remote surcharge included", () => {
    // 410 km → base ₲ 71.000 + 2 kg ₲ 24.000 + remote ₲ 25.000 = ₲ 120.000
    // fuel 6% of ₲ 120.000 → +₲ 7.200
    const there = quote({ origin: "SDG", destination: "ASU", weightKg: 2, express: false });
    const back = quote({ origin: "ASU", destination: "SDG", weightKg: 2, express: false });
    expect(there.total.format()).toBe("₲ 127.200");
    expect(back.total).toStrictEqual(there.total);
    expect(there.surcharges.map((s) => s.label)).toEqual(["remote leg", "fuel"]);
  });

  it("prices PJC–CVO the same in both directions, remote surcharge included", () => {
    // 404 km → base ₲ 70.400 + 2 kg ₲ 24.000 + remote ₲ 25.000 = ₲ 119.400
    // fuel 6% of ₲ 119.400 → +₲ 7.164
    const there = quote({ origin: "PJC", destination: "CVO", weightKg: 2, express: false });
    const back = quote({ origin: "CVO", destination: "PJC", weightKg: 2, express: false });
    expect(there.total.format()).toBe("₲ 126.564");
    expect(back.total).toStrictEqual(there.total);
    expect(there.surcharges.map((s) => s.label)).toEqual(["remote leg", "fuel"]);
  });

  it("rejects unknown corridors and silly weights", () => {
    expect(() => quote({ origin: "ASU", destination: "PJC", weightKg: -1, express: false })).toThrow(QuoteError);
    expect(() => quote({ origin: "CVO", destination: "ENY", weightKg: 1, express: false })).toThrow(UnknownCorridorError);
  });

  it("charges a flat envelope fare at 0.5 kg, with no weight charge", () => {
    // ASU–CVO 0.5 kg: envelope ₲ 45.000 flat, no weight charge; the ₲ 60.000 minimum applies
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 0.5, express: false });
    expect(q.base.format()).toBe("₲ 45.000");
    expect(q.weightCharge.format()).toBe("₲ 0");
    expect(q.total.format()).toBe("₲ 60.000");
  });

  it("switches to base plus weight just above the envelope limit, at 0.51 kg", () => {
    // ASU–CVO 0.51 kg: base ₲ 43.200 + 0.51 kg at ₲ 12.000 = ₲ 6.120
    const q = quote({ origin: "ASU", destination: "CVO", weightKg: 0.51, express: false });
    expect(q.base.format()).toBe("₲ 43.200");
    expect(q.weightCharge.format()).toBe("₲ 6.120");
  });

  it("keeps the remote surcharge and express on envelopes", () => {
    // SDG–ASU 0.5 kg: envelope ₲ 45.000 + remote ₲ 25.000 = ₲ 70.000; fuel 6% → ₲ 74.200
    // express × 1.8 = ₲ 133.560
    const q = quote({ origin: "SDG", destination: "ASU", weightKg: 0.5, express: true });
    expect(q.total.format()).toBe("₲ 133.560");
    expect(q.surcharges.map((s) => s.label)).toEqual(["remote leg", "fuel"]);
  });

  it("prices envelopes the same in both directions of a leg", () => {
    const there = quote({ origin: "SDG", destination: "ASU", weightKg: 0.5, express: false });
    const back = quote({ origin: "ASU", destination: "SDG", weightKg: 0.5, express: false });
    expect(back.total).toStrictEqual(there.total);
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

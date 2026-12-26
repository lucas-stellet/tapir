import { describe, expect, it } from "vitest";
import { declare, DeclarationError } from "../src/customs/declaration.js";
import { customsDocuments } from "../src/customs/documents.js";
import { classifyRegime, isDutyExempt, OutsideRegimeError } from "../src/customs/regime.js";
import { Money } from "../src/domain/money.js";

const RATE = 7850;

describe("courier regime tiers", () => {
  it("clears up to US$ 100 as IRE2, duty-exempt", () => {
    expect(classifyRegime(Money.usd(0.01), false)).toBe("IRE2");
    expect(classifyRegime(Money.usd(100), false)).toBe("IRE2");
    expect(isDutyExempt("IRE2")).toBe(true);
  });

  it("clears above US$ 100 up to US$ 1.000 as IRE3, duty due", () => {
    expect(classifyRegime(Money.usd(100.01), false)).toBe("IRE3");
    expect(classifyRegime(Money.usd(1000), false)).toBe("IRE3");
    expect(isDutyExempt("IRE3")).toBe(false);
  });

  it("clears the same band through a broker as IRE4", () => {
    expect(classifyRegime(Money.usd(500), true)).toBe("IRE4");
    expect(classifyRegime(Money.usd(50), true)).toBe("IRE2");
  });

  it("refuses anything above US$ 1.000: outside the courier regime", () => {
    expect(() => classifyRegime(Money.usd(1000.01), false)).toThrow(OutsideRegimeError);
  });

  it("refuses guaraní values, since the regime is valued in dollars", () => {
    expect(() => classifyRegime(Money.pyg(500_000), false)).toThrow(/valued in USD/);
  });
});

describe("customs documents", () => {
  it("lists the base paperwork for every tier", () => {
    const docs = customsDocuments("IRE2");
    expect(docs).toContain("Guía de remesa expresa emitida por la empresa courier");
    expect(docs).toContain("Declaración simplificada IRE2");
    expect(docs).not.toContain("Constancia de pago de tributos aduaneros");
  });

  it("adds the duty receipt for tiers that pay duty, and the broker for IRE4", () => {
    expect(customsDocuments("IRE3")).toContain("Constancia de pago de tributos aduaneros");
    expect(customsDocuments("IRE3")).not.toContain("Despachante de aduanas habilitado");
    expect(customsDocuments("IRE4")).toContain("Despachante de aduanas habilitado");
  });
});

describe("simplified declaration", () => {
  it("values a small parcel in guaraníes and charges 10% IVA on it", () => {
    // US$ 50 × 7.850 = ₲ 392.500; IVA 10% = ₲ 39.250
    const d = declare({
      shipmentId: "CDE-012345",
      origin: "CDE",
      destination: "ASU",
      pygPerUsd: RATE,
      items: [{ description: "Auriculares", quantity: 1, unitFob: Money.usd(50) }],
    });
    expect(d.tier).toBe("IRE2");
    expect(d.dutyExempt).toBe(true);
    expect(d.fobPyg.format()).toBe("₲ 392.500");
    expect(d.ivaPyg.format()).toBe("₲ 39.250");
    expect(d.lines[0]!.iva).toBe("standard");
  });

  it("charges the 5% reduced rate on items that qualify for it", () => {
    // US$ 200 × 7.850 = ₲ 1.570.000; IVA 5% = ₲ 78.500
    const d = declare({
      shipmentId: "CDE-012345",
      origin: "CDE",
      destination: "ASU",
      pygPerUsd: RATE,
      items: [{ description: "Libros", quantity: 1, unitFob: Money.usd(200), iva: "reduced" }],
    });
    expect(d.tier).toBe("IRE3");
    expect(d.dutyExempt).toBe(false);
    expect(d.ivaPyg.format()).toBe("₲ 78.500");
    expect(d.documents).toContain("Constancia de pago de tributos aduaneros");
  });

  it("sums mixed lines, each at its own rate", () => {
    // 2 × US$ 60 at 10% = US$ 120 → ₲ 942.000, IVA ₲ 94.200
    // 1 × US$ 40 at 5%  = ₲ 314.000, IVA ₲ 15.700
    const d = declare({
      shipmentId: "CDE-012345",
      origin: "CDE",
      destination: "ASU",
      pygPerUsd: RATE,
      items: [
        { description: "Zapatillas", quantity: 2, unitFob: Money.usd(60) },
        { description: "Yerba", quantity: 1, unitFob: Money.usd(40), iva: "reduced" },
      ],
    });
    expect(d.fob.format()).toBe("$ 160.00");
    expect(d.fobPyg.format()).toBe("₲ 1.256.000");
    expect(d.lines[0]!.ivaPyg.format()).toBe("₲ 94.200");
    expect(d.lines[1]!.ivaPyg.format()).toBe("₲ 15.700");
    expect(d.ivaPyg.format()).toBe("₲ 109.900");
  });

  it("uses the broker tier when a broker files a parcel in the 100–1.000 band", () => {
    const d = declare({
      shipmentId: "CDE-012345",
      origin: "CDE",
      destination: "ASU",
      pygPerUsd: RATE,
      withBroker: true,
      items: [{ description: "Taladro", quantity: 1, unitFob: Money.usd(300) }],
    });
    expect(d.tier).toBe("IRE4");
    expect(d.documents).toContain("Despachante de aduanas habilitado");
  });

  it("refuses a leg that does not cross a border", () => {
    expect(() =>
      declare({
        shipmentId: "ASU-012345",
        origin: "ASU",
        destination: "CVO",
        pygPerUsd: RATE,
        items: [{ description: "Café", quantity: 1, unitFob: Money.usd(10) }],
      }),
    ).toThrow(DeclarationError);
  });

  it("refuses bad items: empty lists, zero values, bad quantities, guaraní values", () => {
    const base = { shipmentId: "CDE-012345", origin: "CDE" as const, destination: "ASU" as const, pygPerUsd: RATE };
    expect(() => declare({ ...base, items: [] })).toThrow(/at least one item/);
    expect(() => declare({ ...base, items: [{ description: "X", quantity: 1, unitFob: Money.usd(0) }] })).toThrow(/positive FOB/);
    expect(() => declare({ ...base, items: [{ description: "X", quantity: 1.5, unitFob: Money.usd(5) }] })).toThrow(/whole number/);
    expect(() => declare({ ...base, items: [{ description: " ", quantity: 1, unitFob: Money.usd(5) }] })).toThrow(/description/);
    expect(() => declare({ ...base, items: [{ description: "X", quantity: 1, unitFob: Money.pyg(5000) }] })).toThrow(/positive FOB/);
  });

  it("refuses values above the regime limit", () => {
    expect(() =>
      declare({
        shipmentId: "CDE-012345",
        origin: "CDE",
        destination: "ASU",
        pygPerUsd: RATE,
        items: [{ description: "Televisor", quantity: 1, unitFob: Money.usd(1200) }],
      }),
    ).toThrow(OutsideRegimeError);
  });
});

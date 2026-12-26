import { describe, expect, it } from "vitest";
import { convert, Money } from "../src/domain/money.js";

describe("Money", () => {
  it("keeps guaraníes whole — they have no fractional unit", () => {
    expect(Money.pyg(45_000).minor).toBe(45_000n);
    // half a guaraní rounds up: there is no ₲ 45.000,50
    expect(Money.pyg(45_000.5).minor).toBe(45_001n);
    expect(Money.pyg(45_000.4).minor).toBe(45_000n);
  });

  it("keeps the dollar's two decimals", () => {
    expect(Money.usd(12.5).minor).toBe(1250n);
    expect(Money.usd(12.345).format()).toBe("$ 12.35");
  });

  it("formats the Paraguayan way, dots for thousands", () => {
    expect(Money.pyg(97_500).format()).toBe("₲ 97.500");
    expect(Money.pyg(1_234_567).format()).toBe("₲ 1.234.567");
    expect(Money.usd(1_250.4).format()).toBe("$ 1.250.40");
  });

  it("refuses to mix currencies", () => {
    expect(() => Money.pyg(1).add(Money.usd(1))).toThrow("currency mismatch");
    expect(() => Money.pyg(1).compareTo(Money.usd(1))).toThrow("currency mismatch");
  });

  it("adds, subtracts and compares", () => {
    const a = Money.pyg(30_000);
    const b = Money.pyg(15_000);
    expect(a.add(b).minor).toBe(45_000n);
    expect(a.sub(b).minor).toBe(15_000n);
    expect(b.compareTo(a)).toBe(-1);
    expect(Money.zero("PYG").isZero()).toBe(true);
  });

  it("multiplies half-up, never inventing guaraní decimals", () => {
    // ₲ 45.001 × 1.8 = ₡ 81.001,8 → ₲ 81.002
    expect(Money.pyg(45_001).multiply(1.8).minor).toBe(81_002n);
    // dollars: $ 12.51 × 1.8 = $ 22.518 → $ 22.52
    expect(Money.usd(12.51).multiply(1.8).format()).toBe("$ 22.52");
    expect(() => Money.pyg(10).multiply(-1)).toThrow();
  });

  it("refuses negative money", () => {
    expect(() => Money.pyg(-1)).toThrow("negative");
  });
});

describe("convert", () => {
  it("converts USD to whole guaraníes", () => {
    // $ 12.50 at ₲ 7.800 = ₲ 97.500
    expect(convert(Money.usd(12.5), "PYG", 7800).format()).toBe("₲ 97.500");
  });

  it("converts PYG to dollars with cents, half-up", () => {
    expect(convert(Money.pyg(97_500), "USD", 7800).format()).toBe("$ 12.50");
    // ₲ 100.001 at 7.800 = $ 12.820,64… → $ 12.82 (₲ 100.001×100/7800 = 1282.0653 → 1282 cents)
    expect(convert(Money.pyg(100_001), "USD", 7800).format()).toBe("$ 12.82");
  });

  it("is a no-op when the currency matches", () => {
    expect(convert(Money.pyg(1), "PYG", 7800).minor).toBe(1n);
  });

  it("rejects nonsense rates", () => {
    expect(() => convert(Money.usd(1), "PYG", 0)).toThrow();
    expect(() => convert(Money.usd(1), "PYG", Number.NaN)).toThrow();
  });
});

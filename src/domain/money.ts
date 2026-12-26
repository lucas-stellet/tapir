/**
 * Money for the Paraguayan market.
 *
 * Two currencies only: the guaraní (PYG) and the US dollar (USD). Amounts are
 * stored in minor units as integers. The guaraní has no fractional unit in
 * everyday use — ₲ 45.000 is a whole amount — so PYG amounts are always whole
 * guaraníes and never gain decimals through arithmetic. The dollar keeps its
 * two.
 *
 * Rounding is half-up, and only at the last step of a computation.
 */

export type Currency = "PYG" | "USD";

const MINOR_UNITS: Record<Currency, bigint> = { PYG: 1n, USD: 100n };

export class Money {
  readonly minor: bigint;
  readonly currency: Currency;

  private constructor(minor: bigint, currency: Currency) {
    if (minor < 0n) throw new Error(`money cannot be negative: ${minor}`);
    this.minor = minor;
    this.currency = currency;
  }

  static fromMajor(amount: number, currency: Currency): Money {
    if (!Number.isFinite(amount)) throw new Error(`not a finite amount: ${amount}`);
    const minor = BigInt(Math.round(amount * Number(MINOR_UNITS[currency])));
    return new Money(minor, currency);
  }

  /** Whole guaraníes. */
  static pyg(guaranies: number): Money {
    return Money.fromMajor(guaranies, "PYG");
  }

  /** Dollars with cents. */
  static usd(dollars: number): Money {
    return Money.fromMajor(dollars, "USD");
  }

  static zero(currency: Currency): Money {
    return new Money(0n, currency);
  }

  /** Build from minor units — internal arithmetic only, never user input. */
  static of(minor: bigint, currency: Currency): Money {
    return new Money(minor, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minor + other.minor, this.currency);
  }

  sub(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minor - other.minor, this.currency);
  }

  /** Multiply by a factor, rounding half-up to the currency's minor unit. */
  multiply(factor: number): Money {
    if (!Number.isFinite(factor) || factor < 0) throw new Error(`not a valid factor: ${factor}`);
    const F = 1000n;
    const scaled = roundDiv(this.minor * toBigInt(factor * 1000), F);
    return new Money(scaled, this.currency);
  }

  isZero(): boolean {
    return this.minor === 0n;
  }

  compareTo(other: Money): number {
    this.assertSameCurrency(other);
    return this.minor < other.minor ? -1 : this.minor > other.minor ? 1 : 0;
  }

  /** ₲ 45.000 or $ 12.50 — dot as the Paraguayan thousands separator. */
  format(): string {
    if (this.currency === "PYG") return `₲ ${groupDigits(this.minor)}`;
    const cents = this.minor % 100n;
    const dollars = this.minor / 100n;
    return `$ ${groupDigits(dollars)}.${cents.toString().padStart(2, "0")}`;
  }

  major(): number {
    return Number(this.minor) / Number(MINOR_UNITS[this.currency]);
  }

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new Error(`currency mismatch: ${this.currency} vs ${other.currency}`);
    }
  }
}

/**
 * Convert between the two currencies using the day's PYG-per-USD rate.
 * USD→PYG lands on a whole guaraní, as it must; PYG→USD keeps cents.
 */
export function convert(money: Money, to: Currency, pygPerUsd: number): Money {
  if (money.currency === to) return money;
  if (!Number.isFinite(pygPerUsd) || pygPerUsd <= 0) {
    throw new Error(`not a valid PYG/USD rate: ${pygPerUsd}`);
  }
  if (money.currency === "USD" && to === "PYG") {
    // guaraníes = dollar cents × rate / 100
    return Money.of(roundDiv(money.minor * toBigInt(pygPerUsd), 100n), "PYG");
  }
  // dollar cents = guaraníes × 100 / rate
  return Money.of(roundDiv(money.minor * 100n, toBigInt(pygPerUsd)), "USD");
}

/** Half-up integer division, for non-negative values. */
function roundDiv(value: bigint, divisor: bigint): bigint {
  return (value * 2n + divisor) / (2n * divisor);
}

function toBigInt(value: number): bigint {
  return BigInt(Math.round(value));
}

function groupDigits(digits: bigint): string {
  const text = digits.toString();
  let out = "";
  for (let i = text.length - 1, count = 0; i >= 0; i--, count++) {
    out = text[i]! + out;
    if (count % 3 === 2 && i > 0) out = "." + out;
  }
  return out;
}

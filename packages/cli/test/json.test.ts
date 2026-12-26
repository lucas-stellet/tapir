import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Money } from "@tapir/core";
import { quote, quoteUsd } from "@tapir/quote";
import { quoteToJson } from "../src/json.js";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const run = (...args: string[]) =>
  JSON.parse(execFileSync(process.execPath, ["--import", "tsx", cli, ...args], { encoding: "utf8" }));

describe("quoteToJson", () => {
  it("serialises a PYG quote with amounts as whole guaraníes", () => {
    const json = quoteToJson(quote({ origin: "ASU", destination: "CVO", weightKg: 2, express: false }));
    expect(json).toEqual({
      corridor: { origin: "ASU", destination: "CVO", distanceKm: 132, remote: false },
      weightKg: 2,
      express: false,
      base: { currency: "PYG", amount: 43200 },
      weightCharge: { currency: "PYG", amount: 24000 },
      surcharges: [{ label: "fuel", amount: { currency: "PYG", amount: 4032 } }],
      insurance: { currency: "PYG", amount: 0 },
      total: { currency: "PYG", amount: 71232 },
    });
    expect(json).not.toHaveProperty("totalUsd");
  });

  it("includes the USD total with cents when the quote is converted", () => {
    const json = quoteToJson(quoteUsd({ origin: "ASU", destination: "CVO", weightKg: 2, express: false }, 7850));
    expect(json.total).toEqual({ currency: "PYG", amount: 71232 });
    expect(json.totalUsd).toEqual({ currency: "USD", amount: 9.07 });
  });

  it("lists the remote surcharge and insurance when declared", () => {
    const json = quoteToJson({
      ...quote({ origin: "ASU", destination: "CDE", weightKg: 2, express: true, declaredValue: Money.pyg(2_000_000) }),
    });
    expect(json.corridor.remote).toBe(true);
    expect(json.express).toBe(true);
    expect(json.surcharges.map((s) => s.label)).toEqual(["remote leg", "fuel"]);
    expect(json.insurance).toEqual({ currency: "PYG", amount: 30000 });
  });
});

describe("quote --json", () => {
  it("prints the quote object as JSON on stdout", () => {
    const json = run("quote", "ASU", "CVO", "2", "--json");
    expect(json.total).toEqual({ currency: "PYG", amount: 71232 });
    expect(json).not.toHaveProperty("totalUsd");
  });

  it("includes totalUsd when --usd is given", () => {
    const json = run("quote", "ASU", "CVO", "2", "--usd", "7850", "--json");
    expect(json.totalUsd).toEqual({ currency: "USD", amount: 9.07 });
  });

  it("accepts --json before the positional arguments", () => {
    const json = run("quote", "--json", "ASU", "CVO", "2");
    expect(json.weightKg).toBe(2);
  });
});

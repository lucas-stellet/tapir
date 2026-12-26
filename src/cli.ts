#!/usr/bin/env node
/**
 * tapir quote — the desk clerk's one-liner.
 *
 *   npm run cli -- quote ASU CDE 2.4
 *   npm run cli -- quote ASU ENY 0.3 --express
 *   npm run cli -- quote ASU CDE 2.4 --usd 7850
 *   npm run cli -- quote ASU CDE 2.4 --usd 7850 --declared-usd 300
 */

import { quote, quoteUsd, type QuoteRequest } from "./quote/engine.js";
import { CITY_NAMES, type CityCode } from "./domain/corridor.js";
import { convert, Money } from "./domain/money.js";

interface CliArgs {
  origin: CityCode;
  destination: CityCode;
  weightKg: number;
  express: boolean;
  usdRate: number | undefined;
  declaredUsd: number | undefined;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const positional: string[] = [];
  let express = false;
  let usdRate: number | undefined;
  let declaredUsd: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--express") express = true;
    else if (arg === "--usd") {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value <= 0) throw new Error("--usd needs a positive rate");
      usdRate = value;
    } else if (arg === "--declared-usd") {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value <= 0) throw new Error("--declared-usd needs a positive amount");
      declaredUsd = value;
    } else positional.push(arg);
  }

  const [origin, destination, weight] = positional as [string?, string?, string?];
  if (origin === undefined || destination === undefined || weight === undefined) {
    throw new Error("usage: quote <ORIGIN> <DESTINATION> <WEIGHT_KG> [--express] [--usd RATE] [--declared-usd AMOUNT]");
  }
  const cityCode = (code: string): CityCode => {
    if (!(code in CITY_NAMES)) throw new Error(`unknown city: ${code} (known: ${Object.keys(CITY_NAMES).join(", ")})`);
    return code as CityCode;
  };
  const weightKg = Number(weight);
  if (!Number.isFinite(weightKg) || weightKg <= 0) throw new Error("weight must be positive");

  if (declaredUsd !== undefined && usdRate === undefined) throw new Error("--declared-usd needs --usd RATE");

  return { origin: cityCode(origin), destination: cityCode(destination), weightKg, express, usdRate, declaredUsd };
}

function main(): void {
  const argv = process.argv.slice(2);
  const [command, ...rest] = argv;
  if (command !== "quote") {
    throw new Error(`unknown command: ${command ?? "(none)"} — try: quote <ORIGIN> <DESTINATION> <WEIGHT_KG> [--express] [--usd RATE] [--declared-usd AMOUNT]`);
  }
  const args = parseArgs(rest);
  const request: QuoteRequest = {
    origin: args.origin,
    destination: args.destination,
    weightKg: args.weightKg,
    express: args.express,
    ...(args.declaredUsd !== undefined && args.usdRate !== undefined
      ? { declaredValue: convert(Money.usd(args.declaredUsd), "PYG", args.usdRate) }
      : {}),
  };
  const result = args.usdRate !== undefined
    ? quoteUsd(request, args.usdRate)
    : { ...quote(request), totalUsd: undefined };

  const line = (label: string, value: string) => `${label.padEnd(16)} ${value}`;
  console.log(line("corridor", `${args.origin} → ${args.destination} (${result.corridor.distanceKm} km)`));
  console.log(line("weight", `${args.weightKg} kg${args.express ? ", express" : ""}`));
  console.log(line("base fare", result.base.format()));
  console.log(line("weight charge", result.weightCharge.format()));
  for (const surcharge of result.surcharges) {
    console.log(line(`+ ${surcharge.label}`, surcharge.amount.format()));
  }
  if (!result.insurance.isZero()) console.log(line("+ insurance", result.insurance.format()));
  const usd = result.totalUsd !== undefined ? ` (${result.totalUsd.format()})` : "";
  console.log(line("TOTAL", `${result.total.format()}${usd}`));
}

main();

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { quote } from "../src/quote/engine.js";

const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");

describe("README quickstart", () => {
  it("documents the total the CLI prints for quote ASU CDE 2.4", () => {
    const documented = readme.match(/quote ASU CDE 2\.4\s+# (₲ [\d.]+)/);
    expect(documented?.[1]).toBeDefined();
    const printed = quote({ origin: "ASU", destination: "CDE", weightKg: 2.4, express: false }).total.format();
    expect(documented![1]).toBe(printed);
  });
});

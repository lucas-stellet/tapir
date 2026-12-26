import { describe, expect, it } from "vitest";
import { quote } from "../src/quote/engine.js";
import { QuoteAgent } from "../src/agents/quote-agent.js";
import { ScriptedPrompter } from "./support/scripted-prompter.js";

describe("QuoteAgent", () => {
  it("prices the leg with the domain engine and takes the note from the model", async () => {
    const prompter = new ScriptedPrompter(['{"note": "Listo, sale hoy."}']);
    const agent = new QuoteAgent(prompter);

    const output = await agent.run({ origin: "ASU", destination: "CDE", weightKg: 2.4, express: false });
    const expected = quote({ origin: "ASU", destination: "CDE", weightKg: 2.4, express: false });

    expect(output.total).toEqual({ currency: "PYG", minor: expected.total.minor.toString(), display: expected.total.format() });
    expect(output.surcharges.map((s) => s.label)).toEqual(expected.surcharges.map((s) => s.label));
    expect(output.surcharges.map((s) => s.amount.minor)).toEqual(expected.surcharges.map((s) => s.amount.minor.toString()));
    expect(output.note).toBe("Listo, sale hoy.");
    expect(prompter.prompts[0]).toContain(`total: ${expected.total.format()}`);
  });

  it("reports and prompts with the requested direction on a reverse-order leg", async () => {
    const prompter = new ScriptedPrompter(['{"note": "Listo."}']);
    const output = await new QuoteAgent(prompter).run({ origin: "CVO", destination: "ASU", weightKg: 1, express: false });
    const forward = quote({ origin: "ASU", destination: "CVO", weightKg: 1, express: false });

    expect(output.corridor).toEqual({ origin: "CVO", destination: "ASU", distanceKm: forward.corridor.distanceKm });
    expect(output.total.minor).toBe(forward.total.minor.toString());
    expect(prompter.prompts[0]).toContain("CVO to ASU");
  });

  it("refuses bad input without asking the model", async () => {
    const prompter = new ScriptedPrompter([]);
    const agent = new QuoteAgent(prompter);

    await expect(agent.run({ origin: "XXX", destination: "CDE", weightKg: 1 })).rejects.toThrow("origin must be one of");
    await expect(agent.run({ origin: "ASU", destination: "CDE", weightKg: -1 })).rejects.toThrow("weightKg");
    await expect(agent.run("ASU")).rejects.toThrow("quote input must be an object");
    expect(prompter.prompts).toEqual([]);
  });

  it("refuses a leg the domain does not quote, without retrying", async () => {
    const prompter = new ScriptedPrompter([]);
    const agent = new QuoteAgent(prompter);

    await expect(agent.run({ origin: "ASU", destination: "ASU", weightKg: 1 })).rejects.toThrow("no corridor");
    expect(prompter.prompts).toEqual([]);
  });

  it("rejects a note the model did not write as JSON", async () => {
    const agent = new QuoteAgent(new ScriptedPrompter(["Sure, here it is"]));
    await expect(agent.run({ origin: "ASU", destination: "CVO", weightKg: 1, express: true })).rejects.toThrow("not JSON");
  });
});

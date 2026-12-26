import { describe, expect, it } from "vitest";
import { CustomsAgent } from "../src/agents/customs-agent.js";
import { ScriptedPrompter } from "./support/scripted-prompter.js";

describe("CustomsAgent", () => {
  it("needs no paperwork on a domestic leg and does not ask the model", async () => {
    const prompter = new ScriptedPrompter([]);
    const output = await new CustomsAgent(prompter).run({ origin: "ASU", destination: "CVO", weightKg: 3 });

    expect(output).toEqual({ corridor: { origin: "ASU", destination: "CVO" }, required: false, documents: [] });
    expect(prompter.prompts).toEqual([]);
  });

  it("lists the documents for a cross-border leg from the model", async () => {
    const prompter = new ScriptedPrompter(['{"documents": ["Factura comercial", " Lista de empaque "]}']);
    const output = await new CustomsAgent(prompter).run({ origin: "CDE", destination: "SDG", weightKg: 1.2 });

    expect(output.required).toBe(true);
    expect(output.documents).toEqual(["Factura comercial", "Lista de empaque"]);
    expect(prompter.prompts[0]).toContain("CDE to SDG");
  });

  it("keeps the requested direction on a reverse-order cross-border leg", async () => {
    const prompter = new ScriptedPrompter(['{"documents": ["Factura comercial"]}']);
    const output = await new CustomsAgent(prompter).run({ origin: "SDG", destination: "CDE", weightKg: 1 });

    expect(output.corridor).toEqual({ origin: "SDG", destination: "CDE" });
    expect(prompter.prompts[0]).toContain("SDG to CDE");
    expect(prompter.prompts[0]).not.toContain("CDE to SDG");
  });

  it("refuses a pair of cities with no corridor, without asking the model", async () => {
    const prompter = new ScriptedPrompter([]);
    await expect(new CustomsAgent(prompter).run({ origin: "ASU", destination: "SDG", weightKg: 1 })).rejects.toThrow(
      "no corridor between ASU and SDG",
    );
    expect(prompter.prompts).toEqual([]);
  });
});

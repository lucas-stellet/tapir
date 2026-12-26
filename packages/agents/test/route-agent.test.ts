import { describe, expect, it } from "vitest";
import { RouteAgent } from "../src/agents/route-agent.js";
import { ScriptedPrompter } from "./support/scripted-prompter.js";

describe("RouteAgent", () => {
  it("accepts a path over real legs and sums its distance and hours", async () => {
    const agent = new RouteAgent(new ScriptedPrompter(['{"path": ["CDE", "ASU", "CVO"]}']));

    const output = await agent.run({ origin: "CDE", destination: "CVO" });
    expect(output.path).toEqual(["CDE", "ASU", "CVO"]);
    expect(output.legs.map((l) => `${l.origin}-${l.destination}`)).toEqual(["ASU-CDE", "ASU-CVO"]);
    expect(output.distanceKm).toBe(327 + 132);
    expect(output.transitHours).toBe(5 + 2.5);
  });

  it("refuses a path with a hop that is not a leg, without retrying the same question", async () => {
    const agent = new RouteAgent(new ScriptedPrompter(['{"path": ["ASU", "SDG"]}']));
    await expect(agent.run({ origin: "ASU", destination: "SDG" })).rejects.toThrow("no leg between ASU and SDG");
  });

  it("refuses a path that does not run between the requested ends", async () => {
    const agent = new RouteAgent(new ScriptedPrompter(['{"path": ["ASU", "CDE"]}']));
    await expect(agent.run({ origin: "ASU", destination: "ENY" })).rejects.toThrow("path must run from ASU to ENY");
  });

  it("refuses a path that revisits a city", async () => {
    const agent = new RouteAgent(new ScriptedPrompter(['{"path": ["ASU", "CVO", "ASU", "CDE"]}']));
    await expect(agent.run({ origin: "ASU", destination: "CDE" })).rejects.toThrow("must not revisit");
  });

  it("refuses the same origin and destination without asking the model", async () => {
    const prompter = new ScriptedPrompter([]);
    await expect(new RouteAgent(prompter).run({ origin: "ASU", destination: "ASU" })).rejects.toThrow("must differ");
    expect(prompter.prompts).toEqual([]);
  });
});

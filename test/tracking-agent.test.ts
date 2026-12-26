import { describe, expect, it } from "vitest";
import { TrackingAgent } from "../src/agents/tracking-agent.js";
import { type Shipment } from "../src/domain/shipment.js";
import { ScriptedPrompter } from "./support/scripted-prompter.js";

const shipment: Shipment = {
  id: "CDE-012345",
  origin: "ASU",
  destination: "CDE",
  weightKg: 2.4,
  express: false,
  createdAt: "2026-12-20T10:00:00Z",
};

describe("TrackingAgent", () => {
  it("replays the log for the status and ETA, and takes the summary from the model", async () => {
    const prompter = new ScriptedPrompter(['{"summary": "Va en camino a Ciudad del Este."}']);
    const agent = new TrackingAgent(prompter);

    const output = await agent.run({
      shipment,
      events: [
        { at: "2026-12-20T10:30:00Z", status: "picked_up", location: "ASU" },
        { at: "2026-12-20T12:00:00Z", status: "in_transit", location: "ASU", note: "salió del depósito" },
      ],
    });

    expect(output).toEqual({
      shipmentId: "CDE-012345",
      status: "in_transit",
      expectedDelivery: "2026-12-20T19:00:00.000Z",
      summary: "Va en camino a Ciudad del Este.",
    });
    expect(prompter.prompts[0]).toContain("salió del depósito");
  });

  it("works on a shipment with no events yet", async () => {
    const output = await new TrackingAgent(new ScriptedPrompter(['{"summary": "Recibido."}'])).run({ shipment, events: [] });
    expect(output.status).toBe("created");
  });

  it("refuses a log that breaks the state machine, without asking the model", async () => {
    const prompter = new ScriptedPrompter([]);
    const agent = new TrackingAgent(prompter);

    await expect(
      agent.run({ shipment, events: [{ at: "2026-12-20T11:00:00Z", status: "delivered", location: "CDE" }] }),
    ).rejects.toThrow("cannot go from created to delivered");
    expect(prompter.prompts).toEqual([]);
  });

  it("refuses an invalid shipment", async () => {
    const agent = new TrackingAgent(new ScriptedPrompter([]));
    await expect(agent.run({ shipment: { ...shipment, id: "cde-1" }, events: [] })).rejects.toThrow("shipment id");
    await expect(agent.run({ shipment: { ...shipment, weightKg: Number.NaN }, events: [] })).rejects.toThrow("weightKg");
  });
});

import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createCrew } from "../src/agents/crew.js";
import {
  AgentRunner,
  FileRunStore,
  MemoryRunStore,
  NoCredentialsError,
  ScriptedAgent,
  type RunRecord,
} from "../src/agents/runner.js";
import { ScriptedPrompter } from "./support/scripted-prompter.js";

describe("createCrew", () => {
  it("registers the four roles on one dispatcher", () => {
    const crew = createCrew({ prompter: new ScriptedPrompter([]) });
    expect(crew.roles()).toEqual(["quote", "route", "customs", "tracking"]);
  });

  it("retries a malformed model reply, then persists the successful run", async () => {
    const store = new MemoryRunStore();
    const prompter = new ScriptedPrompter(["here is your note", '{"documents": ["Factura comercial"]}']);
    const crew = createCrew({ prompter, store, backoffMs: 0 });

    const result = await crew.run("customs", { origin: "CDE", destination: "SDG", weightKg: 1 });

    expect(result).toMatchObject({ role: "customs", ok: true, attempts: 2 });
    expect(store.records).toEqual([
      expect.objectContaining({ id: result.id, role: "customs", ok: true, attempts: 2, input: { origin: "CDE", destination: "SDG", weightKg: 1 } }),
    ]);
  });

  it("persists a failed run with its error and does not retry bad input", async () => {
    const store = new MemoryRunStore();
    const crew = createCrew({ prompter: new ScriptedPrompter([]), store, backoffMs: 0 });

    const result = await crew.run("route", { origin: "ASU", destination: "ASU" });

    expect(result).toMatchObject({ ok: false, attempts: 1 });
    expect(result.error).toContain("must differ");
    expect(store.records[0]).toMatchObject({ id: result.id, ok: false, attempts: 1 });
  });

  it("writes each run as a JSON line that survives a restart", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "tapir-runs-")), "runs", "crew.jsonl");
    const crew = createCrew({ prompter: new ScriptedPrompter(['{"note": "Listo."}']), store: new FileRunStore(path), backoffMs: 0 });

    await crew.run("quote", { origin: "ASU", destination: "CVO", weightKg: 1, express: false });
    await crew.run("quote", { origin: "ASU", destination: "XXX", weightKg: 1 });

    const records = (await readFile(path, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as RunRecord);
    expect(records.map((r) => [r.role, r.ok])).toEqual([
      ["quote", true],
      ["quote", false],
    ]);
    expect(records[0]!.output).toMatchObject({ note: "Listo." });
    expect(Date.parse(records[0]!.finishedAt)).toBeGreaterThanOrEqual(Date.parse(records[0]!.startedAt));
  });
});

const noCredentials = { complete: async () => Promise.reject(new NoCredentialsError("log in to a provider")) };

const shipment = {
  id: "CDE-012345",
  origin: "ASU",
  destination: "CDE",
  weightKg: 2.4,
  express: false,
  createdAt: "2026-12-20T10:00:00Z",
};

describe("createCrew without credentials", () => {
  it("serves each role from its scripted fallback and marks the result degraded", async () => {
    const crew = createCrew({ prompter: noCredentials, backoffMs: 0 });

    const quote = await crew.run("quote", { origin: "ASU", destination: "CDE", weightKg: 2.4, express: false });
    expect(quote).toMatchObject({ role: "quote", ok: true, degraded: true, attempts: 1 });
    expect(quote.output).toMatchObject({ total: { display: expect.any(String) }, note: expect.stringContaining("rate book") });

    const route = await crew.run("route", { origin: "ASU", destination: "CDE" });
    expect(route).toMatchObject({ role: "route", ok: true, degraded: true, output: { path: [] } });
    expect(route.output).toMatchObject({ placeholder: expect.stringContaining("Placeholder") });

    const customs = await crew.run("customs", { origin: "CDE", destination: "SDG", weightKg: 1 });
    expect(customs).toMatchObject({ role: "customs", ok: true, degraded: true, output: { required: null, documents: [] } });
    expect(customs.output).toMatchObject({ placeholder: expect.stringContaining("Placeholder") });

    const tracking = await crew.run("tracking", { shipment, events: [] });
    expect(tracking).toMatchObject({ role: "tracking", ok: true, degraded: true });
    expect(tracking.output).toMatchObject({ shipmentId: "CDE-012345", summary: expect.stringContaining("No model") });
  });

  it("reports the route degraded and the other roles as Pi-capable after a fallback run", async () => {
    const crew = createCrew({ prompter: noCredentials, backoffMs: 0 });
    await crew.run("route", { origin: "ASU", destination: "CDE" });

    expect(crew.health().map((h) => [h.role, h.mode, h.hasFallback, h.lastRunDegraded])).toEqual([
      ["quote", "pi", true, null],
      ["route", "degraded", true, true],
      ["customs", "pi", true, null],
      ["tracking", "pi", true, null],
    ]);
  });

  it("still fails a run with bad input instead of serving the fallback", async () => {
    const crew = createCrew({ prompter: noCredentials, backoffMs: 0 });
    const result = await crew.run("route", { origin: "ASU", destination: "ASU" });
    expect(result).toMatchObject({ ok: false, degraded: false });
    expect(result.error).toContain("must differ");
  });
});

describe("runner health", () => {
  it("reports every role as Pi for a full crew that has not run yet", () => {
    const crew = createCrew({ prompter: new ScriptedPrompter([]) });
    expect(crew.health()).toEqual([
      { role: "quote", mode: "pi", hasFallback: true, lastRunDegraded: null },
      { role: "route", mode: "pi", hasFallback: true, lastRunDegraded: null },
      { role: "customs", mode: "pi", hasFallback: true, lastRunDegraded: null },
      { role: "tracking", mode: "pi", hasFallback: true, lastRunDegraded: null },
    ]);
  });

  it("reports a Pi role as Pi after a normal run", async () => {
    const crew = createCrew({ prompter: new ScriptedPrompter(['{"note": "Listo."}']), backoffMs: 0 });
    await crew.run("quote", { origin: "ASU", destination: "CVO", weightKg: 1, express: false });
    expect(crew.health().find((h) => h.role === "quote")).toEqual({
      role: "quote",
      mode: "pi",
      hasFallback: true,
      lastRunDegraded: false,
    });
  });

  it("marks a role degraded when its last run was served by the scripted fallback", async () => {
    const runner = new AgentRunner({ backoffMs: 0 });
    runner.register(
      new ScriptedAgent("route", async () => {
        throw new NoCredentialsError("log in to a provider");
      }),
      new ScriptedAgent("route", async () => ({ legs: ["ASU-CDE"] })),
    );
    runner.register(new ScriptedAgent("quote", async () => ({ total: "₲ 1" })));

    await runner.run("route", { origin: "ASU", destination: "CDE" });
    expect(runner.health()).toEqual([
      { role: "quote", mode: "pi", hasFallback: false, lastRunDegraded: null },
      { role: "route", mode: "degraded", hasFallback: true, lastRunDegraded: true },
      { role: "customs", mode: "missing", hasFallback: false, lastRunDegraded: null },
      { role: "tracking", mode: "missing", hasFallback: false, lastRunDegraded: null },
    ]);
  });

  it("returns a role to Pi once a later run is not degraded", async () => {
    const runner = new AgentRunner({ backoffMs: 0 });
    let credentials = false;
    runner.register(
      new ScriptedAgent("tracking", async () => {
        if (!credentials) throw new NoCredentialsError("log in to a provider");
        return { status: "in_transit" };
      }),
      new ScriptedAgent("tracking", async () => ({ status: "unknown" })),
    );

    await runner.run("tracking", { id: "CDE-012345" });
    credentials = true;
    await runner.run("tracking", { id: "CDE-012345" });
    expect(runner.health().find((h) => h.role === "tracking")).toMatchObject({ mode: "pi", lastRunDegraded: false });
  });

  it("reports a crew with a missing role", () => {
    const runner = new AgentRunner();
    runner.register(new ScriptedAgent("quote", async () => ({ total: "₲ 1" })));
    expect(runner.health().map((h) => [h.role, h.mode])).toEqual([
      ["quote", "pi"],
      ["route", "missing"],
      ["customs", "missing"],
      ["tracking", "missing"],
    ]);
  });
});

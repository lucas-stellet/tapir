import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createCrew } from "../src/agents/crew.js";
import { FileRunStore, MemoryRunStore, type RunRecord } from "../src/agents/runner.js";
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

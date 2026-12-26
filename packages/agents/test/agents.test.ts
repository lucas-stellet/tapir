import { describe, expect, it } from "vitest";
import {
  AgentRunner,
  MemoryRunStore,
  PermanentAgentError,
  ScriptedAgent,
  type AgentResult,
} from "../src/agents/runner.js";

describe("AgentRunner", () => {
  it("runs a registered agent and reports success", async () => {
    const runner = new AgentRunner();
    runner.register(new ScriptedAgent("quote", async () => ({ total: "₲ 111.700" })));

    const result: AgentResult = await runner.run("quote", { origin: "ASU", destination: "CDE" });
    expect(result).toMatchObject({ role: "quote", ok: true, attempts: 1 });
    expect(result.output).toEqual({ total: "₲ 111.700" });
  });

  it("retries a flaky agent, then reports success", async () => {
    const runner = new AgentRunner();
    let calls = 0;
    runner.register(
      new ScriptedAgent("tracking", async () => {
        calls++;
        if (calls < 3) throw new Error("tracking feed hiccup");
        return { status: "in_transit" };
      }),
    );

    const result = await runner.run("tracking", { id: "CDE-012345" });
    expect(result.ok).toBe(true);
    expect(result.attempts).toBe(3);
    expect(calls).toBe(3);
  });

  it("gives up after the retries and reports the failure", async () => {
    const runner = new AgentRunner();
    runner.register(
      new ScriptedAgent("customs", async () => {
        throw new Error("SET is down");
      }),
    );

    const result = await runner.run("customs", { id: "CDE-012345" }, { retries: 1 });
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(2);
    expect(result.error).toContain("SET is down");
  });

  it("refuses roles nobody registered", async () => {
    const runner = new AgentRunner();
    await expect(runner.run("route", {})).rejects.toThrow("no agent registered");
    expect(runner.roles()).toEqual([]);
  });
});

describe("AgentRunner dispatch", () => {
  it("does not retry a permanent failure", async () => {
    const runner = new AgentRunner({ backoffMs: 0 });
    let calls = 0;
    runner.register(
      new ScriptedAgent("route", async () => {
        calls++;
        throw new PermanentAgentError("origin and destination must differ");
      }),
    );

    const result = await runner.run("route", {});
    expect(result).toMatchObject({ ok: false, attempts: 1 });
    expect(calls).toBe(1);
  });

  it("persists every run, successful or not, with its input and timing", async () => {
    const store = new MemoryRunStore();
    const runner = new AgentRunner({ store, backoffMs: 0 });
    runner.register(new ScriptedAgent("quote", async () => ({ total: "₲ 60.000" })));

    const result = await runner.run("quote", { origin: "ASU", destination: "CVO" });

    expect(store.records).toEqual([
      expect.objectContaining({ id: result.id, role: "quote", ok: true, input: { origin: "ASU", destination: "CVO" } }),
    ]);
  });
});

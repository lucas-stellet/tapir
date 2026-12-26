/**
 * The agent seam: roles, a dispatcher that retries transient failures, and a
 * run store that persists every dispatch so a crew's work survives a restart.
 *
 * Each role's agent is a Pi SDK session (see `./pi.ts`) with typed inputs and
 * outputs; the runner knows nothing about models. Failures marked permanent
 * (bad input, a refused transition) are not retried.
 */

import { randomUUID } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export const AGENT_ROLES = ["quote", "route", "customs", "tracking"] as const;

export type AgentRole = (typeof AGENT_ROLES)[number];

/** `pi`: the Pi session serves the role. `degraded`: its last run was served by the scripted fallback. `missing`: no agent is registered. */
export type RoleMode = "pi" | "degraded" | "missing";

export interface RoleHealth {
  role: AgentRole;
  mode: RoleMode;
  hasFallback: boolean;
  /** Null until the role has run once in this process. */
  lastRunDegraded: boolean | null;
}

export interface Agent {
  readonly role: AgentRole;
  run(input: unknown): Promise<unknown>;
}

/** A failure retrying cannot fix: the input is wrong or the domain refuses it. */
export class PermanentAgentError extends Error {}

/** No model credentials are configured, so no session can be opened. */
export class NoCredentialsError extends PermanentAgentError {}

export interface AgentResult {
  id: string;
  role: AgentRole;
  ok: boolean;
  output: unknown;
  attempts: number;
  /** True only when the role's scripted fallback produced the output. */
  degraded: boolean;
  error?: string;
}

export interface RunRecord extends AgentResult {
  input: unknown;
  startedAt: string;
  finishedAt: string;
}

export interface RunStore {
  append(record: RunRecord): Promise<void>;
}

export class MemoryRunStore implements RunStore {
  readonly records: RunRecord[] = [];

  async append(record: RunRecord): Promise<void> {
    this.records.push(record);
  }
}

/** Appends one JSON line per run, creating the file and its folder on first use. */
export class FileRunStore implements RunStore {
  private ready: Promise<void> | undefined;

  constructor(readonly path: string) {}

  async append(record: RunRecord): Promise<void> {
    this.ready ??= mkdir(dirname(this.path), { recursive: true }).then(() => undefined);
    await this.ready;
    await appendFile(this.path, `${JSON.stringify(record)}\n`, "utf8");
  }
}

export interface RunOptions {
  retries?: number;
}

export interface RunnerOptions {
  store?: RunStore;
  /** Wait before the first retry; doubles on each further one. */
  backoffMs?: number;
}

const DEFAULT_RETRIES = 2;
const DEFAULT_BACKOFF_MS = 200;

export class AgentRunner {
  private readonly agents = new Map<AgentRole, Agent>();
  private readonly fallbacks = new Map<AgentRole, Agent>();
  private readonly lastRunDegraded = new Map<AgentRole, boolean>();
  private readonly store: RunStore | undefined;
  private readonly backoffMs: number;

  constructor(options: RunnerOptions = {}) {
    this.store = options.store;
    this.backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  }

  /** `fallback` serves the role's runs when no model credentials exist; its results are degraded. */
  register(agent: Agent, fallback?: Agent): void {
    this.agents.set(agent.role, agent);
    if (fallback !== undefined) this.fallbacks.set(agent.role, fallback);
  }

  roles(): AgentRole[] {
    return [...this.agents.keys()];
  }

  health(): RoleHealth[] {
    return AGENT_ROLES.map((role) => {
      const degraded = this.lastRunDegraded.get(role) ?? null;
      const mode: RoleMode = !this.agents.has(role) ? "missing" : degraded === true ? "degraded" : "pi";
      return { role, mode, hasFallback: this.fallbacks.has(role), lastRunDegraded: degraded };
    });
  }

  async run(role: AgentRole, input: unknown, options: RunOptions = {}): Promise<AgentResult> {
    const agent = this.agents.get(role);
    if (agent === undefined) throw new Error(`no agent registered for role: ${role}`);

    const retries = options.retries ?? DEFAULT_RETRIES;
    const id = randomUUID();
    const startedAt = new Date().toISOString();
    let attempts = 0;
    let result: AgentResult | undefined;
    let lastError: unknown;

    while (result === undefined) {
      attempts++;
      try {
        const output = await agent.run(input);
        result = { id, role, ok: true, output, attempts, degraded: false };
      } catch (error) {
        lastError = error;
        const exhausted = attempts > retries;
        if (error instanceof NoCredentialsError) {
          result = await this.fallback(role, input, id, attempts, error);
        } else if (exhausted || error instanceof PermanentAgentError) {
          result = { id, role, ok: false, output: null, attempts, degraded: false, error: String(lastError) };
        } else {
          await sleep(this.backoffMs * 2 ** (attempts - 1));
        }
      }
    }

    this.lastRunDegraded.set(role, result.degraded);
    if (this.store !== undefined) {
      await this.store.append({ ...result, input, startedAt, finishedAt: new Date().toISOString() });
    }
    return result;
  }

  private async fallback(
    role: AgentRole,
    input: unknown,
    id: string,
    attempts: number,
    cause: NoCredentialsError,
  ): Promise<AgentResult> {
    const fallback = this.fallbacks.get(role);
    if (fallback === undefined) {
      return { id, role, ok: false, output: null, attempts, degraded: false, error: String(cause) };
    }
    try {
      const output = await fallback.run(input);
      return { id, role, ok: true, output, attempts, degraded: true };
    } catch (error) {
      return {
        id,
        role,
        ok: false,
        output: null,
        attempts,
        degraded: false,
        error: `${String(cause)}; fallback failed: ${String(error)}`,
      };
    }
  }
}

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

/** A test double: plays back canned behavior. */
export class ScriptedAgent implements Agent {
  constructor(
    readonly role: AgentRole,
    private readonly behavior: () => Promise<unknown>,
  ) {}

  run(): Promise<unknown> {
    return this.behavior();
  }
}

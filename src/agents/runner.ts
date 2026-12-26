/**
 * Where the autonomous agents will live.
 *
 * Tapir's promise is that a crew of agents — a quote desk, a route planner, a
 * customs clerk, a tracking watcher — runs the platform's routine work. Each
 * agent is a Pi SDK session (`@earendil-works/pi-coding-agent`) with a narrow
 * role and typed inputs and outputs, dispatched by the runner below.
 *
 * This v0 ships only the dispatch mechanics (roles, retries, results) and a
 * scripted agent for the tests. The real Pi-backed agents arrive with the
 * agents package; until then the runner is the seam they plug into.
 */

export type AgentRole = "quote" | "route" | "customs" | "tracking";

export interface Agent {
  readonly role: AgentRole;
  run(input: unknown): Promise<unknown>;
}

export interface AgentResult {
  role: AgentRole;
  ok: boolean;
  output: unknown;
  attempts: number;
  error?: string;
}

export interface RunOptions {
  retries?: number;
}

const DEFAULT_RETRIES = 2;

export class AgentRunner {
  private readonly agents = new Map<AgentRole, Agent>();

  register(agent: Agent): void {
    this.agents.set(agent.role, agent);
  }

  roles(): AgentRole[] {
    return [...this.agents.keys()];
  }

  async run(role: AgentRole, input: unknown, options: RunOptions = {}): Promise<AgentResult> {
    const agent = this.agents.get(role);
    if (agent === undefined) throw new Error(`no agent registered for role: ${role}`);

    const retries = options.retries ?? DEFAULT_RETRIES;
    let attempts = 0;
    let lastError: unknown;
    while (attempts <= retries) {
      attempts++;
      try {
        const output = await agent.run(input);
        return { role, ok: true, output, attempts };
      } catch (error) {
        lastError = error;
      }
    }
    return { role, ok: false, output: null, attempts, error: String(lastError) };
  }
}

/** A test double: plays back canned outputs, optionally failing first. */
export class ScriptedAgent implements Agent {
  constructor(
    readonly role: AgentRole,
    private readonly behavior: () => Promise<unknown>,
  ) {}

  run(): Promise<unknown> {
    return this.behavior();
  }
}

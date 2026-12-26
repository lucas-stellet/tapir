# ADR-0002: The Pi SDK sits behind `AgentRunner`, with a narrow role per agent

- **Status:** Accepted
- **Date:** 2026-12-26
- **Implemented in:** `daa51ca feat: agents on Pi SDK with retrying dispatcher (#4)`,
  `3d94af6 feat(agents): call the Pi SDK by default in the crew (#11)`,
  `dfe5d05 feat(agents): scripted fallback for runs without credentials (#13)`

## Context

Tapir's crew is four agents: quote, route, customs, and tracking. Each is a
session on the Pi SDK (`@earendil-works/pi-coding-agent`). The SDK brings a
model provider, credentials, timeouts, and a session lifecycle; none of that
belongs in the domain code. Three forces shaped the seam:

1. **The domain must not depend on the model.** Fares, corridors, customs
   thresholds, and shipment transitions are computed by `@tapir/core` and
   `@tapir/quote`. A model that invents a fare is a financial error, so the
   model must not be the source of any number that matters.
2. **Model calls fail in ordinary ways.** They time out, return empty text,
   or fail because no credentials are configured. Some of those failures are
   worth retrying; a missing credential is not, and retrying it only delays
   the answer.
3. **A run must be auditable.** Someone reading a crew's history has to see
   what was asked, what came back, how many attempts it took, and whether the
   answer came from a model or from a fallback.

## Decision

### The seam

The SDK is reached through a single edge, `packages/agents/src/agents/pi.ts`.
`createPiPrompter()` returns a `Prompter` with one method,
`complete(prompt) → text`. Each call opens a Pi session with `noTools: "all"`
and an in-memory session manager, sends one prompt, returns the text of the
last assistant message, and disposes the session. A turn that exceeds the
timeout (two minutes by default) is aborted. A missing model is raised as
`NoCredentialsError`.

Above the edge, nothing knows about the SDK. Agents receive a `Prompter`;
tests pass a scripted one (`packages/agents/test/support/scripted-prompter.ts`).

### The runner

`AgentRunner` (`packages/agents/src/agents/runner.ts`) is the dispatcher. It:

- holds one `Agent` per `AgentRole` (`quote`, `route`, `customs`, `tracking`);
- retries transient failures with exponential backoff (default 2 retries,
  200 ms initial wait);
- does not retry a `PermanentAgentError` (bad input, a refused domain
  transition) or a `NoCredentialsError`;
- appends one JSON line per run to a `RunStore` when one is configured.

`createCrew()` (`packages/agents/src/agents/crew.ts`) wires the four roles to
one `Prompter` and one runner. The default prompter is the Pi SDK.

### A narrow role per agent

Each agent does one job and validates its own output:

- The **quote** agent calls the domain's `quote()` for the fare. The model
  writes only the note the customer reads with the fare.
- The **route**, **customs**, and **tracking** agents ask the model for JSON
  and check it against the domain types (corridors, customs regime, shipment
  statuses) before returning it. A reply that fails the check is an error, not
  a best guess.

No agent holds tools. The Pi session is opened with `noTools: "all"`, so a
role can only produce text that the agent then validates.

### Scripted fallback and `AgentResult.degraded`

When a role has no model credentials, the runner can serve it from a scripted
fallback registered next to the agent: `register(agent, fallback)`. The
fallback runs once, without retries, and its result is marked
`degraded: true`. `AgentResult` carries that flag for every run:

- `degraded: false` — the model (or the agent's normal path) produced the output;
- `degraded: true` — the scripted fallback produced the output; treat it as a
  placeholder, not as the crew's judgment;
- `ok: false` — neither path produced an output; `error` says why, including
  the fallback's failure if it also failed.

Every `RunRecord` in the run store repeats the flag, so the history shows
which answers were degraded.

**Current state:** the runner supports the fallback and the tests pin its
behavior (`packages/agents/test/agents.test.ts`). `createCrew()` does not
register any fallback yet, so a run without credentials currently returns
`ok: false` with the `NoCredentialsError` text rather than a degraded result.
Registering the scripted fallbacks in `createCrew()` is follow-up work and is
not part of this decision's record.

## Consequences

- The domain stays deterministic. A fare, a corridor, or a customs threshold
  never comes from a model, so a model upgrade cannot change a price.
- Swapping the SDK, or the model, touches `pi.ts` and the defaults in
  `createCrew()`. Agents, runner, and tests are unaffected.
- Tests run without network or credentials: they use the scripted prompter and
  the in-memory store.
- `degraded` makes a fallback visible at the call site and in the audit log.
  Callers must check it before presenting an output as the crew's answer.
- Cost: a model turn that is abandoned at the timeout still costs what the
  provider bills for it, and a session is opened per turn, which is simple but
  not cheap. Session reuse is not decided here.
- Cost: an agent that cannot validate a model reply fails the run instead of
  guessing, so quality problems show up as failed runs rather than as subtly
  wrong answers.

# Tapir — notes for coding agents

These notes are for every agent that works here, human or otherwise.

## The product in one paragraph

Logistics for the Paraguayan market: parcels between Paraguay's cities and the
border trade that flows through Ciudad del Este. Two currencies — the guaraní
and the dollar. A crew of autonomous agents (Pi SDK sessions with narrow roles)
does the routine work. This repository is the platform they run on.

## Ground rules

- **TypeScript, strict, ESM.** Node ≥ 22, `npm` only. No other package manager,
  no other test runner: `vitest`, no other formatter or linter unless asked.
- **Run the checks before you claim done:**
  ```bash
  npm install
  npm run typecheck
  npm test
  ```
  CI runs the same two commands; a PR with red CI is not done.
- **Money is `packages/core/src/domain/money.ts` and nothing else.** PYG amounts are whole
  guaraníes in minor units; never floats, never decimals on a guaraní.
  Convert only through `convert()`, at the edge, with an explicit rate.
- **The shipment state machine is law.** New statuses need new edges in
  `TRANSITIONS`, and tests for every edge and every refusal.
- **Tests live next to the behavior they pin down** (`packages/*/test/*.test.ts`). A PR
  that changes behavior without changing tests is incomplete.
- **Conventional Commits** for every PR title (`feat:`, `fix:`, `refactor:`,
  `test:`, `docs:`, `ci:`, `chore:`), because main's history is release notes.
- **No secrets, ever.** API keys and credentials belong in the environment,
  not in the repository.
- **Paraguay facts you may rely on:** guaraní has no fractional unit in
  everyday use; border trade runs through CDE (Ruta 7, the Paraná bridges);
  customs adds hours to any cross-border leg; the east and north legs are
  remote and pay a surcharge.

## Where things are

```
packages/core/    @tapir/core — the invariants live here
  src/domain/   money (₲/USD), corridors, shipments
  src/tracking/ the tracking log and ETAs
  src/customs/  the courier declaration, IVA, and documents
packages/quote/   @tapir/quote — the quote engine and the rate book
packages/agents/  @tapir/agents — the runner: roles, retries, results; the seam for the Pi agents
packages/cli/     @tapir/cli — the desk clerk's one-liner
packages/*/test/  vitest, one file per module; the root vitest.config.ts runs them all
```

## The roadmap (what the agents build next)

1. **Quote engine v1** — weight bands, declared-value insurance, fuel and
   holiday surcharges; quotes convertible to USD in one call.
2. **Customs** — the paperwork of a cross-border parcel: the simplified
   declaration a courier files, its taxes (IVA 10% / 5%, the courier regime's
   thresholds), and the documents a shipment needs to clear.
3. **The agents, for real** — the Pi SDK behind the `AgentRunner` seam: a
   quote desk, a route planner, a customs clerk, a tracking watcher, each a
   session with a narrow role, plus a dispatcher that retries and persists.
4. **The workspace split** — when the modules above are in, the single package
   becomes `@tapir/core`, `@tapir/quote`, `@tapir/agents`, `@tapir/cli`, as
   npm workspaces, with the invariants' tests moving with their code.
5. **CI and release hygiene** — coverage, a PR title check, a changelog, and
   whatever else keeps main honest.

## Pull requests

- One PR per roadmap item, or a piece of one. Small enough to review, big
  enough to matter.
- The PR body says **what** and **why**, and lists the behaviors the tests now
  pin down.
- Branches are named after the work (`capy/quote-weight-bands`), commits follow
  Conventional Commits, and the merge is squash.
- The merge word on this repository is **merge**: when CI is green and the
  review is clean, say it and the PR merges.

# ADR-0001: Split the repository into npm workspaces

- **Status:** Accepted
- **Date:** 2026-12-26
- **Implemented in:** `a9c6591 refactor: split into workspaces (#5)`

## Context

Tapir started as one TypeScript package. The domain core (money, corridors,
shipments, the tracking log, customs), the quote engine, the agent runner with
its Pi SDK seam, and the desk clerk's command-line tool all lived in one `src/`
tree and one `package.json`. Every module could import every other module, so
nothing stopped the quote engine from reaching into the agent code or the CLI
from reaching into internals.

The roadmap in `AGENTS.md` asks for these pieces to evolve at different speeds:
the invariants in the core change rarely and must stay easy to audit; the
quote engine changes with each rate-book update; the agents depend on a model
provider and its SDK, which is the most volatile dependency in the repository;
the CLI is a thin shell over the others. Keeping them in one package made it
hard to see which code carried the money and shipment invariants and which
code carried the external SDK.

## Decision

The repository is an npm workspace (`"workspaces": ["packages/*"]`) with four
packages:

| Package | Path | Owns | Depends on |
| --- | --- | --- | --- |
| `@tapir/core` | `packages/core` | Money in whole guaraníes and dollars, corridors, the shipment state machine, the tracking log, customs paperwork | nothing in the workspace |
| `@tapir/quote` | `packages/quote` | The quote engine and the rate book | `@tapir/core` |
| `@tapir/agents` | `packages/agents` | The agent runner, the four roles, the Pi SDK seam | `@tapir/core`, `@tapir/quote` |
| `@tapir/cli` | `packages/cli` | The `tapir quote` command | `@tapir/core`, `@tapir/quote` |

The rules that come with the split:

- **Dependencies point inward.** `core` depends on no other workspace package.
  `quote` and `agents` depend on `core`; `cli` depends on `core` and `quote`.
  No package imports from `cli` or `agents`.
- **Each package owns its tests.** Tests live in `packages/*/test/` and move
  with the code they pin down. The root `vitest.config.ts` runs them all.
- **The root keeps the shared tooling.** TypeScript, Vitest, the coverage
  tool, and the CI commands (`npm run typecheck`, `npm run test:coverage`) stay
  at the root; `typecheck` fans out to every workspace.
- **Money stays in one module.** `packages/core/src/domain/money.ts` is the
  only place amounts are represented and converted, whichever package
  computes them.

## Consequences

- The import graph is visible in each package's `package.json`. A change that
  makes `core` depend on `quote` or `agents` shows up in review as a
  `package.json` change, not as a silent import.
- The Pi SDK dependency is confined to `@tapir/agents`. The core invariants and
  the quote engine can be built, tested, and reasoned about without it.
- Publishing a package later (for example `@tapir/core` on its own) needs no
  restructuring; the packages already have their own `package.json` and
  `exports`. Publishing is not in scope and nothing is published today.
- Cost: one more layer of `package.json` and `tsconfig.json` files to keep
  aligned, and cross-package imports resolve through workspace links rather
  than relative paths.
- Adding a package now requires an ADR or a note in this log when it changes
  the dependency rules above.

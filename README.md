# Tapir

**Agent-first logistics for Paraguay.** Tapir moves parcels between the cities
of Paraguay — Asunción, Ciudad del Este, Encarnación, Pedro Juan Caballero,
Coronel Oviedo, Salto del Guairá — and puts a crew of autonomous agents on the
routine work: quoting, route planning, customs paperwork, tracking.

The agents run on the [Pi SDK](https://github.com/earendil-works/pi) —
`@earendil-works/pi-coding-agent` — under the hood: each agent is a session
with a narrow role and typed inputs and outputs.

```
 ┌──────────┐   quote    ┌───────────┐   plan    ┌────────┐   docs    ┌────────┐
 │  Quote   │──────────▶ │   Route   │─────────▶ │ Customs│─────────▶ │Tracking│
 │  agent   │            │  agent    │           │ agent  │           │ agent  │
 └──────────┘            └───────────┘           └────────┘           └────────┘
       │                                                        Pi SDK sessions
       ▼
  packages/core/src/domain — corridors, shipments, money (₲ never has decimals)
```

## Quickstart

```bash
npm install
npm test          # vitest
npm run typecheck # tsc --noEmit

npm run cli -- quote ASU CDE 2.4                          # ₲ 123.490
npm run cli -- quote ASU ENY 0.3 --express                # express ×1.8
npm run cli -- quote ASU CDE 2.4 --usd 7850               # total also in dollars
npm run cli -- quote ASU CDE 2.4 --usd 7850 --declared-usd 300  # + insurance on $300
```

## Corridors

| Leg | km | Transit | Remote | Customs |
| --- | --- | --- | --- | --- |
| ASU–CDE (Ruta 2 + 7) | 327 | 5h | ✓ | ✓ |
| ASU–ENY (Ruta 1) | 365 | 5.5h | | ✓ |
| ASU–PJC | 536 | 8h | ✓ | ✓ |
| ASU–CVO (Ruta 2) | 132 | 2.5h | | |
| CDE–SDG (Ruta 10) | 115 | 2h | ✓ | ✓ |

## Invariants

- **The guaraní is whole.** ₲ amounts are integers, in minor units, forever.
  Dollars keep two decimals. Conversion happens at the edge, at the day's rate.
- **The state machine is strict.** A shipment walks only legal edges
  (`created → picked_up → … → delivered`), and tracking events never time-travel.
- **Every behavior has a test.** CI runs typecheck and tests on every push and PR.

## Architecture

The architecture decisions live in [`docs/adr/`](docs/adr/README.md):

- [ADR-0001](docs/adr/0001-workspace-split.md) — the repository as npm workspaces: `@tapir/core`, `@tapir/quote`, `@tapir/agents`, `@tapir/cli`.
- [ADR-0002](docs/adr/0002-pi-sdk-seam.md) — the Pi SDK behind `AgentRunner`, one narrow role per agent, and the scripted fallback flagged as `degraded`.

## Status — v0

The domain core (money, corridors, shipments), the tracking log, and the seam
where the Pi-SDK agents plug in. The quote engine is at v1: weight bands,
fuel surcharge, declared-value insurance, and a USD quote in one call
(`quoteUsd`). See `AGENTS.md` for the roadmap the agents build next.

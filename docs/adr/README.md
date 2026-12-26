# Architecture decision records

Each ADR records one decision: the context that forced it, what was decided,
and what follows from it. An ADR is revised only to change its status (for
example to `Superseded by ADR-0007`); a new decision gets a new number.

## Format

- **Status:** Proposed, Accepted, Superseded, or Deprecated.
- **Context:** the forces at play, in the repository's terms.
- **Decision:** what the repository does now, stated in the present tense.
- **Consequences:** what becomes easier, what becomes harder, and the costs.

Number ADRs in order with four digits and a kebab-case slug:
`docs/adr/NNNN-slug.md`.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-workspace-split.md) | Split the repository into npm workspaces | Accepted |
| [0002](0002-pi-sdk-seam.md) | The Pi SDK sits behind `AgentRunner`, with a narrow role per agent | Accepted |

# Changelog

All notable changes to Tapir are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- The repository is an npm workspace: `@tapir/core`, `@tapir/quote`, `@tapir/agents`, and `@tapir/cli` under `packages/`.

### Added

- The agent crew calls the Pi SDK by default: each model turn times out after two minutes, and a missing model is a permanent failure that is not retried.
- Coverage report with v8 (`npm run test:coverage`), with thresholds enforced in CI.
- Pull request title check: PR titles must follow Conventional Commits.

## [0.1.0]

### Added

- Domain core: money in whole guaraníes and dollars with explicit conversion, corridors, and the shipment state machine.
- Quote engine v0 and the `quote` command-line tool.
- Tracking log with event ordering and ETAs.
- Agent runner seam for the Pi SDK roles.
- Typecheck and test in CI.

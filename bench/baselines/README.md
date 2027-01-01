# bench/baselines

Stored per-scenario timing samples used by `bench/matrix/stats.mjs` `compare()` / CI regression gate.

- Naming: `<suite>-<scenario>-<engine>.json` (same schema as `bench/matrix/schema.json`; `blocks` kept so the
  Mann-Whitney noise check can run against the new samples).
- Updating a baseline is a reviewed commit that includes the runner output and the reason (machine/driver/ABI
  change). Never update a baseline inside a feature commit to silence a regression.
- Budgets (§12.1 of docs/PLAN_BEVY_TRANSITION.md) live in the scenario definitions, not here.

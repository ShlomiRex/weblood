---
name: weblood-game-author
description: Use when writing, porting, or verifying a weblood game (Blood-native ECS or three.js compat). Reads docs/agents first.
---
# weblood game author skill

1. Read `docs/agents/README.md`, then `docs/agents/pitfalls.md` (silent killers), then the lane:
   - new game -> `docs/agents/write-a-game-blood.md` + `docs/agents/api/ecs.md`
   - existing three.js page -> `docs/agents/convert-threejs.md` (B0 works today)
2. Workflow: declare components/queries/systems in `kernel/ecs/components.toml` (or a project manifest with
   `node scripts/gen_ecs.mjs --dir <dir>`), `node scripts/gen_ecs.mjs`, implement Blood systems with the
   signature `(mut w, cap, mut r, mut ev, mut q, dt)`, drive from JS with `ecsInit(w, cap)` (see
   `examples/28-ecs-world/`).
3. Verify: `blood test`, `node tests/abi/abi-contract.mjs`, `node scripts/doctest.mjs --fast`,
   `node scripts/gen-agent-docs.mjs --check-release`, browser probe `window.__demo`
   (`frames > 600`, `err == null`), shim games `__threeCompat.errors == []`, `gaps == []`.
4. Hard rules: never edit `games/**`; never edit pins/goldens/tests to pass a gate; perf claims only from
   paired+drain protocol; do not tune scenarios; if a gate fails, fix the cause or revert and report.
5. Docs: `docs/PLAN_BEVY_TRANSITION.md` (plan + execution log), `docs/ABI.md`, `docs/GAPS.md`.

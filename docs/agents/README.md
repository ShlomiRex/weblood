# weblood — AI agent guide (read me first)

Goal: let an agent build, port, verify and benchmark weblood games without guessing APIs.
Every snippet here is either a full file in `examples/` or a short fragment checked by
`node scripts/doctest.mjs` (W7.6, in progress). **Check the current implementation state** at the
bottom before assuming a planned feature exists.

## 1. Pick a lane

| Lane | When | Where |
|---|---|---|
| **A. Blood-native ECS** | new game, engine in Blood (zero-import wasm kernel) | `write-a-game-blood.md`, `api/ecs.md`, `api/abi.md` |
| **B. three.js conversion — B0 (available now)** | run an unmodified three.js page on weblood via the shim | `convert-threejs.md` (B0 section) |
| **B1 (ECS-native JS) / B2 (Blood scaffold)** | planned (`weblood convert`); not shipped yet | `convert-threejs.md` roadmap |

## 1b. CLI (W5 slice)

```sh
node tools/weblood.mjs version            # ABI + kernel size
node tools/weblood.mjs new my-game        # scaffold under games/<name>/ + gen_ecs --dir verify
node tools/weblood.mjs scan <dir>         # three.js compat scanner
node tools/weblood.mjs convert <dir> --out <dir>   # report + B2 scaffold
node tools/weblood.mjs three <dir> [--dry-run]     # B0 launcher
node tools/weblood.mjs verify             # agent-eval grader --all
```
(Installing it on PATH as `weblood`: add `tools/` to PATH and chmod +x tools/weblood.mjs, or call it with node.)

## 2. Bootstrap commands

```sh
cd ~/Desktop/Projects/weblood
export PATH="$HOME/.local/blood:$PATH"
blood check && blood test                 # kernel unit tests (currently 69)
./scripts/build-kernel.sh                 # 0 imports, export allow-list, size gate (<= 96 KB)
./scripts/check-pins.sh                   # tests + checksum + native golden match=YES
node scripts/gen_ecs.mjs --check          # generated ECS files up to date
node scripts/gen-agent-docs.mjs --check   # this API reference up to date
node tests/abi/abi-contract.mjs           # every ABI export valid+edge (41 assertions)
scripts/check-game-unmodified.sh          # games/** untouched
```
Static server: `python3 -m http.server 8131` in the repo root (weblood side; the three baseline
runs on :8132; the save server on :8140). Visit `/sw-helper.html` once before any `play-weblood-*.html`
page. Headless rAF is throttled (~8–10 fps): measure CPU/GPU medians, never fps.

## 3. Current state (what really exists — 2027-01-02)

- Kernel ECS (ABI 25): components/resources/events/prefabs/queries/systems declared in
  `kernel/ecs/components.toml`, codegen `scripts/gen_ecs.mjs` → `kernel/ecs/gen/*.blood`;
  `kernel/ecs/{world,query,commands,resources,events,schedule,systems,extract}.blood`.
- Exports: `wl_ecs_init`, `wl_world_spawn_bundle/despawn/add/set/get/alive_count`,
  `wl_schedule_run`, `wl_extract` (RenderExtract v1: header + 12-float records) + legacy `wl_*`.
- Host: `host/web/wl.js` `WeBlood.load(canvas)` + `ecsInit(w, cap)` + `examples/28-ecs-world/`.
- Compat: 5 unmodified three.js games run via `games/three-compat/three.module.js` + `sw-three.js`.
- NOT yet shipped (planned in `docs/PLAN_BEVY_TRANSITION.md`): `weblood` CLI/templates (W5),
  `weblood convert` / `weblood scan` (W6), App/Plugin builder + change ticks + hooks + states (P1),
  render phases (P2), desktop wgpu host (P3), Bevy suite (P4), agent eval (W7.7).

## 4. Verification contract (how you prove success)

- Kernel tests: `blood test` (tests live in the same `.blood` files: `test "name" { ... }`).
- Browser probe: pages expose `window.__demo = {frames, err, info, cam?}`; shim games expose
  `__threeCompat = {frames, errors, gaps, stats, cam}`. Assert on `frames > N`, `errors.length == 0`,
  `gaps.length == 0`, `gl.getError() == 0` — never on a screenshot by eye.
- Perf: paired+drain protocol only (order-balanced 200-frame blocks, R>=3, `gl.finish()` + 1x1
  `readPixels` drain, medians, 1280x720 DPR1, GPU string recorded). Stats helpers:
  `bench/matrix/stats.mjs` (`median`, `p95`, `mannWhitney`, `compare`).
- Never edit `games/**`, never edit pins/goldens/tests to pass a gate, never tune a scenario for weblood.
  When a gate fails: fix the cause or revert and report.

## 4b. Agent eval grader (W7.7)

```sh
node bench/agent-eval/grader.mjs --list        # 10 executable tasks (gates, drift, protected paths, micro budget, converters)
node bench/agent-eval/grader.mjs --all         # runs them, writes bench/results/<date>-agent-eval.json (exit != 0 on failure)
```
The grader verifies the outcome of an agent attempt deterministically (tests, ABI, doc drift, manifests, micro budget).
The model-driven eval (agent works with only `AGENTS.md` + `docs/agents/`) is the remaining step: run the prompts in
`templates/prompts/` then `grader.mjs --all`.

## 5. Read next

- `pitfalls.md` — the silent killers (read before debugging any black frame).
- `GLOSSARY.md` — entity/component/query/system/schedule/extract/phase/B0-B2.
- `api/ecs.md`, `api/abi.md` — generated reference (do not edit those files).
- `write-a-game-blood.md` — build a game on the current ECS + ABI.
- `convert-threejs.md` — run a three.js page (B0) and the B1/B2 roadmap.

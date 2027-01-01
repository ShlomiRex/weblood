# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status — ABI v31 (wl_version 31, kernel 95,753 B, gate 160 KB per user sign-off, 0 imports, 45 exports).**
Tests `blood test` 78/78 · ABI contract 112/112 · pins checksum `16367279243278034440`, web GL golden `0xd6939835f4fba2af`,
native/webgpu golden `0x92cd3d0bb5ac71bd` (native `--golden-only` match=YES) · `weblood test` 7/7 gates · `scripts/e2e.mjs`
10/10 offline levels (L0–L9, browser L10/L11 evidence in `bench/results/2027-01-01-e2e-browser.json`, L12 `release-e2e.mjs` 25/25).
Engine: zero-import Blood→wasm kernel with a Bevy-class ECS (`kernel/ecs`: generated components/queries/systems from
`components.toml`, world/columns, change ticks, Schedule DAG, RenderExtract v3, App/Plugin, AssetId registry,
snapshot/restore) + WebGL2 host, WebGPU/metal hosts, shim `games/three-compat/three.module.js` (5 OSS games run
unmodified ≥600 frames / 0 errors at ABI 31), CLI `weblood new|scan|test|build|dev` with 5 runnable templates.
Games/demos: PSX Night Haunt (`examples/psx-night-haunt` — 17 CC0 GLBs, textured palette, skinned hero, lights,
shadows, fog, ACES, bloom) with a Bevy 0.19.1 twin (`bench/psx-night-haunt-bevy`, `bench/results/2027-01-03-psx-perf.json`:
weblood 0.70 ms vs Bevy 1.486 ms median CPU frame), Cube Rush (`examples/game-cube-rush`), Star Swarm
(`games/star-swarm` — 1.53× faster, 7.8× less RAM, identical simulation), 20-scenario official three.js r160 bench
suite (CPU gate 20/20).

## Docs

| doc | what it is |
|---|---|
| [docs/GOAL.md](docs/GOAL.md) | **the goal: close every row in GAPS.md** (milestones G1–G13, acceptance criteria, status) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | kernel packages, ABI regions, determinism, budgets |
| [docs/ABI.md](docs/ABI.md) | complete host ↔ kernel contract (v15) |
| [docs/FEATURES.md](docs/FEATURES.md) | chronological log of implemented features (4.3b, 4.4b, M7, M8, M12) |
| [docs/GAPS.md](docs/GAPS.md) | **audit: what weblood does not support yet vs three.js r160** + prioritized backlog |
| [bench/BENCHMARKS.md](bench/BENCHMARKS.md) | benchmark protocol, suite results, Star Swarm game comparison |
| [docs/STATUS.md](docs/STATUS.md) | current state, phase status, known gaps |
| [docs/PLAN_BEVY_TRANSITION.md](docs/PLAN_BEVY_TRANSITION.md) | Bevy-class transition plan + living execution log (P0–P8, W3–W7) |
| [docs/agents/README.md](docs/agents/README.md) | AI-agent guide: Blood-native + three.js conversion lanes, API index, cookbook recipes |
| [AGENTS.md](AGENTS.md) | engineering conventions, hard rules, Blood syntax traps |

## Run it

```sh
# gates (tests + checksum + native golden)
./scripts/check-pins.sh

# build the kernel wasm (with size/import gates) and the native Metal host
./scripts/build-kernel.sh
./scripts/build-native.sh && ./native/build/weblood_native --golden-only

# serve and open examples / benchmarks / games
python3 -m http.server 8131
#   examples/01-…16  demos · examples/12-pbr-maps normal maps · 15 lines+points · 16 custom post shader
#   bench/examples.html?proto=paired   official-example bench suite
#   games/star-swarm/index.html?engine=blood|three   playable game
#   games/star-swarm/bench.html        paired performance comparison
#   examples/psx-night-haunt/index.html        PSX Night Haunt (weblood; ?npc=haunts fallback, ?perf timing)
#   examples/game-cube-rush/index.html         Cube Rush (weblood ECS game)
#   http://127.0.0.1:8131/sw-helper.html       visit once before play URLs (service-worker cache helper)
```

More entry points:

```sh
weblood test                       # 7 gates: blood test, abi-contract, gen_ecs, gen-agent-docs (x2), gen-llms, doctest
weblood new mygame --template minimal|orbit|inspector|fps|platformer
node scripts/e2e.mjs [--fast]      # offline e2e levels L0-L9 (--json, result json in bench/results/)
node scripts/release-e2e.mjs       # L12 release packaging checks (ABI mirrors, 22 artifacts, size gate)
./scripts/build-game-desktop.sh    # native macOS shells: dist/desktop/{CubeRush,PSXNightHaunt}.app (WebKit)
cd bench/psx-night-haunt-bevy && cargo run --release   # Bevy 0.19.1 twin of the PSX scene (assets shared: assets/psx/)
python3 tools/psx/bake_static_glb.py in.glb out.glb    # bake skinned GLB to static bind pose (used for NPCs)
node bench/ecs.js --n 10000 --iters 60                 # ECS micro bench (schedule budget <=0.35 ms @10k)
```

## What the engine is

- **Kernel (Blood → wasm32, zero imports)**: fixed-step 60 Hz deterministic sim, entity tables
  (`ENT_CAP` / `MAX_INST` 524,288, bulk batch instancing API; 320,000 instanced cubes @60fps in the
  external webgl-engine-bench suite), instanced drawlists, frustum culling, glTF/GLB parser
  (nodes, skins up to 64 bones, 2-clip animation blending, error-reporting reject path), packed
  u16 index storage, 32-byte vertices, pinned state checksum.
- **WebGL2 host (JS, thin)**: instanced rendering with per-command VAOs, lighting (ambient, sun,
  ≤4 point lights, sun spec, hemisphere env `setEnv`, equirect env map `setEnvMap`), per-pixel
  fragment lighting with normal maps (derivative TBN), shadows, tone mapping + exposure,
  skinning, post pass (`renderPost`) + custom post shader hook (`setPostShader`), lines/points
  overlays (`addLines`/`addPoints`/`updateOverlay`), GLB + uncompressed KTX2 loading, raycast
  pick.
- **WebGPU + native Metal hosts**: kernel, instancing, fog, material, ambient + sun + points
  lighting, tone mapping + exposure, per-pixel FS lighting, hemisphere env — see the parity
  matrix and missing stages in [docs/GAPS.md](docs/GAPS.md) §12–13.
- **ECS (kernel/ecs, generated from `kernel/ecs/components.toml`)**: world/columns, 13 built-in components,
  queries, commands, resources/events/change ticks, Schedule DAG with run conditions (states/plugins),
  RenderExtract v3 (opaque/transparent/overlay phases), App/Plugin mask (`wl_app_apply_state`), AssetId
  registry, world snapshot/restore (`wl_world_snapshot`/`wl_world_restore`), SceneBridge diffing importer.
- **Desktop**: macOS native Metal host (`native/main.m`, tunnel demo; glTF/textures/shadows/bloom + selectable
  Vulkan/OpenGL backends are the open P3 goal — see `docs/PLAN_BEVY_TRANSITION.md` latest section) and
  WKWebView app shells (`dist/desktop/*.app`, stopgap).
- **Packaging**: npm `@weblood/core` (`packages/core`), site at `site/index.html`.

## Non-goals (v1)

- No scene-graph abstraction tax — entity tables + draw lists, not object trees.
- No editor, no networking, no audio synthesis (host services only).
- No support for browsers without WebGL2 or WASM.


Roadmap / status: see `docs/STATUS.md` (done / deferred / not done) and `docs/GOAL.md` Phase 2 (G14–G20).

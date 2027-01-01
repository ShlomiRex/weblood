# Weblood Architecture & ABI

## Layering

```
┌─────────────────────────────────────────────────────────┐
│ Game (yours) — Blood, compiled into the kernel          │
├─────────────────────────────────────────────────────────┤
│ weblood core packages (Blood → wasm, zero imports)      │
│   math · pool · scene · sim · cull · drawlist · gltf    │
├─────────────────────────────────────────────────────────┤
│ ABI — versioned typed-memory protocol (this document)   │
├─────────────────────────────────────────────────────────┤
│ host shell (JS, ~300 lines) — per platform              │
│   web: WebGL2 first, WebGPU second; input/audio services│
├─────────────────────────────────────────────────────────┤
│ GPU — instanced draws; projection + depth on the GPU    │
└─────────────────────────────────────────────────────────┘
```

Design rule: **the kernel never calls the host**. The host polls the kernel's exported
functions and reads flat memory. No imports, no callbacks, no JS exceptions into wasm.
This is what keeps the module tiny, portable, and free of trap-vs-exception edge cases.

## Package layout (Blood workspace)

```
weblood/
  workspace.blood            workspace members
  kernel/
    math/                    SOA Vec3/Mat4/Quat, deterministic RNG, fixed-point-free f32 math
    pool/                    fixed-capacity SOA pools, free-lists, handles
    scene/                   entity tables, transforms, camera, lights-as-data
    sim/                     fixed-step driver, input state, collision helpers
    cull/                    frustum + distance culling producing visible lists
    drawlist/                backend-neutral draw commands + instance records
    gltf/                    glTF 2.0 parser into arenas (JSON + binary buffers)
  host/web/                  JS shell: loader, GL, input, audio hooks, harness
  bench/                     checksum-gated benches + CPU-ms/frame budgets
  examples/
    01-spinning-cube/        smallest end-to-end
    02-tunnel-runner/        ported proof-of-concept
```

`math`, `pool`, `scene`, `sim`, `cull`, `drawlist`, `gltf` depend only on `std` — they must
build for `wasm32-unknown-unknown` with zero host imports at all times (CI gate).

## ABI v1 (the whole host↔kernel contract)

The kernel is a freestanding `wasm32-unknown-unknown` cdylib. JS allocates four regions once
via the exported `blood_alloc` and owns stable `Float32Array`/`Uint32Array` views. Numbers
only cross the ABI — no strings, no objects, no callbacks.

Exported (C ABI, slices as `(ptr, len)` i32 pairs):

| export | signature | purpose |
|---|---|---|
| `wl_version() -> u32` | ABI version + feature bits | host refuses mismatches |
| `wl_reset(state_ptr, state_len, seed: u32)` | init pools to defaults | fresh world |
| `wl_step(state, input, dt: f32) -> u32` | one fixed 60 Hz sim step | writes sim/scene state in place |
| `wl_render(state, view, drawlist) -> u32` | cull + emit draw commands | returns u32 command count |
| `wl_geo_alloc(geo, req) -> u32` | stage geometry (positions, indices) | for meshes/textures uploaded by host |
| `hl_root`-style anchor | keeps exports alive | build plumbing |

Memory regions (all f32 unless noted):

| region | contents |
|---|---|
| `state` | entity SOA tables: per-entity transform (pos, quat, scale), flags, mesh id, per-draw metadata; capacities fixed at build time via constants |
| `input` | 64 f32 slots: key bitmask, pointer ndc, wheel, gamepad axes — host writes, kernel reads |
| `view` | camera pos/quat/fov/aspect, viewport size, time, frame index |
| `drawlist` | commands: `[op, mesh_id, material_id, first_instance, instance_count, ...]` + instance records `[x, y, z, quat4, scale3, tint4]` f32s |
| `geo` | staging for vertex/index buffers the host uploads to GL objects once |

Rules:
1. Views must be re-created after any `memory.grow`; `wl_*` never grows memory during
   `step`/`render` (all capacities are build-time constants).
2. `dt` is host-provided but the kernel clamps and sub-steps at a fixed 1/60 — determinism.
3. Traps are fatal: the host discards the instance (standard wasm practice).
4. `WEBLOOD_ABI` starts at 1; additions append, never reorder.

## Performance budgets (enforced, not aspirational)

| budget | target | measured how |
|---|---|---|
| kernel.wasm size | <= 160 KB (user sign-off 2027-01-02; was 64 KB at P0) | `./scripts/build-kernel.sh` (fails over gate) |
| ECS schedule step @ 10k entities | <= 0.35 ms median | `node bench/ecs.js --n 10000 --iters 60` |
| ECS extract @ 10k entities | recorded per run (O(cap) 3-pass) | `bench/ecs.js` (saved to `bench/results/`) |
| GLB scene frame (PSX Night Haunt, 1280x720 DPR1) | recorded, compared vs Bevy 0.19.1 twin | `examples/psx-night-haunt?perf` + `bench/psx-night-haunt-bevy` |
| official-example suite vs three.js r160 (20 scenarios) | CPU gate 20/20, RAM 20/20 | `bench/examples.html?proto=paired` (paired+drain) |
| shim games (5 vendored OSS three.js games) | >= 600 frames, 0 errors | `bench/game-frame.html`, `bench/games.html` |

## Testing strategy

1. **Pure logic**: `blood test` for every package — math identities, pool invariants, spawn/despawn, ECS
   world/query/schedule/assets tests. No window, no wasm needed.
2. **Checksum gates**: deterministic sim + fixed seed -> hash of the state table after N steps, pinned per
   example (`bench/hash.mjs`, `bench/check-sums.mjs`, `bench/replay-check.mjs`, `scripts/check-pins.sh`;
   native golden via `native/build/weblood_native --golden-only`).
3. **ABI contract**: `tests/abi/abi-contract.mjs` (export allow-list, every export valid + edge cases).
4. **Doc drift gates**: `gen_ecs --check`, `gen-agent-docs --check` + `--check-release`, `gen-llms --check`,
   `scripts/doctest.mjs`, all wrapped by `weblood test` (7/7).
5. **End-to-end**: `scripts/e2e.mjs` (offline L0-L9, 10/10), `scripts/release-e2e.mjs` (L12 packaging, 25/25),
   browser L10/L11 evidence (`bench/results/2027-01-01-e2e-browser.json`).
6. **Differential vs three.js / Bevy**: official-example bench suite + Star Swarm (`games/star-swarm/bench.html`);
   PSX Night Haunt vs Bevy 0.19.1 twin (`bench/psx-night-haunt-bevy`, A/B screenshots + CPU frame numbers).

## Risks & mitigations

| risk | mitigation |
|---|---|
| Blood is pre-alpha; syntax churn between releases | pinned toolchain in use (Blood v0.0.28 via `~/.local/blood`); upgrade deliberately, one release at a time, with the full checksum suite green |
| wasm is single-threaded (no SharedArrayBuffer story yet) | design for 60 Hz × 10k entities single-threaded (proven in PoC); keep jobs out of scope until Blood ships a thread story |
| no direct DOM/WebGL from wasm | by design — the host shell is the bridge and stays ~300 lines |
| scope explosion (three.js has 10 years of features) | scope fixed by docs/PLAN_BEVY_TRANSITION.md phases + docs/GAPS.md backlog; skinning/animation, ECS, shadows, post, glTF are already in |
| solo project stall | every phase ends in a playable example; never merge a phase without one |

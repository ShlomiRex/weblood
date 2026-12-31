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
| kernel.wasm size | < 50 KB raw / < 25 KB gzip | `ls`/gzip in CI |
| `wl_step` @ 10k entities | < 0.5 ms (M-series, Chrome) | `bench/run.mjs` |
| `wl_render` @ 10k visible | < 0.3 ms | same |
| host shell | < 0.1 ms/frame | same |
| startup (fetch → first frame) | < 100 ms on localhost | same |

Blood's `@budget(max_heap_allocs: 0)` annotates every post-init hot path (the pattern
`pkg/gpu` uses) so allocation regressions fail at check time, not in production.

## Testing strategy

1. **Pure logic**: `blood test` for every package — math identities, pool invariants,
   spawn/despawn, collision. No window, no wasm needed.
2. **Checksum gates** (the pattern Blood's own `bench/bvr` suite uses): deterministic sim +
   fixed seed → hash of the state table after N steps, pinned per example. Any behavior
   change fails loudly. Same hashes must hold native vs wasm.
3. **Browser smoke**: `host/web/smoke.html` renders N frames and prints a checksum; driven
   headlessly by the repo's `bench/smoke.mjs`.
4. **Benchmarks vs budgets**: `bench/run.mjs` measures CPU ms/frame against the table above
   and refuses to pass if a budget is exceeded (like checksums, budgets are committed).
5. **Differential vs three.js**: the tunnel-runner example ships with a three.js twin;
   `bench/compare.mjs` reports CPU ms/frame side by side — the project's regression canary
   for "still faster than the default choice?"

## Risks & mitigations

| risk | mitigation |
|---|---|
| Blood is pre-alpha; syntax churn between releases | pin the toolchain in `package.blood`; upgrade deliberately, one release at a time, with the full checksum suite green |
| wasm is single-threaded (no SharedArrayBuffer story yet) | design for 60 Hz × 10k entities single-threaded (proven in PoC); keep jobs out of scope until Blood ships a thread story |
| no direct DOM/WebGL from wasm | by design — the host shell is the bridge and stays ~300 lines |
| scope explosion (three.js has 10 years of features) | v1 scope is fixed: meshes, one PBR-lite material, one light rig, fog, glTF static meshes. Animation/skinning are post-1.0 |
| solo project stall | every phase ends in a playable example; never merge a phase without one |

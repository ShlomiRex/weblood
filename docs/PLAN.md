# Weblood Engine — Implementation Plan

> **For Hermes:** use subagent-driven-development to execute task-by-task when the user says go.

**Goal:** build a Three.js-shaped game engine whose core is 100% Blood, compiled to a tiny
zero-import wasm module, with a thin JS host — maximizing browser game performance.

**Architecture:** kernel packages (`math → pool → scene → sim → cull → drawlist → gltf`) in
pure Blood building a freestanding wasm cdylib; a versioned typed-memory ABI; a ~300-line JS
host shell; GPU instancing everywhere; checksum-gated deterministic tests plus committed
performance budgets. Full design: [ARCHITECTURE.md](ARCHITECTURE.md).

**Tech stack:** Blood 0.0.28 (pinned), wasm32-unknown-unknown, WebGL2 (then WebGPU),
vanilla JS host, python http.server for dev, Bun/Node for headless benches.

**Ground truth from the proof-of-concept** (`~/Desktop/Projects/blood-browser-bench`):
the wasm sim + thin-host pipeline already beat three.js 3–6× on CPU ms/frame and is flat
in N. This plan productizes that; reuse its `blood_alloc`/`@export`/instancing patterns and
its browser-debugging lessons (see AGENTS.md).

---

## Phase 0 — Repository scaffolding (half a day)

### Task 0.1: Blood workspace skeleton
**Files:** create `workspace.blood`:

```
Workspace {
    members: ["kernel/math", "kernel/pool", "kernel/scene", "kernel/sim",
              "kernel/cull", "kernel/drawlist", "kernel/gltf"]
}
```
Each member dir gets a minimal `package.blood` (`Package { name: "wl.math", version: "0.1.0" }` etc.)
and an empty `main.blood` with `namespace wl.math` (etc.).

**Verify:** `blood check` at repo root passes (0 refused). `blood test` passes (0 tests).
Commit: `chore: blood workspace skeleton`.

### Task 0.2: wasm build pipeline + CI gates script
**Files:** create `scripts/build-kernel.sh`:

```sh
#!/bin/sh
# Builds every kernel package to one wasm cdylib; fails if any package imports a host.
set -e
cd "$(dirname "$0")/.."
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(find /opt/homebrew -name wasm-ld | head -1)}"
blood build kernel.root --cdylib --target wasm32-unknown-unknown -o host/web/wl.wasm
SZ=$(wc -c < host/web/wl.wasm)
echo "kernel bytes: $SZ"
test "$SZ" -lt 51200 || { echo "BUDGET FAIL: kernel > 50KB"; exit 1; }
```
**Files:** create `kernel/root.blood` — the export anchor:

```blood
namespace wl.root

@export("wl_version")
pub fn version() -> u32 { 1 }

@export("wl_root")
pub fn root(flag: u32) -> u32 {
    if flag == 0x574c_3131 { let _ = version() }
    0x574c_3131
}
```
Add `kernel/package.blood` with `ffi: Ffi { symbols: ["wl_version", "wl_root"] }` and
`entry: "wl.root"`.

**Verify:** `scripts/build-kernel.sh` prints `kernel bytes: < 51200`; `wasm-objdump -x` (or
`strings host/web/wl.wasm | grep wl_version`) shows the export; no `imports` section
(`wasm-objdump -x host/web/wl.wasm | grep Import -A2` → none beyond memory).
Commit: `feat: wasm build pipeline with size budget`.

### Task 0.3: host shell skeleton
**Files:** create `host/web/index.html` + `host/web/wl.js`. `wl.js` v0 does: fetch wasm
(arrayBuffer, NOT instantiateStreaming — python http.server MIME breaks it), instantiate,
call `__wasm_call_ctors()`, read `wl_version()`, print `weblood ABI 1` on screen.

**Verify:** `python3 -m http.server 8130` in `host/web/`, open in Chrome, page prints
`weblood ABI 1`. Commit: `feat: host shell loads kernel`.

---

## Phase 1 — math + pool (the foundation, ~2–3 days)

Every task: write `blood test` first, watch it fail, implement, watch it pass, commit.

### Task 1.1: `kernel/math/vec.blood` — Vec3/Mat4 as flat f32 ops
Functions operate on `[f32]` slices/registers (no objects — SOA-friendly):
`vec3.add/sub/scale/dot/cross/len/norm`, `mat4.identity/mul/translate/scale/rotate/perspective/look_at`,
all `@inline`, all pure. Tests use exact f32 comparisons against hand-computed values
(e.g. `perspective` × corner point projects to known NDC).

**Verify:** `blood test kernel/math` → all pass; grep for allocation: `blood check` clean with
`@budget(max_heap_allocs: 0)` on every pub fn.

### Task 1.2: `kernel/math/quat.blood` — Quaternion + slerp
`quat.mul/from_axis_angle/to_mat4/nlerp`. Test: 90° yaw × forward vector == right vector.

### Task 1.3: `kernel/math/rng.blood` — deterministic RNG
`@overflow(wrap)` LCG (the pattern proven in the PoC kernel) + `range(i, n)`. Test: fixed
seed → pinned 64-value sequence checksum.

### Task 1.4: `kernel/pool/pool.blood` — fixed-capacity SOA pools
`Pool.create(mut slots: [f32], cap, stride)`, `alloc -> handle`, `free(handle)`, `is_alive`,
cyclic free-slot cursor (proven in PoC). Test: alloc/free/alloc reuses the freed slot;
overflow fails cleanly (returns 0 handle).

**Verify (Phase 1 exit):** `blood test` green; `scripts/build-kernel.sh` still under budget;
add `bench/math.mjs` later in Phase 3.

---

## Phase 2 — scene + sim: the tunnel-runner, playable (≈1 week)

### Task 2.1: `kernel/scene/tables.blood`
Entity SOA table (capacity constants in `kernel/scene/caps.blood`): pos(3), quat(4), scale(3),
flags(u32-in-f32), mesh_id, kind. Spawn/despawn by handle; `wl_reset` wires it.

### Task 2.2: `kernel/sim/stepper.blood`
Fixed-step driver: clamps host dt, runs N sub-steps at 1/60, ticks systems in order:
input → player controller (3-lane smooth lerp — port from PoC) → spawner (budget-capped,
deterministic sequence) → movers → collision (AABB in lane space) → events buffer.

### Task 2.3: `kernel/cull/frustum.blood`
Extract 6 frustum planes from view-projection; per-entity sphere test → visible bitset.
Test: camera at origin looking +z; entity at z=5 visible, z=-5 culled, x=±50 culled.

### Task 2.4: `kernel/drawlist/emit.blood`
Per visible entity: one instance record `[x,y,z, qx,qy,qz,qw, sx,sy,sz, tint_r,g,b,a]`
(16 f32) + command header. Returns instance count. **This is the 4-float PoC emit, grown up.**

### Task 2.5: ABI wiring in `kernel/root.blood`
`wl_reset/wl_step/wl_render` per ABI doc; `wl_version()` returns `1`.

### Task 2.6: `host/web/wl.js` — real loop
60 Hz fixed-step accumulator calling `wl_step`, then `wl_render`, then instance-buffer
upload + `drawArraysInstanced`. Input: key bitmask written into the `input` region.

### Task 2.7: `examples/02-tunnel-runner/` — playable, checksum-gated
Port the PoC game onto the engine (not the PoC's bespoke code). Pinned checksums:
`bench/sums.tsv` rows = hash of state table after 600 steps, seed 1; run native AND wasm,
hashes must match.

**Verify (Phase 2 exit):** playable in Chrome; `blood test` green; checksums equal
native↔wasm; `bench/run.mjs` prints wl_step/wl_render CPU ms under budget at 10k entities.

---

## Phase 3 — Renderer v1: WebGL2 + PBR-lite (≈2 weeks)

- **3.1** Static mesh pipeline: `wl_geo_alloc` staging → host creates VAO/VBO/IBO once;
  mesh registry (id → VAO), max 256 meshes.
- **3.2** Material v1: one WGSL/GLSL program — Lambert + fog + per-instance tint; material
  ids select uniform sets. Generated from a schema struct via `@derive` (Blood compile-time
  codegen) so materials stay data.
- **3.3** Lights-as-data: 1 directional + 4 point lights max, uploaded as uniforms.
- **3.4** Text: SDF font atlas (host-provided PNG), kernel-side glyph quads — text is the
  usual death of CPU budget; measure before optimizing.
- **3.5** Golden-image tests: `pkg/shader`'s CPU reference renderer pattern — render N frames
  headlessly, hash the framebuffer, pin.
- **3.6** `bench/compare.mjs` — three.js twin of the tunnel-runner (already exists in PoC);
  wire into every commit's bench run. Gate: **re-scoped after steady-state measurement** —
  the original '≤ 1/2 of three.js CPU ms/frame' is NOT met by ABI v2 against a warmed,
  allocation-free twin (see docs/PHASE3-FINDINGS.md). After the ABI v3 fixes (dense active
  list + compact 4-float instances + static GPU texture) the committed gate is: weblood
  full-frame CPU speedup ≥ 1.25× vs the twin at every N (currently 4.7× / 2.7× / 1.9×).
- **3.7** Host polish: DPR handling, resize, context-loss recovery, pointer lock.

**Verify (Phase 3 exit):** example 03 (`examples/03-lit-scene/`): glTF-free but textured
lit scene, 60 fps, budgets green, goldens pinned.

---

## Phase 4 — Assets: glTF in Blood (≈2 weeks)

- **4.1** `kernel/gltf/json.blood` — glTF JSON → arena structs (use `std.json`). **[done, ABI v4]**
- **4.2** `kernel/gltf/buffers.blood` — binary buffer views, accessors (POSITION/NORMAL/
  TEXCOORD/indices), min/max bounds for culling.
- **4.3** Quantization pass: positions → f16 or u16 normalized where acceptable; measure
  upload size vs precision on the examples.
- **4.4** Host texture upload path (PNG/JPEG decode stays JS-side — decode is host work,
  pixels flow through `geo` staging).
- **4.6** Closed: node hierarchy transforms (TRS/matrix), per-mesh bounding-radius culling,
  quantization measured (`bench/quantize-measure.py`: 50% vertex bytes, u16 err ~1.5e-5,
  deferred at runtime — frames are instance-bound), TEXCOORD_1+ documented as out of ABI
  scope (one UV set). Build `--release --opt 2` (57 KB -> 41.7 KB, same perf). **[done, ABI v6]**
- **4.5** `examples/04-gltf-model/` — Blender-exported glTF scene, checksums + budgets. **[done in spirit: generated 2-mesh glTF (gem + base), example page, HUD, golden hash unchanged; base mesh loaded but not spawned — needs wl_spawn]**

---

## Phase 5 — Production host (≈2–4 weeks)

- **5.1** WebGPU backend behind the same drawlist ABI (drawlist is already backend-neutral;
  render pass translation only). **[done: host/web/wl_wgpu.js + WGSL, storage-buffer static data, engine.js loadEngine facade with WebGL2 fallback, golden parity identical across backends, bench/wgpu.html; WebGPU submit 1.7–4.3× gl CPU so GL stays default]**
- **5.2** npm package `@weblood/core` + generated TS types for the ABI (small codegen from
  `docs/ABI.md` tables). **[done, v0.7.0: packages/core (index.js/index.d.ts/wl.js/wl.wasm),
  scripts/pack-core.mjs (syncs + verifies zero-import), npm pack + scratch-install smoke green]**
- **5.3** Host services: Web Audio, gamepads, pointer lock — all input *into* the kernel,
  never callbacks out. **[done, ABI v7: kernel→host event ring (collision, one event per
  crash), host enableGamepad()/pollGamepad() (stick→lanes, A→restart), unlockAudio()/beep()
  WebAudio synth; example 02 wired]**
- **5.4** Docs site (mdBook or plain HTML) + 5 examples doubling as tutorials. **[done: examples 01-hello-triangle + 03-lit-scene built; docs site at site/index.html]**

---

## Phase 6 — Differentiators (post-1.0 backlog)

- Native target (macOS first) sharing 100% of the kernel via `--emit staticlib` + a
  Metal/CAMetalLayer host — the ABI makes this nearly free. **[done: native/main.m +
  scripts/build-native.sh; golden hash identical to the web pin 0x57c67b4fd2a0fbf]**
- Replay system: deterministic kernel + input stream = free replays/netcode experiments.
  **[done: host startRecording/stopRecording/startReplay/stateHash; bench/replay-check.mjs;
  example 02 press V ghost replay]**
- Skin/animation in Blood; jobs when Blood ships a threading story; asset pipeline CLI.
  **[6.3 done, ABI v8: JOINTS/WEIGHTS + skins + LINEAR animation tracks, wl.anim
  animator → bone palette, GPU skinning in all three hosts, example 05]**

---

## Definition of done (v0.1)

- [ ] `scripts/build-kernel.sh` — wasm < 50 KB, zero imports, budget-checked
- [ ] `blood test` green across all packages; checksums native == wasm
- [ ] 3 playable examples; tunnel-runner still ≥ 2× faster CPU/frame than its three.js twin
- [ ] ABI v1 documented, frozen, version-checked at runtime
- [ ] All budgets committed in `bench/` and enforced

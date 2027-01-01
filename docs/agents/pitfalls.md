# weblood pitfalls — symptom → cause → fix (read before debugging)

## Silent killers (black frame or no-op, often with GL error 0)

1. **Black frame, GL error 0, only untextured materials broken** → a `sampler2D` uniform left at its
   default unit 0 collides with `u_static` (sampler2DArray, unit 0); `drawElementsInstanced` fails
   with 1282. Diagnose with `gl.validateProgram(prog)` + `getProgramInfoLog` ("Two textures of
   different types use the same sampler location"). Fix: assign EVERY sampler uniform in
   `initUniformLocs` (u_shadowMap=3, u_aoMap=4, u_emisMap=5, u_envMap=5, ...).
2. **Draws use stale program/uniforms after a pass** → any GL state change outside the draw must
   call `this._invalidateDlist()` (`state[H_DLIST_GEN] = -1`, `_lastMat = -1`, clears `_tu`/`_matCache`).
3. **Transforms/rotation silently ignored** → entity transform lives in the static GPU region
   (`STATIC_BASE + slot*STATIC_STRIDE`: quat 0..3, scale 4..6, tint 8..10); `setPos` writes the entity
   record pos 0..2. Writing the wrong offsets is a silent no-op.
4. **Host views turn NaN / writes no-op after an allocation** → `blood_alloc` can grow wasm memory and
   detach typed-array views. Call `w.refreshViews()` after allocating (the ECS `ecsInit` does).
5. **`let mut x = ...` fails to parse** → Blood locals are mutable by default (`let x = ...`); only
   call-site `mut` on slice arguments (`foo(mut state)`). Array lengths are literals.
6. **Caps mismatch** → `kernel/scene/caps.blood` literals must equal the host mirrors (`host/web/wl.js`
   ABI, `wl_wgpu.js`, `native/main.m`, `bench/hash.mjs`, `bench/replay-check.mjs`, docs/ABI.md).
7. **CDN / absolute three URL** → the shim SW rewrites unpkg three builds + stats module; local vendored
   builds are `/games/build/three.module.js`. A new external URL needs a SW rule (never edit games/**).
8. **Stale JS after editing host files** → bump `?v=N` cache-busters / CDP `Network.setCacheDisabled` +
   `Page.reload(ignoreCache=true)`; `wl.js`'s static imports need their own `?v=` bump.
9. **Headless fps looks terrible** → rAF is throttled; use CPU/GPU medians from the paired protocol.
10. **Tests green after a docs/code mismatch** → run `node scripts/gen_ecs.mjs --check`,
    `node scripts/gen-agent-docs.mjs --check`, `node tests/abi/abi-contract.mjs` — they fail on drift.

## ECS-specific (ABI 25)

- Entity handle = `gen*cap + slot + 1` (0 = none). A despawned handle fails `is_alive`/`has`/`set`/`get`
  (returns default/0) — never index columns by handle directly; use `slot_of(e, cap)`.
- Query terms: reads/writes/with must be PRESENT, without must be ABSENT. `writes` does NOT auto-add a
  component (Bevy semantics) — `add` it first.
- Queries currently scan slots `0..cap` (O(cap)); dense-list optimisation is planned.
- `wl_world_spawn_bundle(prefab)` is 1-based for prefabs (0 = plain entity) because 0 is reserved.
- Deferred `OP_SPAWN` returns no handle to the caller (prefab/spawn handle tracking lands with P1).
- Gradient/ordering conflicts: two systems in the same set that write the same component (or write what
  the other reads) need `.before`/`.after`; codegen fails the build otherwise.
- `wl_extract` writes 8-float header + 12-float records; the host must size the out slice for
  `8 + cap*12` floats or it traps on the bounds check.

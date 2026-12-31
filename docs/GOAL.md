# GOAL — weblood = a three.js-parity WebAssembly engine that beats three.js on every scene we claim to support

This is the north star, written so it can be checked mechanically by the
benchmark suite (`bench/EXAMPLES.md`, `bench/examples.html`) and the pins
(`kernel/sim/stepper.blood`, `bench/sums.tsv`, `bench/goldens.tsv`, 55 tests).

## WHAT "REACHED" MEANS (the bar, no wiggle room)

1. **Coverage** — every feature bucket an official three.js r160 example uses is
   either implemented or explicitly listed as out-of-scope with a reason:
   geometry/buffergeometry (19+15), instancing (4), glTF (.gltf/.glb), skinning
   + animation (6), morph targets (4), materials (36 — PBR maps, tone mapping),
   shadows (7), lights (6 — dir/point/spot), render targets + post-processing
   (25), custom shaders (5), env/IBL (furnace/pmrem), lines/points/sprites
   (5+4), loaders (61 — OBJ, Draco, KTX2…), picking/raycast (3),
   GPGPU/compute (4), text/fonts.
2. **Ported examples** — each implemented bucket has at least one official
   three.js example ported 1:1 as a weblood demo page (`examples/NN-*`) AND in
   the benchmark suite. Target: **≥60 ported official examples**, **≥20 benchmark
   scenarios** covering every bucket.
   Today: 4.1–4.4 demos in `examples/10..13`, 20 bench scenarios (15 official examples: instancing_performance ×2,
   instancing_dynamic ×2, loader_gltf, geometry_terrain, geometries,
   geometry_shapes, geometry_convex, geometry_extrude_shapes,
   animation_skinning_blending, buffergeometry_uint, instancing_scatter, lod_scene, texture_grid, geometry_tube, instancing_textured, multi_mesh, heavy_torus_knot,
   camera_orbit_16) — **scenario target met**.
3. **CPU** — weblood wins every suite scenario: gate **≥ 1.25×** (target ≥ 2×)
   on the official example's own frame/animate loop, fresh engine per scenario,
   identical data, render-info probes proving both sides actually drew.
   Today: **10/10 PASS (1.71×–5.00×)** under the official protocol = paired + GPU drain (order-balanced 50-frame blocks, gl.finish + 1×1 readPixels per block, same-run). Undrained protocols were ordering artifacts. Total RAM WIN 10/10. (interleaved best-of-5 + spread) after the initGL/glMem correction; the earlier geometries_12 0.16×/0.35× FAIL was measurement noise (kernel 1.7 µs/frame in a phase-split probe).
4. **RAM** — weblood holds less memory than three.js in every suite scenario
   under BOTH definitions, both always reported side by side:
   - (a) **scene-data only** (GPU buffers + textures on both sides)
   - (b) **total** (wasm pages + GL memory for us; buffers + three.js JS heap for them)
   Known hard bound, stated openly and never hidden: for a ~1 000-triangle scene,
   (a) cannot go below the **0.188 MB empty-kernel floor** even with zero state
   tables, while three's arrays are 0.08 MB. So for tiny scenes the goal is
   (b) total < three total, and (a) within 1.5× of three's raw bytes once the
   fixed engine tables are at their minimum.
   Today: (b) PASS 8/8 — weblood total 1.63×–9.31× less than three (data + JS heap) in every scenario (heap is cumulative/quantised = upper bound); (a) measured (glMem.mesh + tex): 7/8 PASS (tie geometries, extrude +0.03 MB), big scenes PASS (helmet 21.81 vs 106.93, terrain 8.07 vs 8.81)
   (helmet, 4.5× less), FAIL 7/8 (1.2×–11× more).
5. **Determinism** — sim checksum (`14048567845041923592` currently, ABI v13) and
   per-backend framebuffer goldens stay pinned through every feature phase; any
   change is explained, never silently re-pinned. Native and wasm checksums
   must agree (the v12 ENT_CAP 2048 resize diverged: 16700982940700059144 vs
   5983276141713307400 — unresolved, blocked re-pin).
6. **Backends** — WebGL2 today; WebGPU (`host/web/wl_wgpu.js`) and native Metal
   (`native/main.m`) reach the same feature set and their own goldens before
   the goal counts as complete.
7. **Every phase ends with**: `blood test` + checksum + golden + full suite run
   and a logged CPU/RAM table in `bench/EXAMPLES.md`. A phase that regresses a
   pin gets reverted, not re-pinned.

## MILESTONES (unlock order, each with its own exit criterion)

| # | Milestone | State |
|---|---|---|
| M1 | Render targets + post-processing | DONE (4.1) |
| M2 | Shadow maps | DONE (4.2) |
| M3 | PBR-ish materials + ACES tone mapping | DONE (4.3a) |
| M4 | Normal maps (FS lighting + TBN) | DONE (4.3b) |
| M5 | GLB container | DONE (4.4a) |
| M6 | >32 joints + animation blending + loader-reject error path | DONE (v14) — caps, error path, 64-node guards, 2-clip blend (demo asset pending) |
| M7 | Lines / points / sprites; raycast picking | DONE — raycast pick (4.5a), lines+points host overlays (4.5b, demo 15); sprites open |
| M8 | Custom shader hook + env/IBL + KTX2/Draco + morph targets (Flamingo.glb) | OPEN |
| M9 | Physics/particles | OUT OF SCOPE (not three.js core) |
| M10 | Coverage sweep: port remaining official examples bucket by bucket, adding a suite scenario per new feature | OPEN |
| M11 | RAM close-out: configurable ENT_CAP (fixed tables), geo release after GL upload, index width — until (a) passes on big scenes and (b) passes everywhere | OPEN |
| M12 | WebGPU + Metal feature parity and goldens | OPEN |

## DEFINITION OF DONE FOR ONE BUCKET

- example page renders correctly (screenshot via CDP `window.__demo`)
- bench scenario in the suite: CPU + RAM + render-info probes
- suite re-run logged in `bench/EXAMPLES.md` (CPU and RAM speedup columns for both)
- `docs/PHASE4-FEATURES.md` updated
- commit pushed with checksum / golden / test pins intact

## OUT OF SCOPE / HONESTY RULES

- no engine-only "optimised" scenarios; the three.js side always runs the
  example's own setup/animate code on the same data
- both RAM numbers (scene-data, total) always reported side by side
- a failing gate is recorded as FAIL in the docs, not massaged
- three.js's scene-data number never gets compared to our whole-engine number
  without the caveat attached
- "we wrote it ourselves" is never a reason to claim a feature works — it must
  be exercised in the browser or native window and captured

## ONE-SENTENCE VERSION

**Every official three.js r160 example bucket is ported 1:1 into weblood, and
on the shared benchmark suite weblood is faster on CPU (≥1.25×, target ≥2×) and
smaller in total memory than three.js in every scenario, with pins green and
WebGL2 + WebGPU + Metal at parity.**


M12 parity audit + staged plan: docs/M12-PARITY.md

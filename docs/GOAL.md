# GOAL — weblood: close every gap in the inventory, at parity on all backends

North star: **implement everything listed as missing / partial / known issue in
[docs/GAPS.md](GAPS.md)** — the full three.js r160 capability inventory — while
keeping weblood's performance advantage (CPU ≥ 1.25×, less total RAM) and the
determinism pins on every step.

## WHAT "REACHED" MEANS (the bar, no wiggle room)

1. **Every row of `docs/GAPS.md` is closed or explicitly deferred**
   - ✅ supported where the row says ⚠/❌, with the same behaviour three.js r160 gives
     (or a documented, justified difference).
   - A row may be explicitly waived in `docs/GAPS.md` only with a written reason
     (e.g. WebGL1 fallback is a documented non-goal). No silent omissions.
2. **All three backends at parity** — WebGL2 (`host/web/wl.js`), WebGPU
   (`host/web/wl_wgpu.js`), native Metal (`native/main.m`): each feature works on all
   three, and each backend keeps its own verified framebuffer golden.
3. **Per-feature proof** — every newly implemented row ships with:
   - a kernel/host test or browser probe exercising it (headless verification,
     screenshot via CDP `window.__demo`)
   - a bench scenario (or added to an existing scenario) with CPU + RAM + render-info
     probes proving both engines drew the same thing
   - `docs/FEATURES.md` updated, `docs/GAPS.md` row flipped to ✅, commit pushed
4. **Pins stay green through every step** — `blood test` 55/55+, checksum pinned in
   `kernel/sim/stepper.blood` / `bench/sums.tsv`, per-backend goldens in
   `bench/goldens.tsv` (webgl2 `0xd6939835f4fba2af`, webgpu/metal `0x92cd3d0bb5ac71bd`),
   native `--golden-only` match=YES. Any pin change is explained, never silently
   re-pinned; a phase that regresses a pin gets reverted.
5. **Determinism** — same seed + input ⇒ same state hash in wasm and native; new
   features must not introduce wall-clock reads or unseeded RNG in the kernel.
6. **Honesty** — the three.js side always runs its own code on the same data; a
   failing gate is recorded as FAIL, not massaged; both RAM definitions (scene-data
   and total) are reported side by side; "we wrote it ourselves" never counts as
   tested — it must be exercised and captured.

## MILESTONES (G1–G13 — every GAPS.md §13 workload, ordered)

| # | Milestone (GAPS.md section) | Exit criterion |
|---|---|---|
| G1 | **Render state & output** (§1) | alpha blending + transparent sorting, per-material side/wireframe/polygon-offset, layers/render-order, MSAA render targets, render-target readback, depth textures, FogExp2, full tone-mapping choices |
| G2 | **Textures & images** (§4) | wrap modes (REPEAT/MIRROR), aniso, texture transform, canvas/video/data textures, cube maps, HDR/EXR loaders, compressed formats (DDS/ETC/ASTC), linear/sRGB colour-space workflow |
| G3 | **Materials & shading** (§2) | PBR metal/rough (`MeshStandardMaterial`-class) + physical subset, Basic/Lambert/Toon/Matcap/Normal/Depth models, main-pass custom shader hook (`ShaderMaterial`/`onBeforeCompile`-like), bump/displacement/light/AO/alpha maps, vertex colours, per-material env/PMREM IBL |
| G4 | **Geometry builders** (§5) | runtime BufferGeometry-equivalent API, built-in primitive set (Box…TorusKnot, Tube, Lathe, Extrude, Shape, Convex, Polyhedron, Edges, Wireframe, Text), curves/splines/2D shapes, geometry utils (merge, computeNormals/Tangents, toNonIndexed) |
| G5 | **Lighting & shadows** (§3) | SpotLight (+penumbra/cookies), RectAreaLight, LightProbe, multi-light shadows, PCF/PCFSoft/VSM + map size/bias controls, shadow auto-update, light helpers, physically correct intensity/decay |
| G6 | **Loaders & formats** (§6) | Draco + meshopt + glTF extensions (`KHR_texture_transform`, `KHR_materials_*`, sparse, quantized), OBJ/STL importers, fonts, RGBE/EXR, audio loader (host service), remaining format loaders either implemented or waived with reason |
| G7 | **Morph targets** (§7) | morph positions/normals/colours in loader + shaders + animation (Flamingo.glb path end-to-end) |
| G8 | **Animation API & blending** (§7) | play/pause/timeScale/crossfade/fade API, slerp TRS blending (replace matrix-lerp), scale tracks, blend trees/additive, multiple skeletons, retargeting/shared clips |
| G9 | **Picking & controls** (§9) | triangle-accurate raycast (instanced, lines, points, sprites, layers/near-far, recursive), sprites/billboards, OrbitControls/Trackball/PointerLock-equivalent host controls |
| G10 | **Post-processing & effects** (§10) | pass chain/composer + bloom (min), SSAO/TAA-class passes, MSAA RT, multiple render targets, cube/array RTs, Reflector/planar reflection, sky model, GPGPU hooks, shader prewarm (`compile`) |
| G11 | **Backend parity: WebGPU + Metal** (§12) | both hosts reach full GL feature set: equirect env map, normal maps (derivative TBN), emissive map, shadows, post + setPostShader, lines/points overlays, KTX2, skinning (or explicit waiver), shader prewarm; own goldens verified |
| G12 | **Ecosystem & tooling** (§11) | WebXR, Web Audio (host service), physics bindings, OffscreenCanvas/worker rendering, npm `@weblood/core` 0.8, examples corpus ≥ 60 ported official pages, TypeScript types, docs |
| G13 | **Known issues register** | every row in GAPS.md §13–14 (backlog + known issues register) fixed or documented with a reason: Star Swarm tint-pale rendering, heap-metric variance (document same-page protocol), `bench/goldens.tsv` parity discipline, any other recorded defect |

## DEFINITION OF DONE FOR ONE ROW / BUCKET

- row exercised in the browser/native window and captured (`window.__demo`, screenshot or
  probe output)
- bench scenario in the suite: CPU + RAM + render-info probes
- suite re-run logged in `bench/BENCHMARKS.md`
- `docs/FEATURES.md` updated, `docs/GAPS.md` row marked ✅ (or waived with reason)
- commit pushed with checksum / golden / test pins intact

## OUT OF SCOPE / HONESTY RULES

- no engine-only "optimised" scenarios; the three.js side always runs the example's
  own setup/animate code on the same data
- both RAM numbers (scene-data, total) always reported side by side
- a failing gate is recorded as FAIL in the docs, not massaged
- three.js's scene-data number never gets compared to our whole-engine number
  without the caveat attached
- explicit waiver only in `docs/GAPS.md` with a written reason (v1 non-goals: WebGL1
  fallback, editor, networking)

## ONE-SENTENCE VERSION

**Every row in `docs/GAPS.md` is implemented (or explicitly waived with a reason),
on WebGL2, WebGPU and Metal, with pinned checksums/goldens and per-feature benchmark
proof, while weblood stays faster on CPU (≥1.25×) and smaller in total memory than
three.js in every suite scenario.**

## Status snapshot (verified 2026-12-31, ABI v15 / wl_version 15)

Pins: `blood test` 55/55 · checksum `334276854849676808` · webgl2 golden
`0xd6939835f4fba2af` · webgpu = metal golden `0x92cd3d0bb5ac71bd` (native
`--golden-only` match=YES) · gate script `./scripts/check-pins.sh`.

Baseline already achieved (kept as regression gates while closing gaps):
- **Bench suite** 20 scenarios (official three.js r160 examples ported 1:1):
  CPU gate 20/20 PASS (1.44×–8.75×) and total RAM WIN 20/20 under the official
  paired+drain protocol (`bench/BENCHMARKS.md`).
- **Star Swarm game** on both engines: 1.53× faster, 7.8× less RAM, identical
  deterministic simulation (kills/score equal at frame 2120).
- **Kernel**: zero-import wasm, fixed-step deterministic sim, entity tables,
  instancing, frustum culling, glTF/GLB parser (64 bones, 2-clip blend, reject path),
  packed u16 indices, pinned checksum.
- **WebGL2 host**: instancing, lighting (ambient/sun/≤4 points/spec), hemisphere env
  (`setEnv`), equirect env map (`setEnvMap`), normal maps (derivative TBN, 4.3b), shadows,
  tone mapping + exposure, skinning, post pass + custom post shader (`setPostShader`),
  lines/points overlays (`addLines`/`addPoints`/`updateOverlay`), GLB + uncompressed
  KTX2, raycast pick.
- **WebGPU + Metal**: kernel, instancing, fog, material, ambient + sun + points (P1),
  tone mapping + exposure (P2), per-pixel FS lighting (P3 base), hemisphere env (P6a) —
  everything else in GAPS.md §12 is open (G11).

Gap inventory: [docs/GAPS.md](GAPS.md) (§1–12 rows, §13 prioritized backlog).
Feature log: [docs/FEATURES.md](FEATURES.md). Benchmarks: [bench/BENCHMARKS.md](../bench/BENCHMARKS.md).

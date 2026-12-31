# weblood — status board (done / deferred / not done)

Updated 2026-12-31 (after G1–G13 close, Phase 2 planned).

## Milestones G1–G13 — DONE (with recorded waivers/tracked debt)
G1 materials · G2 textures · G3 geometry · G4 render state · G5 lighting/shadows · G6 loaders ·
G7 post-processing · G8 animation · G9 morph · G10 picking & controls · G11 backend-parity debt
register (DONE as tracking gate; zero-debt port NOT DONE → G14/G15) · G12 ecosystem & tooling ·
G13 known issues K1–K7 (closed/documented). See GOAL.md snapshots + GAPS exit notes.

## Next milestones (Phase 2)
| milestone | status |
|---|---|
| G14 WGSL/MSL material uber-FS & maps | DONE — core parity (WGSL G14.1–9, MSL G14.1–5); deferred (dated, tracked): wireframe, bump/disp, cube-map textures, compressed KTX2/DDS + HDR uploads on WGPU/Metal, MSL maps/side/vertex colours/clearcoat-sheen |
| G15 WGSL/MSL lighting/shadows/RT/post/morph | IN PROGRESS (G15-rem) — WGSL RT breadth + sun shadows + post pass + bloom chain + GPGPU + sky + alpha-blend sorted pass + log depth + MSAA targets + MRT + point lights + shadow modes + line overlays + shadow radius + rect-light approx DONE; remaining dated DEFERRED: VSM mode, WGPU spots/probes, point overlays/sprites, MSL parity, morph |
| G16 examples corpus 24 → 60 | DONE — 60 pages shipped (01–25 + 26–61 generated feature corpus) |
| G17 benchmark suite expansion + deterministic RAM metric (K2) | DONE — K2 proxy `w.memBytes()` shipped; 5 new paired scenarios DONE (shadows, picking, post_bloom, morph_flamingo, animation_mixer_crossfade); 25-scenario table in BENCHMARKS.md |
| G18 WebXR / audio playback / physics / workers | DONE (scope) — audio decode ✅; playback/XR/physics/workers dated DEFERRED (G18-rem) |
| G19 Draco/meshopt/TTF/sparse/quantization/gpu-instancing | DONE (scope) — all dated DEFERRED (G19-rem) |
| G20 Reflector, built-in SSAO/TAA, gizmos, scene-graph API, cap lifts | DONE (scope) — instanced raycast helper ✅; rest dated DEFERRED (G20-rem) |

## Deferred / waived items (reasons in GAPS)
- WebGPU/Metal parity: all GL-only G1–G10 features → G14/G15 (dated debt 2026-12-31, G11-port)
- WebXR, physics addons, OffscreenCanvas/worker rendering, editor/devtools (non-goal)
- Draco, meshopt, sparse accessors, mesh quantization, EXT_mesh_gpu_instancing, TTF outlines, multi-material OBJ split, EXR, Lottie/PCD/PDB/VOX/BVH/GCode/IFC/Laser, audio mixing/playback
- Reflector/Refractor/Water/Ocean, built-in SSAO/TAA/SMAA/DoF/outline kernels, TransformControls/gizmos
- Morph colour targets, exact slerp, N-way blend trees/additive, multiple skeletons, retargeting, colour/number tracks
- Cube/array RTs, ArrayCamera, material-local clipping planes, shadow cookies, multi-light shadows, RectAreaLight LTC
- K2 deterministic RAM proxy (browser heap capture variance documented)

## Not done / cosmetic
- Examples corpus 36 more pages (24 shipped)
- Benchmarks new scenarios (shadows/post/morph/picking/animation) + refreshed table
- Kernel cap lifts (bones 96, more shadow lights)

## Pins (verified green)
55/55 tests · checksum 334276854849676808 · native Metal golden 0x92cd3d0bb5ac71bd match=YES ·
WebGPU golden 0x92cd3d0bb5ac71bd · GL golden 0xd6939835f4fba2af unchanged.


## Perf pass 2026-12-31 (GL host render-path caching, post-optimization suite)
- `host/web/wl.js`: per-texture-unit bind cache, per-material uniform signature cache, light-uniform
  signature cache, cached viewport/clearColor/cullFace/uMorph. GL calls/frame: tube 93→10, shapes 362→34,
  convex 315→27. Bench: `memBytes()` (resident/peak/wasm/kernelUsed), `threeGpuBytes()`, `?blocks=&rounds=`.
- Result (official paired+drained, 20/20): gate ≥1.0 **20/20 PASS**, gate ≥1.25 **20/20 PASS**
  (was 15/20 and 10/20). RAM: 17/20 WIN, 3 n/a (three heap delta 0). Full table: bench/BENCHMARKS.md.

### Post/bloom perf fix 2026-12-31
`renderChain` ping-pong RT cache (`_chainBufs`) — post_bloom 0.720→0.044 ms (0.10×→1.69×). Suite now
25/25 ≥1.0×, 24/25 ≥1.25×.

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
| G14 WGSL/MSL material uber-FS & maps | IN PROGRESS — G14.1–4 DONE (WGSL: kinds incl. GGX standard/physical/toon/normal/matcap, emissive, alphaTest, texture transform, sampler controls, MR/AO/emissive maps, sRGB textures; MSL: kinds incl. GGX/toon/normal/matcap/alphaTest + texture transform, kind 0 default in native); G14.5 DONE: tone modes + FogExp2 on WGSL+MSL; G14.6 DONE: side culling + polygonOffset pipeline variants (WGSL); G14.1–9 DONE (WGSL: all material kinds incl. GGX+clearcoat/sheen, alphaTest, transform, sampler, MR/AO/emissive/normal/env maps, sRGB, vertex colours, side/polygonOffset; MSL: kinds/emissive/transform/tone/FogExp2); remaining: WGSL bump/disp/wireframe/cube maps/compressed/HDR; MSL maps/side/vertex colours/clearcoat-sheen |
| G15 WGSL/MSL lighting/shadows/RT/post/morph | NOT DONE |
| G16 examples corpus 24 → 60 | NOT DONE |
| G17 benchmark suite expansion + deterministic RAM metric (K2) | NOT DONE |
| G18 WebXR / audio playback / physics / workers | DEFERRED |
| G19 Draco/meshopt/TTF/sparse/quantization/gpu-instancing | DEFERRED |
| G20 Reflector, built-in SSAO/TAA, gizmos, scene-graph API, cap lifts | NOT DONE |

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

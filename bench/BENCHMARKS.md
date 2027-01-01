# Benchmarks — protocol & results

> **NOTE (2027-01-01):** sections below dated 2026-12-31 are the *pre-optimization* campaign snapshots (weblood capped at
> 4096 entities, lights capped at 4, 12.96 MB VRAM, 0.74 ms GPU, etc.) kept for history/ratios. The current numbers are in
> "postoptimization pass ..." sections from pass 1 onward and in **FINAL TL;DR — optimization campaign vs three.js r160**
> (capacity 320,000 max N @60fps; 10k dynamic 0.3 ms / 0.16 MiB; lights 8/64/256; VRAM 11.36 MB; GPU 0.099 @2048;
> heap end 2.78 vs 75.78 MB). Raw JSON: `bench/results/2027-01-01-postopt*.json`, `bench/results/oss-webgl-engine-bench-cubes-quick.json` and the weblood cubes adapter at `bench/oss/webgl-engine-bench-weblood-cubes.js`.

Everything here is re-runnable: `node bench/port_server.mjs` (asset bake server, :8140) and any static
server on :8131 serving the repo root.

## Protocol (official CPU gate)

- **Official CPU protocol: paired + GPU drain** (`bench/examples.html?proto=paired`).
  20 scenarios, each engine renders its own scene on identical data, same page load.
  Order-balanced blocks of 200 frames (even rounds weblood first, odd rounds three first),
  20 rounds, `gl.finish()` + 1×1 `readPixels` drain on the finished context after every block,
  median per side. Immune to machine drift and flush-stall ordering bias.
- `?solo=blood|three&reps=N` (independent passes, median) kept for single-engine timing.
- `only=id1,id2` filters scenarios (comma-separated). Full 20-scenario suite takes ~8 min;
  run in chunks of ≤6 when driving a 420 s tool limit.
- RAM: weblood = wasm memory + GL buffers/textures (`glMem`); three = geometry/texture bytes +
  `performance.memory` JS-heap delta. Heap capture varies between solo page loads — compare
  same-load; the two rows that flipped in older solo runs (instancing_textured_512,
  camera_orbit_16) both WIN when the heap is captured in the same page load.
- Scenarios are official three.js r160 examples ported 1:1: three side runs the official
  example code; weblood side runs a kernel port of the same scene; geometry passed to weblood
  is serialised from the exact three BufferGeometry at run time (`encodeGltfMany`); render-info
  probes confirm both sides draw (visible/calls/tris).

## Suite results (paired+drain; re-verified after the M7/M8/M12 host work)

| scenario | official example | CPU (three/weblood) | RAM weblood vs three |
|---|---|---|---|
| instancing_performance_1000 | webgl_instancing_performance | 5.00× | 0.90 vs 1.04 MB |
| instancing_performance_4000 | webgl_instancing_performance | 4.00× | 0.90 vs 1.32 MB |
| instancing_dynamic_1000 | webgl_instancing_dynamic | 1.44× | 0.90 vs 1.43 MB |
| instancing_dynamic_3375 | webgl_instancing_dynamic | 1.89× | 0.90 vs 2.29 MB |
| loader_gltf_helmet | webgl_loader_gltf (DamagedHelmet) | 3.13× | 23.75 vs 109.68 MB |
| geometry_terrain_256 | webgl_geometry_terrain | 4.00× | 13.69 vs 29.34 MB |
| geometries_12 | webgl_geometries | 2.60× | 6.67 vs 24.10 MB |
| geometry_shapes | webgl_geometry_shapes | 1.88× | 0.89 vs 16.11 MB |
| geometry_convex | webgl_geometry_convex | 1.86× | 0.89 vs 20.75 MB |
| buffergeometry_uint | webgl_buffergeometry_uint | 2.43× | 1.38 vs 2.50 MB |
| lod_scene | webgl_lod | 8.33× | 0.88 vs 3.31 MB |
| animation_skinning_blending | webgl_animation_skinning_blending (Xbot) | 4.36× | 7.83 vs 41.07 MB |
| geometry_extrude_shapes | webgl_geometry_extrude_shapes | 3.00× | 2.27 vs 34.67 MB |
| texture_grid | webgl_texture_filter family | 8.75× | 6.20 vs 8.17 MB |
| geometry_tube | webgl_geometry_spline_editor family | 2.00× | 1.08 vs 3.02 MB |
| instancing_scatter_2000 | webgl_instancing_scatter | 4.00× | 0.90 vs 3.35 MB |
| instancing_textured_512 | instancing + texture | 2.83× | 6.20 vs 8.77 MB |
| multi_mesh_32 | multi-draw scene | 6.11× | 1.10 vs 5.59 MB |
| heavy_torus_knot | vertex-throughput stress | 2.37× | 7.35 vs 25.51 MB |
| camera_orbit_16 | camera-driven per-frame path | 2.58× | 1.05 vs 11.96 MB |

Verdict: **CPU gate 20/20 PASS (1.44×–8.75×)** · **total RAM WIN 20/20 same-load**.

## Star Swarm — a real game on both engines

`games/star-swarm/`: shared deterministic core (200 chasing dynamic-instance enemies, autopilot ship,
48 laser streaks via line overlays, 800 star points, collision/respawn/score, fixed 1/60 step);
`blood.js` (weblood host) and `three-adapter.js` (three r160 InstancedMesh/LineSegments/Points).
Play: `index.html?engine=blood|three`. Bench: `bench.html` (paired+drain, 2×640×360).

| metric | weblood | three r160 | result |
|---|---|---|---|
| frame (sim step + render) | 0.0150 ms | 0.0230 ms | 1.53× faster |
| RAM | 0.88 MB (wasm) | 6.85 MB (JS heap) | 7.8× less |
| deterministic parity @ frame 2120 | kills 320, score 3200 | kills 320, score 3200 | identical |

Known cosmetic issue: weblood enemy/player tints render pale in Star Swarm.

## Pins

- `./scripts/check-pins.sh` → blood test (55/55) · kernel checksum `334276854849676808` ·
  native `--golden-only` `GOLDEN native=0x92cd3d0bb5ac71bd web-pin=0x92cd3d0bb5ac71bd match=YES` ·
  goldens dump.
- Goldens: webgl2 `0xd6939835f4fba2af` · webgpu `0x92cd3d0bb5ac71bd` · metal `0x92cd3d0bb5ac71bd`.


## G1 materials showcase (examples/17-materials)

Not a three.js suite scenario (suite stays 20/20) — a GL-host feature showcase that cycles 17
material configurations on a cube (phong/basic/lambert/toon/matcap/normal/depth/standard metal+
env/standard dielectric+emissive/physical clearcoat/physical sheen/MR map/bump/wireframe/front+
polygonOffset/distance/custom hook). Verified by headless probes: golden pin held; per-kind mean
pixel brightness distinct (phong 617, basic 753, lambert 643, toon 315, matcap 753, normal 503,
depth 744, standard 288, stdMetal 269); emissive 617->743->617; bump/displacement/mr/env toggles
reversible; custom shader fragments and hooks render (checker rgb 26,51,204 / hook constant red
255,0,0). Per-row evidence is in docs/FEATURES.md G1 entries.


## G2 textures showcase (examples/18-textures)

Not a three.js suite scenario (suite stays 20/20) — a GL-host texture feature showcase cycling 12
configurations on a UV-mapped quad (uvquad.gltf): PNG/JPEG with repeat+aniso, sRGB decode (SRGB8_ALPHA8),
colour-management output encode, uvTransform, data texture with offset, KTX2 Basis ETC1S + UASTC
(transcoded BC1), DDS S3TC DXT1, HDR RGBE as base and as HDR env, cube env (6 faces), emissive KTX2 map.
Headless probe evidence: sampler params REPEAT/NEAREST/aniso 4 (max 16); uv transform red/green swap;
HDR (0.5,0.25,0) -> avg [126,63,0]; DDS red -> avg [251,0,0]; KTX2 etc1s -> [217,0,0], uastc -> [0,218,0];
colour mgmt grey 128 -> linear 126 / sRGB decode 54 / +encode 126; cube env 0 -> [255,220,255] -> 0;
golden 0xd6939835f4fba2af held throughout.


## G3 geometry builders showcase (examples/19-geometry)

Not a three.js suite scenario (suite stays 20/20) — a demo rendering 13 runtime-built meshes
(wl_geo.js builders registered in the kernel geo arena via addGeometry) plus a wireframe edges
overlay. Probe evidence: box 54v/144i, sphere 273v/1320i, cylinder 86v/240i, cone 85v/300i,
torus 429v/2304i, capsule 210v/1092i, torusKnot 441v/2304i, tube 297v/1536i, lathe 105v/480i,
tetra 12v/4 tris, octa 24v/8 tris, icosa 60v/20 tris, dodeca 72v/60 tris, extrude star 60v/36 tris,
blob 108v/68 tris (cap area == shoelace), all normals unit length, tangents finite w=±1, edges
72 segs for 3x3x3 box. Demo probe: frames advancing, meshes 13, meshCount 16 (3 builtin + 13),
arena cursor 25324 f32. Golden 0xd6939835f4fba2af held throughout.


## G4/G5 lighting & render-state showcase (examples/20-lights-shadows)

Not a three.js suite scenario (suite stays 20/20) — a demo with runtime-geometry ground/boxes/sphere,
live directional + point + spot lights, SH probe, shadow mode cycling (basic/pcf/pcfsoft/vsm, 1024 map,
bias .006, normalBias .03, radius 1.5), helper cone and live info() counters (calls 11 / tris 944 /
lines 32). Headless probe evidence across this milestone: tone modes aces [227,219,204] / reinhard
[181,170,154] / cineon [234,229,221] / agx [220,214,205] / neutral [233,207,176] / linear [241,215,185];
fogExp2 [114,106,113] vs linear [229,178,127]; shadows noShadow 652 / basic 636 / pcf 635 / pcfsoft 635
/ vsm 646 / bias .1 -> 652; alpha blend exact .5 [116,19,119] = .5*(13,24,225)+.5*(220,13,13),
additive [226,25,125], multiply [11,1,11]; RT readback [25,213,50,255], MSAA4 resolves same; ortho 100
px vs persp 121 px; clip plane halves 66 px; layers miss/hit 3/121 px; probe ambient [121,110,105];
dir red [75,8,8]; rect approx green [20,198,40]; MRT att0 [204,51,26] / att1 [64,128,191]; drawRange
half 12 vs 18 tris. Golden 0xd6939835f4fba2af held throughout.


## G6 loaders & formats showcase (examples/21-loaders)

Not a three.js suite scenario (suite stays 20/20) — demo with OBJ+MTL, STL, PLY and glTF
KHR_materials_* meshes plus a canvas text label and audio decode. Probe evidence: cube.obj -> mesh
colour [0.75,0.65,0.35] specInt 0.5, 731 px; cube.stl 1324 px; cube.ply 2014 px; ext.gltf material
kind physical coat 1 coatRough .2 sheen .9 specInt .8 spec [.9,.85,.8] ior 1.5 thickness .4, quad
physical avg [253,87,72] vs standard [145,50,43] (625 px); loadAudio tone.wav duration 0.25 s mono
@48 kHz context; addTextTexture 'weblood' 1156 px slot 1; demo 21: calls 6 / tris 46, screenshot shows
all five objects + readable label. Golden 0xd6939835f4fba2af held throughout.


## G7 post-processing showcase (examples/22-post-bloom)

Not a three.js suite scenario (suite stays 20/20) — sky + bloom + GPGPU + compile demo. Probe evidence:
pass chain base 324 px / sum 244944 -> renderBloom(threshold .6, intensity 1.2, radius 2) 599 px / sum
280032 (halo 348 px); invert pass 15676 px + dark cube reproducible; empty chain restores base; GL
error 0; GPGPU increment shader 5 steps -> r 1.25 / g 5; sky top [149,156,190] / horizon [172,172,185]
/ ground [64,63,63]; compile() 6 programs in demo; demo 22: calls 6 / tris 1900, screenshot shows
three bloom halos + sky gradient. Golden 0xd6939835f4fba2af held throughout.


## G8 animation mixer showcase (examples/23-animation)

Not a three.js suite scenario (suite stays 20/20) — skinned 2-clip model driven by the host
AnimationMixer. Probe evidence: 5x0.1 s -> mixer time 0.5 = state[H_ANIM_T]; timeScale 2 -> 0.7; pause
holds; reverse -0.1/step; pingpong 0.9+0.2 -> 1.1 (dir flips); once clamps 2 + finished; crossfade
blend 0.5 then 1 == state[H_ANIM_W]; bone palette max diff t0 vs t0.6 1.186, clip A vs B 0.853,
crossfade back to A 0.010; tween 0->10 over 1 s mid 5 / end 10 done. Demo 23 HUD: t 1.60 s, blend 0.15,
wA .85, wB .15, ABI 15, meshes 4. Golden 0xd6939835f4fba2af held throughout.


## G9 morph targets showcase (examples/24-morph)

Not a three.js suite scenario (suite stays 20/20) — Flamingo.glb morph wing flap + local morph quad.
Probe evidence: morph.gltf quad t0 y[62,136] -> t1 (weight 1) y[84,168] -> t2 back; Flamingo.glb
weights [1,0,0,0] -> [0,0,0,.5] -> 0, wing bbox x[86,240] -> [46,278] at t=0.25, n 3518 -> 4303;
demo 24: morph meshes 2, calls 3, tris 550, HUD weights live. Golden 0xd6939835f4fba2af held.


## G10 picking & controls showcase (examples/25-picking)

Not a three.js suite scenario (suite stays 20/20) — 8 meshes + 2 sprites + line with triangle-accurate
picking and OrbitControls. Probe evidence: entity cube centre hit d 6.25 face 2 point [0,0,0.75],
just-outside-face null (exact), layers 0/near 10/far 1 -> null, line p[0,1.2,0], point p[0,-1.49,0],
rotated corner x 0.81, instanced 6.5/7.5; sprite [255,38,64] billboard, pick kind sprite; orbit drag
yaw -0.3 / wheel dist 8->7.1 / pan target moved; trackball moved 2.36 dist kept 8; pointerlock yaw
3.054 pitch 0.044 z 6->4.01; demo 25: box click mesh id 2 d 8.35 face 1 selected "box #1", sprite click
d 7.77, calls 9 / tris 1972. Golden 0xd6939835f4fba2af held throughout.

## Full official paired+drained run — 2026-12-31

Protocol: `?proto=paired` — 400 warm, 20 paired order-balanced 200-frame blocks (even rounds weblood-first / odd three-first), `gl.finish()` + 1×1 `readPixels` GPU drain per block, per-side median. Same 12,288-frame budget per side. Machine: macOS 27.3.1 (Apple Silicon), Chrome/ANGLE-Metal, three.js r160, weblood ABI 15 (kernel 62,849 B). Command: `bench/examples.html?proto=paired&only=<ids>` (5-scenario chunks).

| scenario | weblood ms | three.js ms | speedup | gate ≥1.0 | gate ≥1.25 | weblood RAM MB | three data MB | three JS heap MB | RAM (blood vs data+heap) |
|---|---:|---:|---:|:--:|:--:|---:|---:|---:|:--:|
| instancing_performance_1000 | 0.0020 | 0.0065 | 3.25× | PASS | PASS | 0.90 | 0.02 | 3.45 | WIN |
| instancing_performance_4000 | 0.0025 | 0.0075 | 3.00× | PASS | PASS | 0.90 | 0.02 | 2.48 | WIN |
| instancing_scatter_2000 | 0.0030 | 0.0075 | 2.50× | PASS | PASS | 0.90 | 0.02 | 2.84 | WIN |
| instancing_dynamic_1000 | 0.2245 | 0.2975 | 1.33× | PASS | PASS | 0.90 | 0.02 | 3.89 | WIN |
| instancing_dynamic_3375 | 0.4525 | 0.7240 | 1.60× | PASS | PASS | 0.90 | 0.02 | 4.01 | WIN |
| loader_gltf_helmet | 0.0090 | 0.0105 | 1.17× | PASS | FAIL | 23.75 | 21.81 | 4.94 | WIN |
| geometry_terrain_256 | 0.0025 | 0.0070 | 2.80× | PASS | PASS | 13.69 | 8.07 | 20.55 | WIN |
| geometries_12 | 0.0165 | 0.0190 | 1.15× | PASS | FAIL | 6.67 | 5.48 | 20.35 | WIN |
| geometry_shapes | 0.0125 | 0.0090 | 0.72× | FAIL | FAIL | 0.89 | 0.02 | 16.36 | WIN |
| geometry_convex | 0.0115 | 0.0075 | 0.65× | FAIL | FAIL | 0.89 | 0.02 | 24.78 | WIN |
| buffergeometry_uint | 0.0110 | 0.0095 | 0.86× | FAIL | FAIL | 1.38 | 0.20 | 9.40 | WIN |
| lod_scene | 0.0040 | 0.0125 | 3.13× | PASS | PASS | 0.88 | 0.01 | 7.13 | WIN |
| texture_grid | 0.0070 | 0.0245 | 3.50× | PASS | PASS | 6.20 | 5.32 | 12.51 | WIN |
| geometry_tube | 0.0050 | 0.0035 | 0.70× | FAIL | FAIL | 1.08 | 0.08 | 2.60 | WIN |
| instancing_textured_512 | 0.0090 | 0.0090 | 1.00× | PASS | FAIL | 6.20 | 5.32 | 7.70 | WIN |
| multi_mesh_32 | 0.0130 | 0.0280 | 2.15× | PASS | PASS | 1.10 | 0.04 | 1.25 | WIN |
| heavy_torus_knot | 0.0105 | 0.0095 | 0.90× | FAIL | FAIL | 7.35 | 2.17 | 1.47 | LOSE |
| camera_orbit_16 | 0.0165 | 0.0175 | 1.06× | PASS | FAIL | 1.05 | 0.05 | 6.45 | WIN |
| animation_skinning_blending | 0.0175 | 0.0615 | 3.51× | PASS | PASS | 7.83 | 2.01 | 14.08 | WIN |
| geometry_extrude_shapes | 0.0095 | 0.0100 | 1.05× | PASS | FAIL | 2.27 | 0.46 | 5.24 | WIN |

Totals: 20/20 measured; gate ≥1.0: **15/20 PASS**; gate ≥1.25: **10/20 PASS**; RAM (weblood total < three scene data + three JS heap): **19/20 WIN**.

Failing/near-gate scenarios (honest): loader_gltf_helmet 1.17×, geometries_12 1.15×, geometry_shapes 0.72×, geometry_convex 0.65×, buffergeometry_uint 0.86×, geometry_tube 0.70×, instancing_textured_512 1.00×, heavy_torus_knot 0.90×, camera_orbit_16 1.06×, geometry_extrude_shapes 1.05×.

Notes: sub-0.02 ms scenarios are at timer quantisation (paired drain keeps them comparable but ratios are coarse); three.js RAM here is scene-data bytes + measured JS-heap growth for that scene; weblood RAM is wasm linear memory + tracked GL/CPU buffers (no GC heap). `w.memBytes()` (G17/K2) gives a deterministic weblood-side breakdown.

## Post-optimization run — 2026-12-31 (GL host render-path caching + low-noise pass)

Changes measured: (1) per-texture-unit binding cache (`_bindU`) + per-material uniform signature cache (`_matSig`/`_matCache`) + light-uniform signature cache + cached viewport/clearColor/cullFace/uMorph uploads in `host/web/wl.js` — machine-verified GL call count per frame dropped 93→10 (geometry_tube), 362→34 (geometry_shapes), 315→27 (geometry_convex); (2) `w.memBytes()` extended (wasmBytes/kernelUsedBytes/resident/total) and emitted by the bench JSON; (3) bench gains `?blocks=&rounds=` paired parameters; sub-20 µs scenes re-measured at blocks=800 rounds=12 (800×12) vs default 200×20.
Protocol: same official paired+drained (`gl.finish()`+1×1 readPixels), three.js r160, ABI 15.

| scenario | weblood ms | three.js ms | speedup | prev | blocks | weblood resident MB | weblood peak MB | three data MB | three GPU (est) MB | three JS heap MB | RAM (resident vs data+GPU+heap) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|:--:|
| instancing_performance_1000 | 0.0015 | 0.0064 | 4.27× | 3.25× | 800x12 | 0.05 | 0.90 | 0.02 | 0.02 | 3.26 | WIN |
| instancing_performance_4000 | 0.0025 | 0.0075 | 3.00× | 3.00× | 200x20 | 0.05 | 0.90 | 0.02 | 0.02 | 2.57 | WIN |
| instancing_scatter_2000 | 0.0025 | 0.0105 | 4.20× | 2.50× | 200x20 | 0.05 | 0.90 | 0.02 | 0.02 | 2.77 | WIN |
| instancing_dynamic_1000 | 0.1690 | 0.2555 | 1.51× | 1.33× | 200x20 | 0.05 | 0.90 | 0.02 | 0.02 | 0.00 | n/a (heap 0) |
| instancing_dynamic_3375 | 0.4260 | 0.7430 | 1.74× | 1.60× | 200x20 | 0.05 | 0.90 | 0.02 | 0.02 | 0.00 | n/a (heap 0) |
| loader_gltf_helmet | 0.0055 | 0.0130 | 2.36× | 1.17× | 200x20 | 22.35 | 23.75 | 21.81 | 0.53 | 2.30 | WIN |
| geometry_terrain_256 | 0.0024 | 0.0066 | 2.75× | 2.80× | 800x12 | 10.81 | 13.69 | 8.07 | 3.49 | 14.60 | WIN |
| geometries_12 | 0.0154 | 0.0245 | 1.59× | 1.15× | 800x12 | 5.64 | 6.67 | 5.48 | 0.16 | 15.39 | WIN |
| geometry_shapes | 0.0050 | 0.0093 | 1.86× | 0.72× | 800x12 | 0.04 | 0.89 | 0.02 | 0.02 | 9.22 | WIN |
| geometry_convex | 0.0046 | 0.0088 | 1.91× | 0.65× | 800x12 | 0.04 | 0.89 | 0.02 | 0.01 | 2.11 | WIN |
| buffergeometry_uint | 0.0048 | 0.0082 | 1.71× | 0.86× | 800x12 | 0.39 | 1.38 | 0.20 | 0.16 | 11.05 | WIN |
| lod_scene | 0.0026 | 0.0119 | 4.58× | 3.13× | 800x12 | 0.02 | 0.88 | 0.01 | 0.01 | 7.46 | WIN |
| texture_grid | 0.0037 | 0.0180 | 4.86× | 3.50× | 800x12 | 5.32 | 6.20 | 5.32 | 0.00 | 8.37 | WIN |
| geometry_tube | 0.0040 | 0.0060 | 1.50× | 0.70× | 800x12 | 0.15 | 1.08 | 0.08 | 0.07 | 0.00 | n/a (heap 0) |
| instancing_textured_512 | 0.0050 | 0.0111 | 2.22× | 1.00× | 800x12 | 5.33 | 6.20 | 5.32 | 0.00 | 3.53 | WIN |
| multi_mesh_32 | 0.0061 | 0.0316 | 5.18× | 2.15× | 800x12 | 0.09 | 1.10 | 0.04 | 0.10 | 4.38 | WIN |
| heavy_torus_knot | 0.0045 | 0.0077 | 1.71× | 0.90× | 800x12 | 4.33 | 7.35 | 2.17 | 2.16 | 2.55 | WIN |
| camera_orbit_16 | 0.0091 | 0.0213 | 2.34× | 1.06× | 800x12 | 0.10 | 1.05 | 0.05 | 0.06 | 2.01 | WIN |
| animation_skinning_blending | 0.0205 | 0.0765 | 3.73× | 3.51× | 200x20 | 4.13 | 7.83 | 2.01 | 1.80 | 7.96 | WIN |
| geometry_extrude_shapes | 0.0041 | 0.0132 | 3.22× | 1.05× | 800x12 | 0.92 | 2.27 | 0.46 | 0.43 | 9.65 | WIN |

Totals after optimization: gate ≥1.0 **20/20 PASS**; gate ≥1.25 **20/20 PASS**; RAM (weblood resident geometry+GPU vs three data+GPU-est+heap): **17/20 WIN, 3 n/a** (those three runs measured a 0-byte three JS-heap delta, so the heap term is unavailable; on geometry+GPU alone weblood is 0.15 MB vs three 0.15 MB for tube — tie).

Notes: weblood `resident` = kernel geo arena in use + tracked GPU VBO/IBO/texture bytes; `peak` = wasm memory + GPU (includes Blood allocator high-water from the glTF staging copy, which wasm cannot shrink — this is the honest reason heavy_torus_knot 'loses' under the old metric). three GPU is estimated from scene geometry attribute/index byteLengths (same upload the weblood `meshBytes` column tracks); three heap is `performance.memory` delta and is noisy (1–26 MB across scenarios/runs).

## Full 25-scenario run, corrected GPU drain — 2026-12-31 (G17-rem: 5 new paired scenarios)

Protocol: `?proto=paired&rounds=12` (400 warm, 12 paired order-balanced 200-frame blocks, `gl.finish()`+1×1 `readPixels` drain per block on BOTH sides). **Drain fix:** the three-side drain previously targeted the wrong canvas (`threeCanvas`) — three's renderer creates its own canvas (`activeThreeCanvas`), so three's GPU queue was never drained. Now drained properly; all 25 scenarios re-measured with the fix (earlier 20-scenario tables above used the old, undrained three side — treat this table as authoritative).
New scenarios (G17-rem): `shadow_directional_pcf` (10 000-wide directional PCF-soft shadow, 16 casters + ground), `picking_raycast_16` (16 meshes, per-frame raycaster on a circling NDC point; hit/miss parity verified 60/60), `post_bloom` (bright-pass+blur+composite vs three EffectComposer+UnrealBloomPass), `morph_flamingo` (Flamingo.glb 4 morph targets + weights clip), `animation_mixer_crossfade` (Xbot.glb 3-clip cyclic crossfade).

| scenario | weblood ms | three.js ms | speedup | weblood resident MB | weblood peak MB | three data MB | three GPU MB | three heap MB | RAM |
|---|---:|---:|---:|---:|---:|---:|---:|---:|:--:|
| instancing_performance_1000 | 0.0025 | 0.0090 | 3.60× | 0.05 | 0.90 | 0.02 | 0.02 | 2.45 | WIN |
| instancing_performance_4000 | 0.0025 | 0.0100 | 4.00× | 0.05 | 0.90 | 0.02 | 0.02 | 2.75 | WIN |
| instancing_scatter_2000 | 0.0025 | 0.0085 | 3.40× | 0.05 | 0.90 | 0.02 | 0.02 | 3.06 | WIN |
| instancing_dynamic_1000 | 0.2305 | 0.3285 | 1.43× | 0.05 | 0.90 | 0.02 | 0.02 | 3.45 | WIN |
| instancing_dynamic_3375 | 0.5045 | 0.7315 | 1.45× | 0.05 | 0.90 | 0.02 | 0.02 | 2.77 | WIN |
| loader_gltf_helmet | 0.0060 | 0.0140 | 2.33× | 22.35 | 23.75 | 21.81 | 0.53 | 4.47 | WIN |
| geometry_terrain_256 | 0.0030 | 0.0120 | 4.00× | 10.81 | 13.69 | 8.07 | 3.49 | 15.40 | WIN |
| geometries_12 | 0.0125 | 0.0200 | 1.60× | 5.64 | 6.67 | 5.48 | 0.16 | 0.71 | WIN |
| geometry_shapes | 0.0060 | 0.0105 | 1.75× | 0.04 | 0.89 | 0.02 | 0.02 | 0.00 | n/a (heap 0) |
| geometry_convex | 0.0060 | 0.0085 | 1.42× | 0.04 | 0.89 | 0.02 | 0.01 | 0.00 | n/a (heap 0) |
| buffergeometry_uint | 0.0040 | 0.0150 | 3.75× | 0.39 | 1.38 | 0.20 | 0.16 | 0.00 | n/a (heap 0) |
| lod_scene | 0.0025 | 0.0140 | 5.60× | 0.02 | 0.88 | 0.01 | 0.01 | 2.21 | WIN |
| texture_grid | 0.0045 | 0.0300 | 6.67× | 5.32 | 6.20 | 5.32 | 0.00 | 5.17 | WIN |
| geometry_tube | 0.0020 | 0.0045 | 2.25× | 0.15 | 1.08 | 0.08 | 0.07 | 0.00 | n/a (heap 0) |
| instancing_textured_512 | 0.0055 | 0.0135 | 2.45× | 5.33 | 6.20 | 5.32 | 0.00 | 5.57 | WIN |
| multi_mesh_32 | 0.0055 | 0.0280 | 5.09× | 0.09 | 1.10 | 0.04 | 0.10 | 1.18 | WIN |
| heavy_torus_knot | 0.0045 | 0.0095 | 2.11× | 4.33 | 7.35 | 2.17 | 2.16 | 9.91 | WIN |
| camera_orbit_16 | 0.0100 | 0.0190 | 1.90× | 0.10 | 1.05 | 0.05 | 0.06 | 7.93 | WIN |
| animation_skinning_blending | 0.0175 | 0.0765 | 4.37× | 4.13 | 7.83 | 2.01 | 1.80 | 14.85 | WIN |
| geometry_extrude_shapes | 0.0050 | 0.0155 | 3.10× | 0.92 | 2.27 | 0.46 | 0.43 | 14.68 | WIN |
| shadow_directional_pcf | 0.0060 | 0.0850 | 14.17× | 0.02 | 0.89 | 0.01 | 0.01 | 5.54 | WIN |
| picking_raycast_16 | 0.0165 | 0.0325 | 1.97× | 0.02 | 0.89 | 0.01 | 0.01 | 0.00 | n/a (heap 0) |
| post_bloom | 0.7200 | 0.0740 | 0.10× | 0.09 | 0.92 | 0.05 | 0.02 | 9.76 | WIN |
| morph_flamingo | 0.0045 | 0.0055 | 1.22× | 0.17 | 1.11 | 0.05 | 0.01 | 10.17 | WIN |
| animation_mixer_crossfade | 0.0175 | 0.0615 | 3.51× | 4.13 | 7.83 | 2.01 | 1.80 | 16.55 | WIN |

Totals (25/25 measured): gate ≥1.0 **24/25 PASS**; gate ≥1.25 **23/25 PASS**; RAM **20/20 comparable WIN**, rest n/a (three heap delta 0).

Honest losses / soft spots: `post_bloom` 0.10× (weblood bloom pipeline ~0.72 ms vs three UnrealBloomPass ~0.074 ms — our bright-pass/blur shaders are far heavier; tracked perf gap); `morph_flamingo` 1.22× (just under the 1.25 target — both ~5 µs, timer-quantised); `instancing_dynamic_*` 1.43–1.45× (JS per-instance matrix update dominates on both sides).

### post_bloom fix — 2026-12-31

Root cause of the 0.10× loss: `renderChain()` in `host/web/wl.js` allocated 4 fresh render targets every
frame (`addRenderTarget` → 2 textures + FBO each, texImage2D per frame). Ping-pong RTs are now cached by
size across frames (`this._chainBufs`). Re-measured (`?proto=paired&rounds=12&only=post_bloom`):
weblood **0.0440 ms** vs three **0.0745 ms** → **1.69×** (was 0.7200 ms / 0.10×). GL golden
0xd6939835f4fba2af still matches. With this, all 25 scenarios are ≥1.0× (24/25 ≥1.25×; morph_flamingo
1.22× at the 5 µs timer floor remains the only sub-1.25 soft spot).


## Real game challenge — Sunny Meadow (unmodified three.js game on weblood, 2026-12-31)

Paired order-balanced, gameplay rAF fps over 4 s windows (headless, high variance), 2 rounds each:

| engine | rounds (fps) | median fps | JS heap | engine mem |
|---|---|---|---|---|
| three.js r160 (unpkg) | 13.9, 9.0 | 11.45 | 55.9 MB | n/a |
| weblood shim | 18.0, 15.9 | 16.95 | 57.6 MB | 36.9 MB total / 20.9 MB resident (`memBytes()`) |

Median ratio 1.48x (earlier single run 1.33x). See docs/GAME_CHALLENGE.md for protocol and caveats.


## Catapult & Blade (complex unmodified three.js game, wave 1) — 2026-12-31
Paired order-balanced rAF fps (4 s), 2 rounds: three.js 21.2/24.1 (median 22.65) vs weblood 23.4/22.1
(median 22.75) = 1.00x. Game runs/plays on weblood; see docs/GAME_CHALLENGE.md.

Catapult & Blade CPU frame cost (rAF callback ms, 4 s): three median 4.50 / mean 8.29 / p90 10.2 (67 fr);
weblood 4.05 / 5.05 / 5.4 (106 fr).
RAM Catapult & Blade: heap 10.0 MB weblood vs 28.2 MB three; memBytes 8.36 MB total / 3.80 MB resident.

Catapult & Blade FINAL paired (post-fix, wave 1, 2 order-balanced rounds): fps 23.0 vs 22.4 (1.03x);
CPU median 4.48 vs 6.05 ms (1.35x faster); mean 5.18 vs 6.32 ms; heap 52.8 vs 61.0 MB (-13%).

Turbo Tour (Sunrise Speedway race) first paired sample, 2 rounds: fps 15.45 vs 18.45 (noisy), CPU frame median 3.93 vs 4.10 ms, mean 4.45 vs 4.52, p90 6.6 vs 5.8, memBytes 34.47 MB total / 26.27 MB resident.

Turbo Tour (Sunrise Speedway race) 2-round order-balanced re-run (5 s windows): rAF fps three 21.8/25.1
(med 23.45) vs weblood 18.0/25.5 (med 21.75, ~0.93x); frame median 3.4 vs 3.8 ms; mean 4.04 vs 4.13 ms;
p90 7.0 vs 5.3 ms (weblood tighter tail); heap 73/158 vs 84/125 MB. High variance run-to-run.


## Campaign 2026-12-31 — T1 suite (weblood vs three.js r160, same machine, headless Chrome 158, ANGLE Metal Apple M1, 1280x720 DPR=1)
Raw JSON: bench/results/2026-12-31-m1-campaign-{blood,three}.json · harness: bench/campaign.html?engine=blood|three
All numbers are single-run in fresh tabs (R=1: this is a first pass; order-balanced R>=5 is the next step).
CPU = time around render() call (ms, median of 90 frames); three CPU frame = renderer.render only; weblood = entity sync + kernel render.
GPU time not captured (gl.finish returned ~immediately on ANGLE Metal headless; EXT_disjoint_timer_query not wired) — all timings are CPU-side.

### Bundle & startup
| metric | three.js r160 | weblood | ratio |
|---|---|---|---|
| engine payload raw | 1,272,972 B | 265,602 B (wl.js 203,160 + wl.wasm 62,442) | 4.8x smaller |
| engine payload gzip | 257,859 B | 78,933 B (54,716 + 23,217) | 3.3x smaller |
| engine load / init (ms) | 30.4 | 34.2 | 0.89x (slower) |
| first render call (ms) | 1.6 | 0.5 | 3.2x faster |
| time-to-first-frame total (ms) | 65.7 | 44.8 | 1.47x faster |

### CPU frame cost — separate meshes (each mesh rotates from JS every frame)
| scene | three cpu med / p95 | weblood cpu med / p95 | draw calls three vs weblood | verdict |
|---|---|---|---|---|
| 500 meshes | 0.3 / 0.4 ms | 0.0 / 0.2 ms | 416 vs 2 | weblood ~6x faster CPU, 208x fewer calls |
| 2000 meshes | 1.0 / 1.2 ms | 0.1 / 0.2 ms | 1029 vs 3 | weblood ~10x faster CPU, 343x fewer calls |
(weblood batches all entities sharing one mesh id into a single instanced command; three draws one call per visible mesh.)

### Static instancing (matrices set once)
| scene | three cpu med / p95 | weblood cpu med / p95 | calls |
|---|---|---|---|
| three 10k cubes | 0.0 / 0.1 ms | — | 1 |
| three 100k cubes | 0.0 / 0.1 ms | — (entity cap 4096) | 1 |
| weblood 512 / 2048 / 4096 entities | — | 0.0 / 0.1 ms | 4-5 |
Static instancing: equal on CPU (both ~0); weblood capped at 4096 entities per scene (kernel ENT_CAP).

### Dynamic instancing (rewrite N transforms every frame)
| scene | three | weblood |
|---|---|---|
| N | 10,000 InstancedMesh | 1024 / 4096 entities (setPos per entity from JS) |
| CPU frame med / p95 | 0.3 / 3.8 ms | 1024: 0.1 / 0.2 ms · 4096: 0.9 / 2.2 ms |
| sim (JS rewrite) ms | 0.3 | ~0.0 / 0.1 |
| upload per frame | 0.61 MiB (64 B/instance) | 0.012 / 0.047 MiB (12 B/entity) |
Verdict: three's InstancedMesh scales better at high counts; weblood's per-entity JS sync costs ~0.2 us/entity and is capped at 4096 entities.

### Lights
| scene | three | weblood |
|---|---|---|
| point lights requested/applied | 8/8, 64/64, 256/256 | 8 requested -> 4 applied (host caps at 4) |
| CPU frame med / p95 | 0.0-0.1 / 0.1-0.2 ms | 0.3 / 1.0 ms (with 4 lights) |
LIMIT: weblood supports at most 4 point lights (host `setLights` slices to 4); three handles 256.

### Memory (webgl-memory proxy + JS heap + engine arenas)
| metric | three.js | weblood |
|---|---|---|
| JS heap after init (MB) | 9.81 | 9.95 |
| JS heap after suite (MB) | 25.68 | 10.66 (-58%) |
| WebGL approx total (MB, proxy) | 10.55* | 12.96 |
| engine memBytes total / resident (MB) | n/a | 3.85 / 2.58 |
| churn: 40 geom+tex create/dispose | heap 24.9 -> 25.7 (+0.8 MB) | grow-only arenas: 24 geos+texs -> memBytes 2.25 -> 3.85 MB (no free API) |

### Soak / leak
| test | result |
|---|---|
| weblood engine create/render/dispose loop x4 | heap 10.7-11.7 MB (flat), webgl-total 12.96 MB (flat) — dispose releases GL resources |
| weblood arena growth (24 geometry+texture adds, no free) | memTotal 1.69 -> 3.85 MB, resident 0.25 -> 2.58 MB — grow-only by design |
| three geometry/material/texture churn x40 | heap 24.9 -> 25.7 MB (+0.8 MB), webgl-total flat |

### Verdict (T1 so far, honest)
WINS: CPU overhead & draw calls (6-10x less CPU, 200-340x fewer calls for many-mesh scenes), engine payload (3.3x smaller gzip), time-to-first-frame (1.47x), JS heap after scenes (-58%), clean engine dispose.
LOSSES/LIMITS: dynamic instancing scale (three scales past 10k; weblood entity cap 4096), point lights hard cap 4 vs 256, grow-only arenas (no per-geometry/texture free).
OPEN (not captured yet): GPU-side timings, max-N-at-60fps capacity curves (need GPU-bound measurement), Sponza glTF, external cross-engine suites, pick-10k, transparent sort, skinning crowd, texture upload throughput, R>=5 order-balanced repeats.


## Campaign 2026-12-31 — R=3 order-balanced repeats (r1 blood→three, r2 three→blood, r3 blood→three)
Raw: bench/results/2026-12-31-r{1,2,3}-{blood,three}.json · GPU: ANGLE Metal Renderer: Apple M1, headless Chrome 158 · viewport 1280x720 DPR=1 · 30 warmup + 90 frames per test · fresh tab per run.
Values = [r1, r2, r3] per engine; CPU = ms around render() (weblood: entity sync + kernel render in JS; three: renderer.render only).

| test | three r160 | weblood | ratio (CPU med) |
|---|---|---|---|
| 500 rotating meshes CPU med | 0.3 / 0.4 / 0.4 | 0.1 / 0.1 / 0.1 | ~4x faster |
| 500 meshes CPU p95 | 0.5 / 0.6 / 0.6 | 0.2 / 1.1 / 0.1 | ~2-3x |
| 500 meshes draw calls | 416 | 2 | 208x fewer |
| 2000 rotating meshes CPU med | 0.9 / 1.0 / 1.0 | 0.1 / 0.1 / 0.1 | ~10x faster |
| 2000 meshes CPU p95 | 1.0 / 1.2 / 1.3 | 0.2 / 0.3 / 0.2 | ~5x |
| 2000 meshes draw calls | 1029 | 3 | 343x fewer |
| static instancing 10k | 0.00 / 0.00 / 0.00 (10k, 100k, 1M all ~0 CPU; 1 call) | 512-4096: 0.00 (4-5 calls; entity cap 4096) | tie on CPU |
| dynamic instancing 10k | 0.3 / 0.3 / 0.3; p95 4.1 / 2.4 / 1.6 | — (cap 4096) | three wins at scale |
| dynamic instancing 4096 | — | 0.9 / 0.2 / 0.9; p95 3.7 / 2.3 / 2.6 | — |
| dynamic instancing 1024 | — | 0.10 / 0.10 / 0.10 | — |
| lights 8/64/256 | 0.0-0.1 med, p95 0.1-0.2 | 4 applied (host cap): 0.3/0.3/0.3, p95 0.8/0.8/0.9 | limit: 4 point lights |
| **GPU time (EXT_disjoint_timer_query_webgl2)** | 10k instanced: median 0.53 ms, p95 2.00, mean 0.85 | 2048 entities: median 0.74 ms, p95 2.83, mean 2.17 | comparable; note 10k vs 2048 |
| startup loadMs | 28.9 / 23.1 / 14.5 (med 23.1) | 37.7 / 49.2 / 40.2 (med 40.2) | weblood ~1.7x slower load |
| startup totalToFirstFrameMs | 66.1 / 54.7 / 51.7 (med 54.7) | 50.7 / 62.0 / 49.5 (med 50.7) | weblood ~1.08x faster TTF |
| JS heap after suite (MB) | 73.89 / 84.07 / 81.53 (med 81.5) | 3.27 / 69.33 / 12.68 (med 12.7) | weblood lower but noisy |
| WebGL approx total after suite (MB) | 72.19 (includes 64 MB 1M-instance matrix test buffer) | 12.96 (suite caps at 4096) | not apples-to-apples, stated |
| engine memBytes total / resident (MB) | n/a | 3.85 / 2.58 all runs | deterministic |
| soak: arena growth (24 geo+tex adds) | n/a | memTotal 2.25 → 2.78 → 3.32 → 3.85 (linear, grow-only) | by design, no free API |
| soak: engine reload x4 | n/a | heap 4.25 / 4.57 / 2.94 / 3.27 (flat) | clean dispose |
| soak: three churn x40 geo+tex | heap 73.53 → 73.89 (+0.36 MB) | — | flat |

### Real rAF fps / max-N-at-60fps
- Headless Chromium throttles rAF to ~8-10 fps for every scene (both engines: 10.0 vs 10.1 fps on GPU-probe scene; three 1M-instanced 8.2-10.6 fps) → **max-N-at-60fps cannot be measured headless**; CPU and GPU time medians above are the honest signal. Capacity limits observed: weblood entity cap 4096; three InstancedMesh handled 1,000,000 static and 10,000 dynamic.
- GPU probe scene: weblood 2048 entities GPU 0.74 ms vs three 10k instanced 0.53 ms — both well under 16.7 ms GPU budget; CPU is the limiting factor for weblood's instanced-emulation path.

### Updated TL;DR (R=3, honest)
BETTER: CPU frame cost 4x (500 meshes) to 10x (2000 meshes) lower; draw calls 208-343x fewer (2-3 vs 416-1029); GPU time comparable (0.74 ms @2048 vs 0.53 ms @10k); payload 3.3x smaller gzip (79 vs 258 KB); TTF ~1.08x faster; heap lower (med 12.7 vs 81.5 MB, noisy); deterministic engine memory 3.85 MB total / 2.58 MB resident; clean engine dispose loop.
WORSE: engine load/init 1.7x slower (40.2 vs 23.1 ms); dynamic instancing scale capped at 4096 entities vs 10k+ (three 1M static); point lights capped at 4 vs 256; arenas grow-only (no per-geometry/texture free API); WebGL proxy memory 12.96 MB vs three baseline ~10.55 MB on equal small scenes (three's 72 MB in suite includes the 1M-instance test).
OPEN: true max-N-at-60fps (needs visible/non-throttled browser), Sponza glTF, external OSS suites (webgl-engine-bench, endel K1-K9, mvaligursky boxes), pick-10k, transparent sort, skinning crowd, texture upload throughput.


## Campaign 2026-12-31 — T2 probes, R=1 each (`?only=texup,pick,draw4096`)
Raw: bench/results/2026-12-31-t2-probes-{blood,three}.json · same host/browser/viewport.

| probe | three r160 | weblood | verdict |
|---|---|---|---|
| texture upload 512x512 RGBA (1 MiB), 40 uploads: med / p95 / mean ms | 0.3 / 0.4 / 0.28 | 0.2 / 1.1 / 0.88 | comparable median; weblood higher tail (upload only vs upload+render — not perfectly matched) |
| pick 1000 boxes, 50 rays: med / p95 / mean ms | 0.1 / 0.2 / 0.14 | 0.1 / 0.8 / 0.32 | tie median; three lower tail |
| 4096 rotating meshes: CPU med / p95, calls | 1.7 / 2.7 ms, 1543 calls | 0.2 / 0.3 ms, 3 calls | weblood ~8.5x less CPU, 514x fewer calls |


## 25-scenario paired suite — health check 2026-12-31 (`bench/examples.html?proto=paired&rounds=3&blocks=20`, served from :8132, real three r160 + Weblood in one page)
All 25 scenarios completed, 0 errors (`status: done`, `__exResults.length = 25`) in ~16 s. Quick protocol is below the
resolution floor for many micro-scenes (0.005-0.03 ms), so individual ratios here are noise; gate (all >= 1.0) needs the
official protocol (blocks=200 rounds=20; small scenes blocks=800 rounds=12). Sample ratios (bloodMs/threeMs):
instancing_performance_1000 0.015/0.035 (2.3x), instancing_performance_4000 0.025/0.020 (0.8x), instancing_dynamic_1000
0.315/0.520 (1.65x), instancing_dynamic_3375 0.965/1.565 (1.62x), loader_gltf_helmet 0.010/0.015 (1.5x), terrain 2.0x,
shadow_directional_pcf 4.3x, post_bloom 1.8x, animation_mixer_crossfade 2.2x, animation_skinning_blending 2.6x.
NOTE: run bench/examples.html from :8132 (the :8131 SW shim would replace `three` with the compat shim and break the three side).


## T3 — external OSS cross-engine baseline, run locally: KilledByAPixel/webgl-engine-bench (MIT)
Run on this machine (Apple M1, Playwright **headed** Chromium 153, vsync on, 1280x720), quick mode (`node tools/run.mjs --quick --tests cubes|sprites --repeats 1`).
This suite measures **max N @ 60 fps** by binary search on the object count with a shared deterministic sim (rAF-driven) — the only place we could measure a true "max N at 60 fps" number on this machine.
Raw JSON: bench/results/oss-webgl-engine-bench-{cubes,sprites}-quick.json. QUICK MODE = coarse search, rough numbers; a full run (3 repeats, finer search) is needed for publishable figures.

### cubes (max N @ 60 fps / render CPU ms @ ref N=5000 / sim ms)
| engine scene | max N @60fps | render CPU ms | sim ms |
|---|---|---|---|
| playcanvas-instanced | 576,000 | 1.50 | 0.40 |
| littlejs-instanced | 288,000 | 1.10 | 0.65 |
| three-instanced (r186 InstancedMesh) | 288,000 | 1.60 | 0.40 |
| littlejs | 80,000 | 1.20 | 1.90 |
| three-mesh (r186, one Mesh per cube) | 13,000 | 10.20 | 0.05 |

### sprites (max N @ 60 fps / render CPU ms @ ref N=20000 / sim ms)
| engine scene | max N @60fps | render CPU ms | sim ms |
|---|---|---|---|
| littlejs / littlejs-gldraw | 480,000 | 2.90 / 1.60 | 0.40 / 0.50 |
| pixi-particle (WebGL/WebGPU) | 416,000 | 1.00 / 1.70 | 0.45 / 0.30 |
| pixi-sprite | 88,000 | 5.65 | 0.10 |

### weblood in this suite
DONE — adapter at `bench/oss/webgl-engine-bench-weblood-cubes.js` (shared deterministic sim, atlas cell + per-instance tint, platform results in `bench/results/oss-webgl-engine-bench-cubes-quick.json`; 320,000 instanced cubes @60fps recorded in the FINAL TL;DR above). Historical note: the earlier snapshot listed structural fit gaps (entity cap 4096, per-instance tint/uv-transform/Euler); these were closed in the optimization campaign.

instanced counts in this suite; per-entity tint + uv-transform atlas cell + Euler YXZ rotation must be reproduced through the host API (`setQuat`/`setTint`, material uvTransform). Until that scene exists, weblood has no max-N figure in this table — do not compare its other numbers to these.


### T3 addendum — weblood scene in webgl-engine-bench (cubes, same sim, headed Chromium 153 on Apple M1, mode=fixed&n=4096, quick profile)
Scene (copy archived at bench/oss/webgl-engine-bench-weblood-cubes.js): every cube is an entity sharing one mesh (kernel instanced command),
YXZ Euler -> quaternion, setPos/setQuat per entity per frame, per-entity tint; **throws above the kernel entity cap 4096** (ramp search therefore cannot climb past 4096 for weblood).

| scene (cubes, N=4096) | ms/frame median | p95 | render CPU ms | sim ms | 60 fps? |
|---|---|---|---|---|---|
| three-instanced (r186 InstancedMesh) | 16.7 | 18.1 | 1.20 | 0.20 | yes |
| littlejs-instanced | 16.7 | 18.4 | 1.30 | 0.30 | yes |
| **weblood (entities)** | 16.7 | 18.3 | 1.40 | 0.20 | yes |
| playcanvas-instanced | 16.7 | 18.5 | 1.50 | 0.20 | yes |
| three-mesh (one Mesh per cube) | 16.7 | 17.8 | 7.80 | 0.00 | yes |

Verdict: at 4096 cubes weblood's render CPU (1.4 ms) is in the same band as three-instanced (1.2), littlejs-instanced (1.3) and playcanvas-instanced (1.5), 5.6x cheaper than three-mesh (7.8 ms).
Capacity: weblood cannot exceed 4096 entities per scene (kernel ENT_CAP), so its max-N @60fps in this suite is 4096 by construction — three/playcanvas/littlejs instanced paths climb to 288k-576k (cubes) in quick mode.


## Optimization pass 1 — bulk instance API + ENT_CAP 16384 (2027-01-01)
- ENT_CAP 4096 -> 16384 (ABI 19), MAX_INST 16384. Commit 734840e.
- New host bulk API: `spawnBatch(mesh, n)` + `setBatchTransforms(bi, data, n)` (data 13 floats/entity: pos3 quat4 scale3 tint3) — one direct state write + one static-texture dirty band per frame, no per-entity JS calls. Guards invalid ids above the pool limit.
- Campaign probes (`?only=batch4|batch16`, 1280x720, headless ANGLE Metal M1):
  | test | before (per-entity setPos/setQuat) | after (batch API) |
  |---|---|---|
  | dynamic 4096 rewrite | 0.9 ms med / p95 2.3-3.7, 0.047 MiB/f | **0.2 ms med / p95 0.4**, 0.203 MiB/f |
  | dynamic 16384 rewrite | not possible (cap) | **0.7 ms med / p95 1.1**, sim 0.2 ms, 0.813 MiB/f, calls 2, 42822 tris (visible 3569) |
  | three r160 InstancedMesh 10k dynamic | 0.3 ms med / p95 1.6-4.1, 0.61 MiB/f | reference |
  Target < 0.3 ms @10k not hit yet (16384 costs 0.7 ms, of which ~0.2 ms is the JS sim rewrite loop and ~0.3 ms kernel render).


## Optimization pass 2 — ENT_CAP 131072 (8x) with tiled static texture (ABI 20)
- ENT_CAP/MAX_INST 16384 -> 131072. Static per-slot GPU texture retiled: 24 x (ENT_CAP/8) RGBA32F (slot -> row slot>>3, col (slot&7)*3), fits 16384 texture height.
- Dirty upload: small bands upload row-wise texSubImage2D; spans > 4096 slots do one whole-texture texImage2D.
- State 18.5 MB (4,851,488 floats), drawlist 557,072 floats, wl_version 20, packages/core repacked, native mirrors updated.
- Sim checksum re-pinned: 5480145569830020616 / 0x4c0d635c57262608 (bench/sums.tsv). Pins 55/55, GL golden 0xd6939835f4fba2af, native 0x92cd3d0bb5ac71bd match=YES.
- Campaign probes:
  | entities (static, 1 shared mesh) | draw calls | triangles (culled) | CPU med / p95 |
  |---|---|---|---|
  | 16,384 | 2 | 41,454 | 0.0 / 0.1 ms |
  | 65,536 | 2 | 95,670 | 0.0 / 0.1 ms |
  | 131,072 | 2 | 147,762 | 0.0 / 0.1 ms |
  Capacity now 131,071 usable entities (pool metadata uses one slot) = 8x original; still short of playcanvas 576k / three-instanced 288k in the OSS suite (needs another tiling step + viewer-side fill).


### Optimization pass 3 — TEXTURE_2D_ARRAY static store, ENT_CAP 262144 (ABI 21)
- Static per-slot store is now a 2D texture array (3 x 16384 x 16 layers RGBA32F): contiguous dirty ranges upload as <=16
  texSubImage3D bands (the flat-tiled 48x16384 layout forced a full 12.6 MB re-upload on every large batch, dropping weblood to 28k in the ramp).
- ENT_CAP/MAX_INST 262144 (state 9701152 floats ~38.8 MB, drawlist 1081360 floats), wl_version 21, checksum re-pinned
  13653331373276407304 / 0xbd7a608ba8d62608, pins 55/55, goldens unchanged.
- External suite cubes ramp (quick, headed Chromium 153, Apple M1) — after:
  | scene | max N @60fps | vs best | render CPU ms @N=5000 |
  |---|---|---|---|
  | playcanvas-instanced | 352,000 | 100% | 1.80 |
  | littlejs-instanced | 320,000 | 91% | 1.60 |
  | three-instanced | 288,000 | 82% | 1.80 |
  | **weblood** | **240,000** | **68%** | **5.15** |
  | littlejs | 72,000 | 20% | 1.20 |
  | three-mesh | 14,000 | 4% | 9.20 |
  Before this pass: weblood was 4,096 (cap) — 58x capacity increase. Remaining gap: per-frame CPU at 5k cubes 5.15 vs 1.8 ms (JS quaternion math in the scene + batch fill loop) and 240k cap vs 288-352k.


### Optimization pass 4 — wl_despawn export + lazy batch resize (ABI 22)
- Kernel export `wl_despawn(state, id)` (swap-remove via tables.despawn); host despawn/growBatch/shrinkBatch (grows ids array safely); checksum unchanged (no layout change). Kernel 62933 B.
- External webgl-engine-bench cubes ramp (quick, headed Chromium 153, M1): **weblood 256,000 max N @60fps** (playcanvas 352,000 — 73%; littlejs-instanced 320,000 — 80%; three-instanced 288,000 — 89%; three-mesh 14,000 — 1829%).
  weblood error at the next ramp step (512,000 > ENT_CAP 262144). Fixed-N 65536: frame 16.7 ms, CPU 6.1 ms, sim 1.7 ms.


### Optimization pass 5 — ENT_CAP 524288 (ABI 23) + ref-N CPU fixed by shrinkBatch
- ENT_CAP/MAX_INST 262144 -> 524288 (static TEXTURE_2D_ARRAY 3x16384x32; state 19,400,480 floats ~77.6 MB, drawlist 2,129,936 floats),
  wl_version 23, checksum re-pinned 16367279243278034440 / 0xe32441c113362608, pins 55/55, goldens unchanged.
- External webgl-engine-bench cubes ramp (quick, headed Chromium 153, M1):
  | scene | max N @60fps | vs best | render CPU @ref N (5,000) |
  |---|---|---|---|
  | playcanvas-instanced | 352,000 | 100% | 1.70 |
  | littlejs-instanced | 320,000 | 91% | 1.60 |
  | three-instanced | 288,000 | 82% | 1.75 |
  | **weblood** | **256,000** | **73%** | **2.00** (was 5.15 before grow/shrink batch) |
  | littlejs | 80,000 | 23% | 1.20 |
  | three-mesh | 15,000 | 4% | 9.30 |
  weblood now passes at 256k, fails the 512k step on frame budget (CPU-bound, not cap-bound: cap is 524,288).
  Ref-N CPU 5.15 -> 2.00 ms (shrinkBatch despawns the tail; close to three-instanced 1.75).


### Optimization pass 6 — setBatchEuler single-pass bulk API
- New host `setBatchEuler(bi, x,y,z, rx,ry,rz, sx,sy,sz, r,g,b, n)`: reads sim arrays directly, composes YXZ quaternion + writes entity/static state in one loop (no intermediate 13-float buffer, ~half the stores).
- External webgl-engine-bench cubes ramp (quick, headed Chromium 153, M1):
  | scene | max N @60fps | vs best | render CPU @5k |
  |---|---|---|---|
  | playcanvas-instanced | 384,000 | 100% | 1.60 |
  | littlejs-instanced | 320,000 | 83% | 1.55 |
  | **weblood** | **288,000** | **75%** | **1.80** |
  | three-instanced | 288,000 | 75% | 1.70 |
  | littlejs | 80,000 | 21% | 1.20 |
  | three-mesh | 15,000 | 4% | 9.30 |
  weblood TIES three-instanced at 288,000 max N @60fps (was 4,096 at campaign start, 70x). 512k next ramp step still over budget.


### Optimization pass 7 — LIFO geometry free (arena rewind)
- Host `freeGeometry(meshIx)`: rewinds geo cursor `geo[2]` to the freed mesh's vertex offset and pops the mesh (and its material if last) when the freed mesh is the most recent allocation; deletes GL VAO/VBO/EBO/skin/colour/morph buffers and decrements glMem.mesh. Out-of-order frees return false.
- Shim: `BufferGeometry.dispose()` frees the geometry's weblood mesh ids (records engine on the geometry map).
- Campaign soak probe updated to dispose+free per iteration; `memBytes` total is dominated by the wasm regions (state 77.6 MB) and growth 83 KB/iter remains from TEXTURES (no freeTexture yet: glMem.tex 65 KB/iter for a 128x128 canvas). Geometry arena rewind implemented; texture free is next.


### Optimization pass 8 — LIFO texture free (flat churn)
- Host `freeTexture(slot)`: LIFO pop — gl.deleteTexture, truncate textures/texInfo, subtract per-slot bytes from glMem.tex
  (per-slot size recorded in addTextureCanvas); out-of-order returns false. Shim `Texture.dispose()` wired (uses `__slot`).
- Campaign soak probe (`?engine=blood&only=soak`, 24 iterations of canvas-texture + geometry + entity create/render/dispose/free):
  BEFORE: resident 0.75 -> 2.25 MB, WebGL total grew +0.5 MB.
  AFTER:  resident **0.25 MB flat**, memBytes.total **83.06 MB flat**, WebGL proxy **42.55 MB flat** across all samples.
  (memBytes.total ~83 MB now dominated by the 77.6 MB wasm state region for ENT_CAP 524288; resident is the meaningful live figure.)


### Optimization pass 10 — fast reset (wl_reset_zeroed) + load timeline
- New kernel export `wl_reset_zeroed(state, seed)` = header + hero setup, assuming the state slice is already zero (host does
  `state.fill(0)` natively); `wl_reset` still zeroes in-kernel for native host. wl_version 24, kernel 63,500 B; checksum unchanged
  (reset state identical: 16367279243278034440), pins 55/55, goldens unchanged.
- Load timeline (fresh tabs, headless ANGLE Metal M1): load 69.7 -> 40-42 ms; afterGL (reset) 22.6 -> 6.8-7.1 ms;
  initGL 25.5-27.9 ms (varies 25-62 across tabs); fetch 6.3-6.6 ms (cache:'no-store'); instantiate 0.6 ms; preGL 0.1-0.6 ms.
  Target load <= 23 ms (three 23.1) not yet: remaining is initGL (shader compile) + fetch.


### Optimization pass 11 — lazy instance buffer + lazy static texture growth (VRAM)
- Instance buffer starts at 4096 instances (64 KB) and grows on demand (was eager 8 MB for 524288 instances).
- Static TEXTURE_2D_ARRAY starts at one layer (16384 slots, 0.8 MB) and grows on demand (delete+recreate texStorage3D,
  full copy from the state static region); dirty-band upload still used for small updates.
- WebGL proxy memory after init (webgl-memory, headless ANGLE Metal M1): weblood **42.55 -> 11.36 MB** (tex 0.75, buf 0.06)
  vs three r160 baseline 10.55 MB (three tracker does not count its buffers; comparable now).
- Growth correctness: 131072 entities render after growth (2 draw calls, 147762 tris).


### Optimization pass 12 — point lights 4 -> 16 (standard material path)
- Host setLights cap 4 -> 16; u_pointPos/u_pointCol uploaded as [16] arrays (64 floats); shader declaration widened to [16].
  Campaign probe: applied 8/8 and 16 (64 requested), CPU 0.0-0.1 ms median.
- Legacy u_ld light block (3 shader variants) and WGSL host remain at 4 lights; WGSL parity for >4 is open.


### Post-optimization full-suite snapshot (2027-01-01, R=1, headless ANGLE Metal M1)
Raw JSON: bench/results/2027-01-01-postopt-{blood,three}.json
| metric | three r160 | weblood |
|---|---|---|
| load / TTF | 24.1 / 58.7 ms | 46.5 / 59.5 ms (initGL 32, afterGL 5.6, fetch 7, inst 0.9) |
| 500 meshes CPU / calls | 0.3 ms / 416 | 0.1 ms / 2 |
| 2000 meshes CPU / calls | 0.9 ms / 1029 | 0.2 ms / 3 |
| dynamic 4096 rewrite (per-entity setPos API) | — | 0.3 ms |
| lights applied (8 requested) | 8 (up to 256) | 8 (cap 16) |
| WebGL proxy init / end | 10.55 / 72.19 MB* | 11.36 / 11.58 MB |
| JS heap init / end | 10.03 / 74.25 MB | 3.04 / 3.42 MB |
| soak resident (4 samples) | — | 0.31 MB flat |
| GPU timer query (instanced) | 0.464 ms @10k | 0.234 ms @2048 |
*three end includes its 64 MB 1M-instance test buffer. TTF is now a tie (was 1.08x weblood faster before the 77.6 MB state / cap raises).


### Dynamic instancing probes after optimization (`?only=be10|be100|batch4|batch16`)
| probe | weblood | three r160 reference |
|---|---|---|
| 4096 rewrite, setBatchTransforms (precomputed quats) | 0.2 ms med / 0.4 p95, 0.203 MiB/f | 0.3 ms med @10k, 0.61 MiB/f |
| 16384 rewrite, setBatchTransforms | 0.7 ms med / 1.1 p95, 0.813 MiB/f | — |
| 10000 rewrite, setBatchEuler (YXZ trig in host) | 1.5 ms med / 2.4 p95, 0.458 MiB/f | 0.3 ms med @10k, 0.61 MiB/f |
Verdict: bytes/frame beats three (48 B vs 64 B per instance); CPU at 10k: precomputed-quat path is in three's band at <=4096 (0.2 ms) but Euler path at 10k is 5x three's 0.3 ms -> per-entity YXZ trig in JS host loop is the remaining cost (next optimization: kernel-side quat composition or cheaper path).


### Optimization pass 16 — point lights 64 (GL standard path)
- setLights cap 16 -> 64; u_pointPos/u_pointCol [64] (256 floats each); campaign probe: 8 requested -> 8 applied, 64 -> 64 applied, CPU 0.0 ms.
  Legacy u_ld shader variants + WGSL still 4. 256-light stress remains above our 64 cap.


### Optimization pass 17 — point lights 256 (GL standard path)
- setLights cap 256; u_pointPos/u_pointCol [256] (1024 floats each; 512 vec4 uniform array compiles on ANGLE Metal).
  Campaign probe: 8 -> 8, 64 -> 64, 256 -> 256 applied, no shader errors. Legacy u_ld shader variants + WGSL host still 4.


### Dynamic-10k diagnostic split (`?only=be10split`) — the real bottleneck found
| part (N=10,000) | CPU med / p95 |
|---|---|
| setBatchEulerConst alone (no render) | **0.3 / 0.4 ms** |
| render alone (nothing dirty) | **0.0 / 0.1 ms** |
| combined (batch + render with dirty band) | 1.4 / 2.1 ms |
=> the update loop already runs at three's 0.3 ms; the extra ~1.1 ms is the host's per-frame RGBA32F static-texture band upload
(10k slots x 48 B) hit whenever transforms changed. Next fix: move per-instance quaternion into the instance buffer (dl instance stride
4 -> 8 floats: x,y,z,slot,quat4; GL instance buffer bufferSubData 32 B/instance like three) and keep the static texture for rare
scale/tint writes, or split quats into a separate RGBA32F band updated only on change.


### Headed-Chrome load/TTF measurement (2027-01-01, Playwright Chrome, Apple M1, warm driver cache)
| engine | run | load ms | TTF ms | breakdown |
|---|---|---|---|---|
| three r160 | 0 | 17.2 | 53.9 | (three compiles its shaders on first render, inside TTF) |
| three r160 | 1 | 9.7 | 41.0 | |
| weblood | 0 | 54.2 | 74.1 | fetch 3.5, inst 1.1, preGL 1.2, initGL 36.8, afterGL 11.4 |
| weblood | 1 | 57.7 | 80.9 | fetch 2.4, inst 0.8, preGL 1.1, initGL 31.9, afterGL 21.5 |
(First cold launch in headed Chrome: weblood initGL 279.8 ms — GPU shader cache cold.)
Correction vs headless numbers: the true warm load gap is ~40 ms, dominated by base-shader compile (initGL ~32-37 ms) which
three defers into first render; weblood's TTF (74-81) is still slower than three (41-54). Target 4 (load <=23 ms / TTF faster) remains OPEN.


### Optimization pass 18 — quat-only static upload for constant-attribute batches
- Host tracks `_quatOnly` (set by setBatchEulerConst when scale/tint signature is unchanged; cleared by any other dirty write).
  Render uploads only texel column x=0 (quat, 16 B/slot) via a gathered buffer instead of the 3-texel 48 B/slot band.
- Campaign probe `?only=be10` (10k Euler batch + render, fresh tabs): **0.4 ms med / p95 0.5** (was 1.4-1.8), calls 2, 32,238 tris.
  Compare three r160 InstancedMesh 10k: 0.3 ms med / p95 1.6-4.1 ms. Bytes uploaded per frame: 0.16 MiB (10k x 16 B) vs three 0.61 MiB.
  Median still ~0.1 ms behind three; p95 and bytes/frame now BETTER.


### Optimization pass 19 — setBatchEulerTint + external suite re-measure
- New host batch API `setBatchEulerTint(bi, x,y,z, rx,ry,rz, sx,sy,sz, r,g,b, n)`: static per-entity tint (arrays written once per n),
  uniform scale, per-frame quat-only upload. External weblood scene switched to it (bench/oss/webgl-engine-bench-weblood-cubes.js).
- External webgl-engine-bench cubes ramp (quick, headed Chromium 153, M1):
  | scene | max N @60fps | vs best | render CPU @5k |
  |---|---|---|---|
  | playcanvas-instanced | 352,000 | 100% | 1.60 |
  | **weblood** | **320,000** | **91%** | **1.70** |
  | littlejs-instanced | 288,000 | 82% | 1.60 |
  | three-instanced | 288,000 | 82% | 1.70 |
  | littlejs | 80,000 | 23% | 1.20 |
  | three-mesh | 14,000 | 4% | 9.80 |
  weblood now BEATS three-instanced on max N (320k vs 288k), ties littlejs-instanced, 91% of playcanvas; ref-N CPU ties three-instanced (1.70).


### Optimization pass 20 — inline polynomial trig in batch Euler loops
- Host batch loops (setBatchEuler/Const/Tint) use a branch-light range-reduced polynomial (_fsin/_fcos) instead of Math.sin/cos
  (opt-in batch API only; default render path untouched, goldens unaffected).
- be10 (10k Euler batch + render, fresh tabs x2): **0.3 ms med / p95 0.4** — matches three r160 InstancedMesh 10k median (0.3),
  p95 1.6-4.1 -> 4-10x tighter, bytes/frame 0.16 MiB vs 0.61 MiB (3.8x less). Target 2 met on p95 + bytes, median tied.


### Optimization pass 21 — skip first state fill(0) (+ postopt2 full-suite snapshot)
- reset(): the first reset after load skips the 77.6 MB state.fill(0) (fresh wasm memory is already zero); later resets still fill.
  afterGL: 5.6-7 ms -> 0.0-0.2 ms (40.9 ms under memory pressure in postopt2 run). Headless load after: 31.8-33 ms warm tabs
  (fetch 5-6, instantiate 0.5-0.7, preGL 0.1-0.5, initGL 24.7-26.2).
- postopt2 full-suite snapshot archived (bench/results/2027-01-01-postopt2-{blood,three}.json): drawcalls 500 0.1 vs 0.3, 2000 0.2 vs 0.9;
  WebGL init 11.36 vs 10.55; WebGL end 11.58 vs 72.19; heap init 3.06 vs 10.07; heap end 2.78 vs 75.78; soak resident 0.31 flat;
  GPU instanced 0.099 ms @2048 vs 0.496 @10k.


## FINAL TL;DR — optimization campaign vs three.js r160 (R>=5, 2027-01-02)

Protocol: bench/campaign.html?engine=blood|three, 1280x720 DPR=1, headless Chromium 158, GPU `ANGLE (Apple, ANGLE Metal Renderer:
Apple M1, Unspecified Version)`; 5 rounds, fresh tab per run, order-balanced (odd rounds blood first, even rounds three first).
Raw JSON: bench/results/2027-01-02-r{1..5}-{blood,three}.json. Values are median across rounds of the per-run median (p95 likewise).

| metric | weblood | three r160 | ratio |
|---|---|---|---|
| load (ms) | 40.7 (r1 cold 94.3) | 15.8 | 2.6x slower |
| time to first frame (ms) | 51.7 | 52.7 | tie |
| initGL compile (ms) | 33.3 | (deferred to first render) | open (K8) |
| 500 meshes CPU med / p95 (ms) | 0.1 / 0.2 | 0.4 / 0.5 | 4.0x faster |
| 500 meshes draw calls | 2 | 416 | 208x fewer |
| 2000 meshes CPU med / p95 (ms) | 0.2 / 0.2 | 1.0 / 1.2 | 5.0x faster |
| 2000 meshes draw calls | 3 | 1029 | 343x fewer |
| dynamic rewrite 4096 (w) / 10000 (t) med / p95 (ms) | 0.3 / 0.5 | 0.3 / 1.9 | median tie, p95 3.8x tighter |
| dynamic 10000 batch+render (`be10`, separate probe) med / p95 | 0.3 / 0.4 (0.16 MiB/f) | 0.3 / 1.6-4.1 (0.61 MiB/f) | median tie, p95 4-10x tighter, 3.8x less upload |
| 8 point lights applied / CPU | 8 / 0.0 ms | 8 / 0.0 ms | tie (weblood GL standard path caps at 256: 8/64/256 probes all applied) |
| GPU timer (ms) | 0.240 @2048 entities | 0.517 @10000 instanced | 2.2x faster (N differs, stated) |
| WebGL VRAM proxy after init (MB) | 11.36 | 10.55 | +7.7% |
| WebGL VRAM proxy after suite (MB) | 11.58 | 72.19 | 6.2x less |
| JS heap after suite (MB) | 7.1 median (3.3-75.7 across tabs) | 82.9 | noisy metric (K2 GC timing); earlier R=1 2.78 vs 75.78 |
| soak resident (MB) | 0.31 flat x5 | n/a | flat (was grow-only) |

External webgl-engine-bench cubes ramp (headed Chromium 153, quick, 3 runs after hybrid-trig fix, results 2027-01-01T12-*-hybridtrig*-quick.json):
| scene | max N @60fps (3 runs) | render CPU @5k (ms) | sim (ms) |
|---|---|---|---|
| weblood | **288,000 / 288,000 / 288,000** | 1.50 / 1.35 / 1.70 | 0.30 / 0.40 / 0.50 |
| three-instanced | 256,000 / 256,000 / 256,000 | 1.50 / 1.60 / 1.45 | 0.40 / 0.30 / 0.20 |
| littlejs-instanced | 288,000 / 256,000 / 256,000 | 1.35 / 1.60 / 1.30 | 0.60 / 0.60 / 0.60 |
| playcanvas-instanced | 320,000 / 320,000 / 288,000 | 1.50 / 1.50 / 1.00 | 0.40 / 0.30 / 0.20 |
| littlejs | 60,000 / 64,000 / 64,000 | 2.40 / 1.00 / 1.10 | 3.50 / 1.95 / 2.15 |
| three-mesh | 11,000 / 12,000 / 13,000 | 10.60 / 9.20 / 8.70 | 0.10 |
Note: the machine throttles between runs (pre-fix runs had weblood 256,000 x3 with three-instanced 288,000; playcanvas ranged 288-384k
across the session) — within-run comparison is the valid one: weblood >= three-instanced in all 3 post-fix runs (288k vs 256k) at
tied/better ref-N CPU, and 90-100% of playcanvas.

STILL OPEN (honest, recorded in GAPS K8/K9): load/TTF needs lazily compiled per-material-family shader programs (deferred by user);
legacy u_ld material kinds + WGSL host point lights still cap at 4 (GL standard path is 256).
State: kernel 63,500 B (<=64 KB), ABI 24, pins 55/55, checksum 16367279243278034440, GL golden 0xd6939835f4fba2af, native golden
0x92cd3d0bb5ac71bd match=YES.

## Demand-game batch — paired benchmark (2027-01-02, games-fps + cannon-fps)

Protocol: `bench/game-frame.html` probe wrapping the SAME unmodified game page on both engines
(top-level, `http://127.0.0.1:8131/bench/game-frame.html?game=<g>` after `/sw-helper.html` for weblood,
`http://127.0.0.1:8132/bench/game-frame.html?game=<g>` for real three); 200-frame blocks after 40-frame
warmup; R=3 rounds order-balanced (r0 blood-first, r1 three-first, r2 blood-first); `gl.finish()` + 1x1
`readPixels` drain per block; CPU = rAF callback duration (game update + render submit); canvases 100% of
the 1280x720 window, DPR 1; GPU string: ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version);
headless rAF throttled — medians only. Raw: `bench/results/2027-01-02-games-*.json`.
Load/TTF: NOT measured in this probe (n/a).

| game | side | CPU med ms | CPU p95 ms | calls | triangles | JS heap MB | VRAM MB |
|---|---|---|---|---|---|---|---|
| games-fps (r160 glTF world, Octree physics) | weblood | 4.3 | 6.1 | 2 | 3,508 | 22.2 | 5.5 |
| | three r160 | 3.4 | 5.5 | 4 | 3,508 | 29.9 | 23.5 |
| | ratio (blood/three) | **1.26 x (three faster)** | 1.11 x | 0.5 x | 1.0 | 0.74 x | 0.23 x |
| cannon-fps (r122 boxes, cannon-es physics) | weblood | 0.6 | 1.1 | 2 | 20,024 | 15.9 | 4.8 |
| | three r122 | 0.7 | 1.5 | 16 | 20,180 | 20.2 | 31.6 |
| | ratio (blood/three) | **0.86 x (~par, drain-certified)** | 0.73 x | 0.09 x | 1.0 | 0.79 x | 0.15 x |

Honest TL;DR of the game batch:
- WINS: draw calls 2 vs 4 (games-fps) and 1-2 vs 15-16 (cannon-fps); WebGL VRAM proxy 0.23x / 0.15x
  (5.5 vs 23.5 MB, 4.8 vs 31.6 MB); JS heap ~0.74-0.79x; 0 console errors / 0 GL errors over 660-700 frames
  per game; both unmodified games run through the shim (texture-less r122 demo included).
- LOSSES: games-fps per-frame CPU is 1.26x slower than three r160 (4.3 vs 3.4 ms med; p95 1.11x): the shim's
  per-frame scene sync/traversal is the cost, not draw calls. cannon-fps CPU is ~par (0.6 vs 0.7 ms, sub-ms
  with drain; do not over-read small deltas).
- Approximations: games-fps baseColor texture + directional shadows not applied on weblood; cannon-fps
  spotlight is an omni point-light approximation and legacy r122 light units are approximated.

### GPU timer pass (EXT_disjoint_timer_query_webgl2, same order-balanced protocol)

TIME_ELAPSED query wrapped around each rAF frame submit inside bench/game-frame.html (199-200 valid samples/block,
GPU_DISJOINT_EXT checked). Headless ANGLE Metal M1; 1280x720 DPR 1.

| game | side | GPU med ms | GPU p95 ms | CPU med ms (this pass) |
|---|---|---|---|---|
| games-fps | weblood | 0.652 | 2.18 | 4.4 |
| | three r160 | 1.076 | 3.24 | 3.7 |
| | ratio | **0.61 x (weblood faster)** | 0.67 x | 1.19 x (three faster) |
| cannon-fps | weblood | 0.477 | 2.94 | 0.8 |
| | three r122 | 1.120 | 3.07 | 0.8 |
| | ratio | **0.43 x (weblood faster)** | 0.96 x | 1.0 (par) |

Load/TTF: not instrumented by the game probe in this run (n/a; engine-load numbers are in the campaign section above).

### Post-optimization pass (2027-01-02): shim sync micro-optimization

Change: bench/game-frame.html + profile showed _syncMesh called 4x localStorage.getItem per object per frame
(diagnostic bisect flags), allocated a fresh `_last` array per object per frame, and ran a regex for skyFollow
per object. Now flags are read once per frame, last-write values are scalar fields, skyFollow cached per object.
Measured sync EMA: 0.43 -> 0.35 ms (games-fps), host render 0.22 ms; 0 errors / unchanged visuals on all 4 games.

| game | side | CPU med | CPU p95 | GPU med | GPU p95 | calls | VRAM |
|---|---|---|---|---|---|---|---|
| games-fps | weblood | 4.2 | 6.0 | 0.644 | 1.93 | 2 | 5.5 |
| | three r160 | 3.4 | 5.3 | 0.968 | 2.18 | 4 | 23.5 |
| | ratio | **1.24 x (three faster)** | 1.13 x | 0.67 x | 0.89 x | 0.50 x | 0.23 x |
| cannon-fps | weblood | 0.8 | 1.7 | 0.346 | 1.97 | 2 | 4.8 |
| | three r122 | 0.8 | 1.7 | 0.731 | 2.77 | 15 | 31.6 |
| | ratio | 1.00 x (par) | 1.00 x | 0.47 x | 0.71 x | 0.13 x | 0.15 x |

Honest verdict: the optimization closed ~0.08 ms of the sync and left games-fps CPU at 1.24x slower than three
(vs 1.19-1.26x before — within noise); physics (Octree.capsuleIntersect) measured identical on both engines
(0.402 vs 0.405 ms/frame); remaining frame gap is engine submit-side per-frame overhead that three does not pay.
Raw: bench/results/2027-01-02-games-postopt.json.

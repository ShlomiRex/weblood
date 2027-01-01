# Status

## Current state — 2027-01-03 (ABI 31, kernel 95,753 B, gate 160 KB)
- Kernel: ECS core (13 components, generated queries/systems from `kernel/ecs/components.toml`), change ticks,
  Schedule DAG with state/plugin gating, RenderExtract v3, App/Plugin mask (`wl_app_apply_state`), AssetId
  registry, snapshot/restore (ABI 30->31). `blood test` 78/78, ABI contract 112/112 (45 exports).
- Host fixes this cycle: multi-GLB texture retention (`_glbTexBase`), `initGL` no longer wipes uploaded
  textures on geo grow (PSX palette bug), shadow-pass framebuffer restore (shadows + bloom), glTF unflipped
  upload option `setGltfFlipY(false)`.
- Games/demos: **PSX Night Haunt** (`examples/psx-night-haunt`, 17 CC0 GLBs from `assets/psx/`, static
  bind-pose NPC bakes in `assets/psx/static/`, skinned hero via `wl_hero`, 4 candle point lights, moon
  shadows, fog, ACES, bloom; `?npc=haunts` fallback, `?perf` timing); **Cube Rush** (`examples/game-cube-rush`);
  desktop app shells `dist/desktop/{PSXNightHaunt,CubeRush}.app`.
- **Bevy 0.19.1 twin**: `bench/psx-night-haunt-bevy` (same assets/scene/lights/tonemap/bloom; CPU frame
  1.486 ms median vs weblood 0.70 ms — `bench/results/2027-01-03-psx-perf.json`; A/B screenshots
  `bench/results/2027-01-03-psx-{weblood,bevy}-rigged.png`).
- Tests/tools: `weblood test` 7/7, `scripts/e2e.mjs` L0-L9 10/10, `scripts/release-e2e.mjs` 25/25,
  `weblood new --template minimal|orbit|inspector|fps|platformer`, `tools/psx/bake_static_glb.py`.
- Open: native Metal host only runs the tunnel demo (glTF/textures/shadows/bloom + selectable Vulkan/OpenGL
  backends is the P3 goal, latest section of `docs/PLAN_BEVY_TRANSITION.md`); kernel per-entity skinning
  (ABI 32); context-restore texture re-upload; legacy glTF flip default audit.
- Living ledger: `docs/PLAN_BEVY_TRANSITION.md` (Execution log).

# weblood — status board (done / deferred / not done)

Updated 2027-01-01 (after G1–G13 close, Phase 2, benchmark campaign + optimization campaign closed).

## Bevy-like transition (docs/PLAN_BEVY_TRANSITION.md) — progress 2027-01-03 (ABI 31)

Done and gate-covered: **P0** ECS core (manifest `kernel/ecs/components.toml` → 5 generated files via
`scripts/gen_ecs.mjs --check`: 13 components, 4 resources, 2 events, 2 prefabs, 3 queries, 4 systems,
1 hook, 1 plugin; world with generations/columns/ticks; queries; deferred commands; resources/events;
static schedule DAG + cycle/conflict gates; RenderExtract; host `ecsInit`; `examples/28-ecs-world`).
**P1 parts**: change ticks (`wl_world_tick`, changed queries), hooks (`[[hook]]`), states + `run_if_state`
(`wl_state_get/set`), plugins (`[[plugin]]`, `appInit`, `applyToState`, plugin-gated `schedule.run`),
AssetId registry (`assetInit`, `wl_asset_*`). **P6.3 slice**: world `snapshot()/restore()`
(`wl_world_snapshot/restore`). **P2.1 parts**: RenderExtract v3 phase list (opaque/transparent/overlay
buckets from Visibility flags, 2-pass emit measured 0.168 ms @10k), host `mirrorExtract`.

Tooling/authoring: `bench/matrix/{stats,runner,report}.mjs` + tests, `bench/ecs.js` (schedule 0.178 ms @10k
budget ≤0.35 MET; extract 0.168 ms @10k), `bench/size.mjs` (sections; raw gate 160 KB / gzip 48 KB by user
sign-off 2027-01-02 — performance is the only gate), `tests/abi/abi-contract.mjs` (112/112, 45 exports),
`weblood` CLI (`version/new/scan/convert/three/verify`), three.js scanner, conversion report + B2 scaffold +
offline verify + corpus scorecard, B0 launcher, `templates/minimal`, 3 cookbook recipes with verified
fixtures (`hello-ecs`, `changed-ticks`, `orbit-camera`), agent docs + generated `api-index.json`/`api/*.md`
+ `docs/agents/.planned-paths`, `scripts/doctest.mjs` (32/32), `scripts/gen-llms.mjs` (site/llms*.txt),
`scripts/doc-walkthrough.mjs` (9/9), `bench/agent-eval/` grader (13 tasks). ABI 31 shim-game regression:
games-fps 619f, cannon-fps 731f, catapult-blade 775f, turbo-tour 652f, sunny-meadow 665f (0 errors; 3
documented PointsMaterial gaps) — all ≥600 frames, plus a new `play-weblood-sunny.html` wrapper. P6.5
inspector HUD (`wl_hud.js`: overlay, entity table, H-toggle, arrow selection); P1.6 building block
`SceneBridge` diffing importer + recipe; W5 templates minimal/orbit/inspector.

Not yet done: **P1.6** three-compat→ECS importer; **P2.2** K8 shader-family split; **P2.1** per-phase GL
state (needs host pass hooks); **P2.3/P2.4** WebGPU/native ECS bindings (no wasm binding today); **P3**
desktop product; **P4** Bevy/Babylon/PlayCanvas suites (**needs user version pins**); **P5** games CPU
parity + K9; **P6** rest (audio/physics adapters, WebXR, HUD, npm); **W6.2–W6.6**; **W5** fps/platformer
templates + dev/build/test + HUD; **W7.3** remaining recipes, **W7.7** model-driven eval; **L0–L12** e2e.

## Milestones G1–G13 — DONE (with recorded waivers/tracked debt)
G1 materials · G2 textures · G3 geometry · G4 render state · G5 lighting/shadows · G6 loaders ·
G7 post-processing · G8 animation · G9 morph · G10 picking & controls · G11 backend-parity debt
register (DONE as tracking gate; zero-debt port NOT DONE → G14/G15) · G12 ecosystem & tooling ·
G13 known issues K1–K10 (closed/documented; K8 load/TTF deferred by user, K9 legacy/WGSL lights open). See GOAL.md snapshots + GAPS exit notes.

## Next milestones (Phase 2)
| milestone | status |
|---|---|
| G14 WGSL/MSL material uber-FS & maps | DONE — core parity (WGSL G14.1–9, MSL G14.1–5); deferred (dated, tracked): wireframe, bump/disp, cube-map textures, compressed KTX2/DDS + HDR uploads on WGPU/Metal, MSL maps/side/vertex colours/clearcoat-sheen |
| G15 WGSL/MSL lighting/shadows/RT/post/morph | DONE (scope, G15-rem) — WGSL RT breadth/MSAA/MRT, sun shadows (+modes/normalBias/radius/autoUpdate), post/bloom/GPGPU/sky, alpha-blend sorted, log depth, point+rect lights, line overlays all probed ✅; dated DEFERRED: WGSL VSM/spots/probes/point overlays/sprites/morph, MSL parity |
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

## Not done / deferred (post-optimization audit 2027-01-01)
- Load/TTF (K8): needs lazily compiled per-material-family shader programs — DEFERRED by user (shader redesign not authorized)
- Legacy u_ld kinds + WGSL point lights still cap at 4 (GL standard path is 256) (K9)
- Examples corpus: 60 shipped (G16 DONE) — nothing pending
- Benchmarks: campaign + optimization passes done (bench/BENCHMARKS.md, bench/results/*.json); final R>=5 order-balanced re-run of the
  optimization pass numbers was not done — R=1 snapshots archived (2027-01-01-postopt/postopt2)
- Kernel cap lifts: bones 96, more shadow lights (G20-rem) — unchanged; ENT_CAP/MAX_INST now 524,288 (ABI 24)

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


## Game challenge 3 — Turbo Tour on weblood (2026-12-31)
Unmodified game (games/turbo-tour, 93 files) runs end-to-end through the SW shim: menu -> Quick Race
-> Sunrise Speedway -> race loop (HUD, minimap, car, track, gantry banner, trees, crowd, rival cars,
sky). 355+ frames, ~190 calls, 1.2M tris, 0 JS errors; only gap note: ShaderMaterial particle FX skipped.
Documented approximations (see GAME_CHALLENGE.md): clouds (sky RT -> gradient fallback), car paint/glass
onBeforeCompile livery patches, mirrored banner back face, slightly darker tone, HDR post skipped, LOD
highest level only, Split-screen scissor. Benchmark (2 order-balanced rounds, Sunrise race): rAF fps
21.75 vs 23.45 (~0.93x), frame median 3.8 vs 3.4 ms, p90 5.3 vs 7.0 ms (tighter tail), heap 84-125 vs
73-158 MB; memBytes 34.47 MB total / 26.27 MB resident. High run-to-run variance.


## Benchmark campaign T1 pass (2026-12-31)
New harness bench/campaign.html?engine=blood|three (fresh tab, 1280x720 DPR=1, JSON to window.__campaign, archived
bench/results/). Results vs three r160 (Apple M1 headless ANGLE Metal, CPU-side only):
- wins: draw-call CPU 6-10x lower (500 meshes 0.0 vs 0.3 ms; 2000 0.1 vs 1.0 ms; calls 2-3 vs 416-1029),
  payload 3.3x smaller gzip (79 KB vs 258 KB), TTF 44.8 vs 65.7 ms, heap after scenes -58% (10.7 vs 25.7 MB),
  dispose loop flat.
- limits: entity cap 4096 (three InstancedMesh 100k), point lights capped at 4, grow-only arenas,
  dynamic instance rewrite slower at high N (0.9 ms @4096 vs 0.3 ms @10k instantiated).
- open: GPU timing, max-N-at-60fps, Sponza, external OSS suites, R>=5 repeats.


## Campaign R=3 repeats + GPU timing (2026-12-31)
R=3 order-balanced runs archived under bench/results/2026-12-31-r*.json; EXT_disjoint_timer_query_webgl2 GPU timing added.
CPU: 500 meshes 0.1 vs 0.4 ms (4x), 2000 meshes 0.1 vs 1.0 ms (10x), calls 2-3 vs 416-1029. GPU: weblood 2048 entities 0.74 ms
vs three 10k 0.53 ms. Startup: load 40.2 vs 23.1 ms (weblood 1.7x slower), TTF 50.7 vs 54.7 ms. Payload 79 vs 258 KB gzip.
Heap med 12.7 vs 81.5 MB. Limits: entity cap 4096, 4 point lights, grow-only arenas. Max-N-at-60fps unmeasurable headless (rAF ~10 fps).


## Campaign T2 probes (2026-12-31, R=1)
tex upload 512² 1 MiB: med 0.2 vs 0.3 ms (mean 0.88 vs 0.28); pick 1000: med 0.1 vs 0.1 ms (p95 0.8 vs 0.2);
4096 rotating meshes: 0.2 ms / 3 calls vs 1.7 ms / 1543 calls (8.5x CPU, 514x fewer calls). Raw: bench/results/2026-12-31-t2-probes-*.json


## Optimization campaign — ENT_CAP 4096 -> 16384 (ABI 19, 2027-01-01)
Kernel ENT_CAP and drawlist MAX_INST raised 4x to 16384; visible-list packing replaced by parallel slot/mesh scratch
arrays (VIS_MESH_BASE) because slot*4096 exceeded f32 exact integers at slot > 4096. Static per-slot GPU texture is
3 x 16384 RGBA32F (fits the 16384 max texture dimension). State region 149280 -> 608032 floats, drawlist 49168 -> 98320.
Host ABI (wl.js), native/main.m, bench/hash.mjs, bench/replay-check.mjs and packages/core updated; wl_version 19.
Sim checksum re-pinned (state layout changed): wasm 2490059443981788680 (0x228e77df14242608). Pins 55/55, GL golden
0xd6939835f4fba2af unchanged, native golden 0x92cd3d0bb5ac71bd match=YES. Kernel 62564 B.


## Optimization pass 2 — ENT_CAP 131072 (ABI 20, 2027-01-01)
Static texture tiled 24 x 16384 (slot -> row slot>>3, col (slot&7)*3) allowing ENT_CAP 131072 (8x original 4096).
State 18.5 MB, drawlist 557k floats, wl_version 20, checksum re-pinned 5480145569830020616, pins 55/55 + goldens unchanged.
Probes: 16k/65k/131k entities static -> 2 draw calls each, 0.0 ms CPU median. Bulk dynamic API: 4096 = 0.2 ms, 16384 = 0.7 ms.


## Optimization pass 3 — TEXTURE_2D_ARRAY, ENT_CAP 262144 (ABI 21)
Static store as 3x16384x16 texture array (band uploads), ENT_CAP 262144; external webgl-engine-bench cubes ramp: weblood 240,000
max N @60fps (playcanvas 352,000, littlejs-instanced 320,000, three-instanced 288,000, three-mesh 14,000) — up from 4,096.
Checksum 13653331373276407304, pins 55/55, goldens unchanged.


## Optimization pass 5 — ENT_CAP 524288 (ABI 23)
Cap 524,288; external ramp weblood 256,000 max N @60fps, ref-N render CPU 5.15 -> 2.00 ms (vs three-instanced 1.75).
Checksum 16367279243278034440, pins 55/55, goldens unchanged.


## Optimization pass 6 — setBatchEuler (2027-01-01)
One-pass bulk API from sim Euler arrays; external cubes ramp weblood 288,000 max N @60fps = tie with three-instanced (playcanvas 384,000),
render CPU @5k 1.80 vs three 1.70 ms. Host-only change (no ABI change); pins 55/55 goldens unchanged.


## Optimization pass 8 — freeTexture LIFO + flat churn (2027-01-01)
freeTexture(slot) with per-slot byte tracking; shim Texture.dispose wired; soak (24 geo+tex+entity create/dispose/free) now FLAT:
resident 0.25 MB, memBytes.total 83.06 MB (77.6 MB is wasm state), WebGL 42.55 MB — all constant. Pins 55/55 goldens unchanged.


## Optimization pass 9 — deferred static-texture upload (2027-01-01)
Static TEXTURE_2D_ARRAY now uses immutable texStorage3D with no eager 25 MB upload; live slots arrive via the dirty-band path
before first draw (kernel marks dirty on spawn). initGL 72.6 -> 36.1 ms (load breakdown: fetch 7.2, instantiate 0.9, preGL 0.7,
initGL 36.1), rendering unchanged (16384 probe 2 calls / 41454 tris). Remaining load cost after initGL is host init/reset (~35 ms).


## Load breakdown extended (2027-01-01)
add afterGLMs: load 69.7 = fetch 7.6 + wasm instantiate 0.7 + preGL 0.6 + initGL 37.9 + afterGL 22.6.
afterGL = listeners + wl_reset; wl_reset zeroes the whole state slice (19,400,480 f32 = 77.6 MB) -> ~20 ms.
Next: fast reset (host state.fill(0) or host zero of only header/dense/flags + kernel reset without full-state loop) keeping checksum pin.


## Optimization pass 10 — fast reset (ABI 24)
wl_reset_zeroed + host state.fill(0): afterGL 22.6 -> 6.8-7.1 ms; load 69.7 -> 40-42 ms; initGL 25.5-27.9. Checksum unchanged
16367279243278034440, pins 55/55, goldens unchanged, kernel 63,500 B.


## Optimization pass 11 — lazy instance buffer + static array growth (2027-01-01)
Eager 8 MB instance buffer -> 64 KB growing; static array 1 layer (0.8 MB) growing by copy from state.
WebGL proxy after init 42.55 -> 11.36 MB (three baseline 10.55). 131072-entity growth probe renders correctly.


## Optimization pass 12 — point lights 4 -> 16 (GL standard path) 2027-01-01
setLights cap 16; u_pointPos/u_pointCol [16]; probe applied 8/8, 16 (64 requested), CPU 0.0-0.1 ms. Legacy u_ld variants + WGSL still 4.


## Post-optimization verification (2027-01-01)
Turbo Tour unmodified smoke after all host changes: 396 frames, 0 JS errors, 150 calls, 1.21M tris (play-weblood-turbo.html).
25-scenario paired suite from :8132 (rounds=3 blocks=20): status done, 25/25 results, 0 errors.
Host/kernel state: ABI 24, kernel 63,500 B, checksum 16367279243278034440, pins 55/55, GL+Metal goldens match=YES.
Open: legacy u_ld shader variants + WGSL still 4 point lights; initGL ~26 ms (load 40-42 vs three 23 ms); dynamic 10k < 0.3 ms target;
GPU time 0.74 -> < 0.53; final R>=5 campaign tables + TL;DR + Telegram.


## Optimization pass 13 — lazy overlay (line/point) program (2027-01-01)
Overlay program moved from initGL to _ensureLineProg() (compiled on first _drawOverlays call). initGL measured 25-71 ms across
consecutive fresh tabs (headless GL compile timing is noisy); fetch ~5 ms, instantiate 0.6-2.8 ms. Overlay path unchanged.


## Optimization pass 14 — setBatchEuler offset hoist (2027-01-01)
ABI constants hoisted to locals + per-batch Int32 offset tables (entity/static bases, cached min/max slot). Probe be10: 1.5 -> 1.8 ms med
(within headless noise, p95 7.1 this run) — no measurable gain; remaining cost is 6 trig/entity in JS + 22 state stores per entity.
Next real lever for <0.3 ms @10k: kernel-side wl_batch_euler (wasm f32 trig writing state directly) or pack static store differently.


## Optimization pass 15 — setBatchEulerConst (2027-01-01)
Variant for per-batch constant scale/tint (written once, invalidated on change): per-frame stores pos3 + quat4 only.
Probe be10 (Euler path, 10k): 1.5-1.8 -> 1.4-1.6 ms med (p95 2.1-2.5). Still ~5x three's 0.3 ms: remaining cost is 6 trig/entity in JS;
kernel-side batch Euler export is the next lever. Campaign be10 probe now uses Const path.


## Kernel-side batch Euler attempt (2027-01-01) — blocked by 64 KB kernel gate
Tried adding export wl_batch_euler(state, ids, x,y,z,rx,ry,rz, n, sx,sy,sz) composing YXZ quats in wasm (replacing the
6 JS trig/entity). With libm sin/cos the kernel hit 67,774 B; a compact range-reduced polynomial still 66,775 B vs the
65,536 B gate (current kernel 63,500 B -> ~1.2 KB short even with the small trig). Reverted; host setBatchEulerConst remains
(1.4-1.6 ms @10k). To land it: free >= ~1.5 KB of kernel code (or pass a packed 6-float slice to cut bounds-check code).


## Kernel wl_batch_euler attempt 2 (2027-01-01) — fits gate, no perf win; reverted
Compacted export fitted: packed 6-float slice + Bhaskara sin + host-side dirty bookkeeping -> kernel 65,475 B (<=65,536),
checksum unchanged. Fixed two host bugs found while testing (pack slice length must be n*6; blood_alloc for staging grew
wasm memory and DETACHED host views -> call refreshViews()). Working result: 10k Euler ~1.6-1.8 ms med vs host path 1.4-1.6 ms
-> trig was NOT the bottleneck; the dynamic-instancing cost is the state staging/upload pipeline (per-entity state rewrite +
dirty-band texel uploads; three does one 64B/instance bufferSubData). Reverted to keep kernel at 63,500 B; concluded <0.3 ms @10k
requires a dedicated GPU instance-buffer path (host uploads 64B/instance directly to the GL instance buffer without the state layer).


## Optimization pass 16 — point lights 64 (2027-01-01)
setLights cap 64; u_pointPos/u_pointCol [64]; probe 8->8, 64->64 applied, CPU 0.0 ms. Legacy u_ld + WGSL still 4; 256 > cap.


## Optimization pass 17 — point lights 256 (2027-01-01)
setLights cap 256; u_pointPos/u_pointCol [256]; probe 8/8, 64/64, 256/256 applied, compiles on ANGLE Metal. Legacy u_ld + WGSL still 4.


## Dynamic-10k diagnostic (2027-01-01)
Split probe: setBatchEulerConst alone 0.3 ms (== three 0.3), render alone 0.0 ms, combined 1.4 -> per-frame static-texture band
upload (480 KB RGBA32F) is the cost. Next: quat in the instance buffer (stride 4->8) / separate quat band.


## Headed-Chrome load measurement (2027-01-01)
three warm load 9.7-17.2 ms / TTF 41.0-53.9; weblood load 54.2-57.7 (initGL 31.9-36.8, afterGL 11.4-21.5) / TTF 74.1-80.9.
Cold first launch initGL 279.8 ms. Load target OPEN: base-shader compile dominates; three defers compile to first render.


## Optimization pass 18 — quat-only upload (2027-01-01)
setBatchEulerConst sets _quatOnly when scale/tint unchanged; render uploads only the quat texel column (16 B/slot) via gather buffer.
be10 (10k batch+render): 1.4-1.8 -> 0.4 ms med / p95 0.5 (three 0.3 / 1.6-4.1); 0.16 MiB/frame vs three 0.61.


## Optimization pass 19 — setBatchEulerTint, external max N 320,000 (2027-01-01)
setBatchEulerTint (static per-entity tint written once + quat-only upload); external cubes ramp: weblood 320,000 max N @60fps
(BEATS three-instanced 288,000; ties littlejs-instanced 288,000; playcanvas 352,000 = 91%), ref-N CPU 1.70 ms = three-instanced.


## Optimization pass 20 — batch Euler trig polynomial (2027-01-01)
_fsin/_fcos range-reduced poly in the batch loops: be10 0.4 -> 0.3 ms med / p95 0.4 (three 0.3 / 1.6-4.1), 0.16 vs 0.61 MiB/f.


## Shader-compile overlap attempt (2027-01-01) — no measurable gain, reverted
Tried KHR_parallel_shader_compile: link early in initGL, defer status+uniform-loc setup to end (busy-wait on COMPLETION_STATUS_KHR)
so compile overlaps texture/VAO setup. Measured initGL 25-36 ms / afterGL 30-41 ms / load 63-86 (worse/noisier than prior 40-42);
no gain observed, reverted to committed host. Conclusion: target 4 needs actual GLSL size reduction (split the big PBR fragment shader
by material kind / compile variants lazily), not scheduling.


## Optimization pass 21 — virgin-state reset skip (2027-01-01)
First reset after load skips state.fill(0) (fresh wasm memory zero): afterGL 5.6-7 -> 0.0-0.2 ms; warm-tab headless load 31.8-33 ms.
postopt2 snapshot archived.


## Campaign concluded — user decision 2027-01-01
Optimization campaign closed at the user's direction ("let's not redesign the shader for now, consider the goal finished").
Beaten/tied: capacity 320k max N @60fps (beats three-instanced 288k), dynamic 10k 0.3 ms med / p95 0.4 / 0.16 MiB/frame,
lights 8/64/256 (GL standard), soak flat, VRAM 11.36 vs 10.55 MB init / 11.58 vs 72.19 end, draw-call CPU 4-5x, gzip 3.3x,
heap end 2.78 vs 75.78 MB, GPU 0.099 vs 0.496 ms, external same-N CPU 1.70 = 1.70.
Accepted open items: load/TTF (headed Chrome 54-58 ms / 74-81 ms vs three 10-17 / 41-54; needs lazily-compiled per-family
shader programs, deferred to avoid golden-hash risk) and legacy u_ld + WGSL light path (still 4; needs kernel view layout change).


## Gap audit 2027-01-01 (docs reconciled with the optimization campaign)
- GAPS.md §3 PointLight row updated (GL standard/physical up to 256; legacy/WGSL 4), §5 instancing rows rewritten (ENT_CAP 524,288,
  320k external ramp, bulk batch API, per-instance tint K1-closed, dynamic count via growBatch/shrinkBatch), §8 dispose row updated
  (w.dispose() + dispose() wired; freeGeometry/freeTexture LIFO; events/userData still absent).
- GAPS.md §14 gained K8 (load/TTF deferred), K9 (legacy/WGSL lights), K10 (kernel wl_batch_euler not adopted); new §16 inventory
  table maps each optimization target before -> after -> status, plus the list of out-of-scope deferrals.


## Quick-wins goal, item 1 / pass 22 — hybrid batch trig (2027-01-02)
Pass-20 polynomial trig regressed large-N batch loops (~10% at 256k; external max N fell 320k -> 256k):
Math.sin/cos restored for n > 32768, polynomial kept for n <= 32768 (10k stays 0.3 ms). External cubes ramp after:
3 runs weblood 288,000 / 288,000 / 288,000 (three-instanced 256,000 x3; playcanvas 288-320k; littlejs-instanced 256-288k),
ref-N CPU 1.50/1.35/1.70 vs three-instanced 1.50/1.60/1.45, sim 0.30-0.50 vs 0.20-0.40.


## Quick-wins goal, item 1 — R>=5 re-verification (2027-01-02)
Ran bench/campaign.html R=5 order-balanced fresh tabs both engines (archived bench/results/2027-01-02-r{1..5}-{blood,three}.json; GPU
ANGLE Metal M1, 1280x720 DPR=1). Medians: dc500 0.1 vs 0.4 ms (2 vs 416 calls), dc2000 0.2 vs 1.0 ms (3 vs 1029), dynamic 0.3 vs 0.3 ms
(p95 0.5 vs 1.9), GPU 0.240 vs 0.517 ms, VRAM 11.36 vs 10.55 init / 11.58 vs 72.19 end, soak 0.31 flat; load 40.7 vs 15.8 ms, TTF 51.7 vs
52.7 (tie). JS heap noisy across tabs (7.1 med, 3.3-75.7) — K2 GC variance, noted. External cubes ramp re-run after hybrid-trig fix:
weblood 288,000 x3 vs three-instanced 256,000 x3 (ref CPU parity 1.35-1.70 vs 1.45-1.60), 90-100% of playcanvas. FINAL TL;DR rewritten.
Pins 55/55 green, goldens match, games unmodified.


## Quick-wins goal, item 2 — shim EventDispatcher/userData/onBeforeRender (2027-01-02)
games/three-compat/three.module.js: EventDispatcher mixin (add/remove/dispatch/has + on/off) on Object3D, Material, Texture, BufferGeometry;
added/removed events from add/remove; userData on all four; onBeforeRender hook in the mesh sync walk. Probes green; Turbo 95 frames,
Catapult 164 frames, 0 errors; games unmodified.


## Quick-wins goal, item 3 — scene.background Texture/CubeTexture (2027-01-02)
Host setBackground + _drawBackground (2D cover-fit / cube direction-sampled fullscreen, unit 2, lazy programs) drawn after clear before sky;
shim scene.background Color/Texture/CubeTexture + new CubeTexture class. Probes: colour path exact, tex + cube draw, gaps empty; games clean.


## Quick-wins goal, item 4 — helpers + LineSegments (2027-01-02)
Shim: LineBasicMaterial, LineSegments, _syncLines (overlays via addLines/updateOverlay, world-transformed, removed -> count 0),
GridHelper/AxesHelper/BoxHelper. Demo examples/27-helpers verified visually (screenshot: grid, RGB axes, cyan LineSegments, yellow BoxHelper).
Observation: a plain Mesh in that hand-written shim demo counted triangles but rasterized no pixels; not reproduced in games
(Turbo 105+, Catapult 179 frames, 0 errors) — noted as follow-up, not blocking helpers.


## Quick-wins goal — COMPLETE (2027-01-02)
Items 1-4 committed (8e0057c, c8e34f2, 3eabaf0, caa4608 + pass 22 a0a1492). Pins 55/55 green, checksum/native golden match, games
unmodified (Turbo 128 frames / Catapult 179 frames, 0 errors), example 02 loads clean. Refreshed FINAL TL;DR written in
bench/BENCHMARKS.md and sent to Telegram (EXIT=0). 25-scenario paired suite not re-run: its code paths were not touched (shim is
not used on :8132 and the host changes are the opt-in batch API + opt-in setBackground). K8 (load/TTF shader redesign) and K9
(legacy u_ld/WGSL lights) remain open as agreed.


## Quick-wins goal — 25-scenario paired suite health check (2027-01-02)
Ran bench/examples.html?proto=paired&rounds=3&blocks=20 from :8132 (real three) in 5 chunks via only= (archived
bench/results/2027-01-02-paired-health-{1..5}.json): 25/25 scenarios done, 0 errors/null, 15/25 weblood >= three.
Notable: instancing_dynamic_1000 0.225 vs 0.265 (1.18x), instancing_dynamic_3375 0.640 vs 0.650, shadow_directional_pcf 0.015 vs
0.070 (4.7x), post_bloom 0.075 vs 0.120 (1.6x), animation_mixer_crossfade 0.020 vs 0.050 (2.5x), animation_skinning_blending 0.025 vs
0.060 (2.4x). Losing rows: picking_raycast_16 1.27 vs 0.035 (0.03x - real host-side raycast cost, sub-ms regression tracked as
follow-up), geometry_shapes 0.035 vs 0.015, camera_orbit_16 0.04 vs 0.02, multi_mesh_32 0.055 vs 0.03, geometries_12 0.06 vs 0.035,
others differ by one 0.005 ms timer tick (noise).


## Demand-game batch (2027-01-02) — feasibility done, games-fps vendored, shim export gap open
HexGL (r53 classic), Astray (r4x classic), mozilla/tanx (repo gone), web-minecraft/voxelcraft (no license) dropped with reasons (GAME_CHALLENGE.md).
Adopted: games-fps (official three r160 games_fps, MIT, vendored 9 files + games/build/three.module.js real r160) and cannon-fps (next).
games-fps renders on real three (:8132) at ~23 fps headless; on weblood it fails module link: shim lacks ~20 r160 exports the addons import.


## Demand-game batch — games-fps runs on weblood (2027-01-02)
Shim r160 parity chunk: math (Line3/Plane/Sphere/Triangle/Ray, Box3 helpers), loaders (LoadingManager/Loader/FileLoader/ImageBitmapLoader/LoaderUtils),
skinning/animation stubs, BufferGeometry/Object3D/Vector3 API fills. games-fps: 506 frames, 0 errors, gaps empty, 2 calls / 3508 tris, 40 fps
headless vs three ~23. Open: initial camera framing parity check; benchmark not yet run.


## games-fps parity pass 2 (2027-01-02)
Fixed toNonIndexed, updateWorldMatrix matrixWorld compose, rotation.order YXZ + loader quaternion, own-scale-applied-to-own-translation bug, camera forward from quaternion. Bounds match three exactly; collision works; page runs 151+ frames 0 errors 40 fps. Approximations: baseColor texture + shadows missing.


## Demand-game batch — cannon-fps runs on weblood + host sampler-unit fix (2027-01-02)
Host initUniformLocs now assigns u_shadowMap/u_aoMap/u_emisMap/u_envMap units (they defaulted to 0 and collided with u_static sampler2DArray ->
GL 1282 on every untextured draw; glTF games only worked because a textured material bound the unit first). This also fixed the invisible
mesh in examples/27-helpers and any untextured shim scene.
cannon-fps vendored (games/cannon-fps + games/dist/cannon-es.js, manifests), play page added; weblood: 177 frames, 0 errors, GL error 0,
lit scene. Shim: Euler, Quaternion.setFromEuler(order), renderer setClearColor etc, *BufferGeometry aliases, lambert->standard, legacy lights.
All shipped pages re-verified: turbo 81, catapult 164, games-fps 209, helpers 90 frames, 0 errors, GL error 0. Pins 55/55 green.

## Game challenge FINAL (2027-01-02)
Both unmodified games verified: games-fps weblood 692 frames/30 s 0 errors 0 gaps GL err 0; cannon-fps 661
frames/30 s 0 errors 0 gaps GL err 0. Paired bench bench/games.html/game-frame.html protocol R=3 200-frame
blocks: games-fps CPU med 4.3 vs 3.4 ms (1.26x slower) but calls 2 vs 4, VRAM 5.5 vs 23.5 MB, heap 22.2 vs
29.9 MB; cannon-fps CPU 0.6 vs 0.7 ms, calls 2 vs 16, VRAM 4.8 vs 31.6 MB. Raw bench/results/2027-01-02-games-*.json.

## Game challenge — GPU pass (2027-01-02)
GPU timer (EXT_disjoint_timer_query_webgl2): games-fps 0.652 vs 1.076 ms (0.61x), cannon-fps 0.477 vs 1.120 ms
(0.43x) — weblood faster on GPU. CPU same pass: games-fps 4.4 vs 3.7 (1.19x slower, shim sync), cannon-fps par.

## Shim sync micro-opt + post-opt bench (2027-01-02)
Removed 4x localStorage.getItem/object/frame, per-object _last array alloc, skyFollow regex from _syncMesh.
sync EMA 0.43->0.35 ms; all 4 games 0 errors, visuals unchanged (games-fps cam eye -0.7448). Post-opt R=3 bench:
games-fps CPU 4.2 vs 3.4 (still 1.24x slower; GPU 0.64 vs 0.97 = 0.67x); cannon-fps CPU 0.8 vs 0.8 par (GPU 0.35 vs 0.73 = 0.47x). Physics identical. Raw bench/results/2027-01-02-games-postopt.json.


## Bevy-like transition — Phase P0 complete (2027-01-02)
ECS core landed in kernel/ecs (generated components/queries/systems from kernel/ecs/components.toml via scripts/gen_ecs.mjs), ABI 25 additive exports (wl_ecs_init/wl_world_*/wl_schedule_run/wl_extract v1), host ecsInit() binding, examples/28-ecs-world demo (1200 entities, 3 calls, 0 errors). Kernel 81,346 B (gate raised 64->96 KB documented), tests 69/69, checksum 16367279243278034440 and goldens unchanged, manifests 7/7. Next: W3/W4/W7 + P1.

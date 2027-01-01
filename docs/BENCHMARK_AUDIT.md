# Benchmark audit & OSS benchmark inventory (2026-12-31)

Goal: a defensible baseline for weblood — speed, CPU cost, FPS/capacity, engine memory,
GPU memory, startup — using real, reproducible benchmarks from OSS (three.js first) rather
than scenarios tailored to our strengths.

## 1. Audit of what weblood has today

### Assets
- `bench/examples.js` — **25 scenarios ported 1:1 from official three.js r160 examples**
  (`instancing_performance_1000/4000`, `instancing_scatter_2000`, `instancing_dynamic_1000/3375`,
  `loader_gltf_helmet`, `geometry_terrain_256`, `geometries_12`, `geometry_shapes`, `geometry_convex`,
  `buffergeometry_uint`, `lod_scene`, `texture_grid`, `geometry_tube`, `instancing_textured_512`,
  `multi_mesh_32`, `heavy_torus_knot`, `camera_orbit_16`, `animation_skinning_blending`,
  `shadow_directional_pcf`, `picking_raycast_16`, `post_bloom`, `morph_flamingo`,
  `animation_mixer_crossfade`, `geometry_extrude_shapes`).
  Both engines run their own code on identical data; render-info probes verify both sides draw.
- Protocol `bench/examples.html?proto=paired`: order-balanced rounds, GPU drain (`gl.finish()` +
  1×1 `readPixels`) per block, 50→200-frame blocks, median per side, R=20 (small scenes
  `blocks=800&rounds=12`). Outputs `__exResults` JSON.
- `bench/BENCHMARKS.md` — CPU ratios, draw-call counts, RAM, game runs.
- `w.memBytes()` — deterministic engine memory: mesh arena, texture bytes, wasm, kernel cap/resident.
- `bench/goldens.tsv` (pixel hash parity), `bench/sums.tsv` (sim checksums), `scripts/check-pins.sh`.
- Game harness (unmodified games via SW shim): paired rAF fps, main-thread rAF-callback frame cost
  (median/mean/p90), `performance.memory` heap, `memBytes()`.

### Weaknesses / gaps found in the audit
1. **FPS is capped by vsync/headless rAF** (~22–25 fps in headless, both engines) → fps alone
   cannot rank engines. CPU frame time and GPU-drain blocks are the honest signals; reported
   game fps are noisy (2 rounds showed 0.93× and 1.05× on the same build).
2. **No GPU-side time** anywhere (no `EXT_disjoint_timer_query_webgl2` / WebGPU timestamp queries);
   we cannot separate CPU vs GPU cost, and cannot detect GPU-bound scenes.
3. **No VRAM / GPU memory**: `memBytes()` is engine-side bookkeeping, `performance.memory` is JS
   heap. Actual GPU allocations (driver overhead, texture padding, render targets) are unmeasured.
4. **No startup metrics**: kernel wasm load/instantiate time, engine init, first-scene build,
   time-to-first-frame, cold vs warm; no bundle-size metric (kernel 62 KB wasm + host JS).
5. **No capacity ("max N at 60 fps") metrics** — the metric OSS cross-engine benches actually use
   (max moving meshes, max instances, max lights at a frame budget).
6. **No throughput / upload metrics**: instance matrix upload MiB/frame & ms (dynamic instancing),
   texture upload ms, draw-calls/s, triangles/s.
7. **No memory-stability/leak test**: soak test over N minutes with heap/`memBytes()`/VRAM drift,
   create/dispose churn (geometries, textures, materials, entities).
8. **Coverage gaps vs official three.js perf canaries**: no 100k/1M instanced cubes, no 2M points,
   no BatchedMesh, no worker/OffscreenCanvas, no multi-light stress, no skinning crowd, no
   pick-among-10k, no Sponza-scale glTF scene (only the helmet), no transparent-sort stress.
9. **No cross-engine reference**: we never ran an OSS cross-engine suite (three vs PlayCanvas vs
   Babylon vs Pixi) locally, so we have no apples-to-apples capacity curve vs other engines.
10. **No automated archive**: results are pasted into markdown; no raw JSON per run with host/GPU/
    browser/DPR/viewport metadata, so runs are not diffable or reproducible in CI.
11. **Reporting hygiene**: viewport/DPR and GPU string are not fixed/recorded; the same scenes ran
    on different defaults across sessions.

## 2. OSS benchmark inventory (real, runnable, with sources)

Licences must be re-checked at adoption time; MIT noted where the repo declares it.

### A. Official three.js examples / perf canaries (mrdoob/three.js, MIT)
The canonical source — every scene is "the reference implementation" of a feature and many are
stress tests (perf canaries). Live: https://threejs.org/examples/ · https://github.com/mrdoob/three.js/tree/master/examples
- `webgl_instancing_performance.html` — 100k–1M instanced cubes (capacity + update cost).
  https://threejs.org/examples/webgl_instancing_performance
- `webgl_instancing_dynamic.html`, `webgl_instancing_scatter.html`, `webgl_instancing_morph.html`,
  `webgl_instancing_raycast.html` — dynamic upload, scatter, morph, instanced picking.
- `webgl_points_dynamic.html` (large point clouds), `webgl_morphtargets_sphere.html`,
  `webgl_lod.html`, `webgl_shadowmap_performance.html`, `webgl_shadowmap_pointlight.html`,
  `webgl_postprocessing_*` (bloom/DOF/SSAO), `webgl_worker_offscreencanvas.html`,
  `webgl_materials_*` (env/physical/transmission), `webgl_texture_*` (upload, compression).
- `BatchedMesh` example (r159+) — batched draw vs InstancedMesh.
- Community index of perf demos: https://threejsdemos.com/demos/performance (instancing vs
  BatchedMesh split-screen, 100k cubes individual vs InstancedMesh vs GPU gl_InstanceID).
**Use:** already 25 ported; add the missing canaries above (capacity-oriented ones first).

### B. Cross-engine benchmark suites (drop-in friendly, OSS)
1. **KilledByAPixel/webgl-engine-bench** (MIT) — https://github.com/KilledByAPixel/webgl-engine-bench
   "How many sprites and lit textured cubes can an engine draw at 60 fps" — LittleJS, PixiJS,
   Three.js, PlayCanvas, Phaser, Babylon (WebGL + WebGPU). Each engine = one scene file
   (`scenes/`), shared deterministic simulation, screenshot-verified parity, draw-call wrappers
   around WebGL/WebGPU, count raised until median frame misses 60 fps → reports **max N** and
   render CPU ms/object. Live: https://killedbyapixel.github.io/webgl-engine-bench/
   **Use:** template for our capacity harness (scene + verifier + runner). Add a weblood scene
   with the same deterministic scene and 1280×720 lock. (Author writes LittleJS — note bias.)
2. **endel/webgpu-webgl-benchmarks** — https://github.com/endel/webgpu-webgl-benchmarks
   Nine tests (K1–K9): bundle size (brotli), time-to-first-frame on Sponza, moving meshes scene
   graph vs instanced capacity, churn (typical/worst frame), Sponza + shadows + 31 lights + bloom
   and 256 lights, 100k-mesh world (default/static), skinned characters crossfade & crowd,
   sorted transparent capacity, 1M particle compute, picking among 10k / 1M-tri mesh, HUD
   nameplates. Engines: three.js r187, PlayCanvas, Babylon, Babylon Lite, PixiJS 3D, Chrome+Safari,
   WebGPU+WebGL2. https://endel.github.io/webgpu-webgl-benchmarks/
   **Use:** the best single checklist of *what to measure* (bundle, TTF, capacity, churn, lights,
   skinning, transparency, picking, HUD). Adopt the metric names for weblood's own report.
3. **mvaligursky/web-engines-compare** — https://github.com/mvaligursky/web-engines-compare
   CPU frame time vs box count (1K–20K) for PlayCanvas / three r186 / Babylon, WebGL2 vs WebGPU,
   macOS/Windows/Android. Results e.g. 20K boxes: three WebGL2 ~35 ms, PlayCanvas ~29 ms.
   **Use:** the "boxes curve" methodology (fixed scene, sweep N, report ms & floor) — simple to
   replicate for weblood (native entities, instanced entities, InstancedMesh shim).
4. **SamG-Coder/three-runtime-benchmarks** — https://github.com/SamG-Coder/three-runtime-benchmarks
   14 deterministic workloads: `3d-meshes` (1,000 rotating cubes), `3d-instances` (10k cubes
   rewritten matrices), `scene-transforms` (5k object rotations/matrices), `draw-calls` (1024
   separate planes), `instances` (1024 instance matrices + 1 instanced mesh), `texture-upload`
   (512² RGBA8 re-upload each iter), `multipass` (full-target plane ×8), etc. Compares browser
   three.js vs a native Three façade — structure is directly reusable as micro diagnostics.
5. **palamudin/Residen3d** (MIT) — https://github.com/palamudin/Residen3d
   18 renderer variants on one deterministic scene, 10k → 256M moving cubes (orbit + wave +
   spin every frame). Reports CPU total / sim / sync-upload / submit / CPU p95 / GPU pass / FPS /
   copy per frame (MiB) vs Instanced-JS baseline; raw JSON in `benchmarks/`. Published
   three.js Instanced JS: 1M cubes = 81.4 ms CPU (12.2 fps), 61 MiB/frame upload.
   **Use:** the reference for *dynamic* instancing bandwidth/CPU (our `instancing_dynamic`
   scenario is the small cousin); gives realistic numbers for what a good engine can do.
6. **HuGoxDP/WebEngineTS-Benchmarks** — https://github.com/HuGoxDP/WebEngineTS-Benchmarks
   Metric schema we should copy verbatim: frame time mean/median/p95/p99/min/max/std/FPS; CPU ms
   split fixedUpdate/update/lateUpdate/render; startup (scene load, first-frame CPU, worst of
   first 10); memory (JS heap; estimated texture VRAM, geometry VRAM, render-target VRAM); scene
   (draw calls, triangles, GPU texture/geometry counts); device (unmasked GPU renderer string).
7. **DriftEngine "Six 3D engines measured"** (blog, method + tables) —
   https://driftengine.dev/blog/webgpu-engines-measured
   Capacity tables: separate objects at 60 fps, instances at 60 fps, lights at 60 fps, Sponza
   frame time and first frame for three.js/Babylon/PlayCanvas/Godot/Bevy/DriftEngine.
   **Use:** methodology reference for "most X at 60 fps" capacity tables.
8. **PlayableIntelligence/game-creator `skills/threejs-perf`** — measured three.js r183
   optimisation benchmarks (19.6k cubes → 2 draw calls, render CPU p95 28.5→0.5 ms).
   Key caution: headless Chromium uses SwiftShader (software GL) → FPS/frame-p95 are unreliable
   there; **CPU-side metrics (draw calls, render CPU p95, update-loop, build time) are the
   trustworthy signals**. https://github.com/PlayableIntelligence/game-creator/blob/main/skills/threejs-perf/SKILL.md

### C. Memory measurement tools (OSS, MIT)
- **greggman/webgl-memory** — https://github.com/greggman/webgl-memory
  Wraps `getContext` before init; `getWebGLMemoryUsage(gl)` reports textures/buffers/programs/
  total bytes (VRAM approximation). Test page: https://greggman.github.io/webgl-memory/test
- **greggman/webgpu-memory** — https://github.com/greggman/webgpu-memory (buffers/textures/canvases,
  maxTotal, resource counts).
- `performance.measureUserAgentSpecificMemory()` (needs COOP/COEP cross-origin isolation) —
  JS heap including WebAssembly; `performance.memory` only for quick heap snapshots.
- DevTools Memory panel for retained JS objects; our `w.memBytes()` for deterministic engine arenas.
**Use:** run all four for a full memory picture: JS heap, wasm, engine arenas, GPU-approx VRAM.

### D. Asset-heavy scenes for load/streaming/first-frame
- Khronos **glTF-Sample-Assets** — https://github.com/KhronosGroup/glTF-Sample-Assets
  (`Sponza`, `DamagedHelmet`, `FlightHelmet`, `BrainStem`, …) with per-asset licences.
  Sponza is the de-facto cross-engine scene (endel K1/K4, driftengine).
- three.js examples `webgl_loader_gltf`, `webgl_loader_gltf_compressed` (Draco/KTX2/meshopt).
**Use:** Sponza for time-to-first-frame, upload ms, VRAM, and draw-call/triangle counts vs three.

### E. Timing primitives (not tools, but required for GPU numbers)
- WebGL2 `EXT_disjoint_timer_query_webgl2` (GPU time per pass), `gl.fenceSync` (GPU-drain),
  Chrome `--enable-gpu-benchmarking` / `--disable-gpu-vsync` flags where available; WebGPU
  `timestamp-query` (needs `--enable-dawn-features=allow_unsafe_apis` style flags).

## 3. Coverage matrix — weblood today vs what we should measure

| Dimension | Today | Gap | Source to adopt |
|---|---|---|---|
| CPU frame cost (paired, order-balanced) | ✅ 25 scenarios + games | noisy games (2 rounds) | protocol below (R≥5, fresh tab) |
| rAF FPS | ✅ (vsync-capped) | misleading as ranking | report as secondary only |
| GPU time | ❌ | none | EXT_disjoint_timer_query_webgl2 / WebGPU timestamps |
| Draw calls / triangles | ✅ render-info probes | ✅ | already in report JSON |
| Static geometry capacity (max cubes at 60 fps) | ✅ 320,000 max N @60fps (beats three-instanced 288,000; playcanvas 352,000; littlejs-instanced 288,000) — was 4,000 before the optimization campaign | 100k/1M | three `webgl_instancing_performance`, Residen3d, webgl-engine-bench |
| Dynamic instancing bandwidth | ✅ 10k Euler rewrite 0.3 ms med / p95 0.4 / 0.16 MiB per frame (three 0.3 / 1.6–4.1 / 0.61) — bulk batch API (`be10`) | MiB/frame, ms upload | Residen3d |
| Scene-graph objects capacity | ❌ | max separate meshes | driftengine/endel K2, mvaligursky |
| Lights capacity | ❌ | max lights at budget | endel K4, driftengine |
| Skinning capacity | partial (animation scenarios) | crowd / crossfade | endel K6 |
| Transparent sort capacity | ❌ | max sorted transparent | endel K7 |
| Picking | 16-object raycast | 10k meshes / 1M tris | endel K8 |
| Post/FX | post_bloom | DOF/SSAO | three postprocessing examples |
| Memory: JS heap | ✅ (performance.memory) | measureUserAgentSpecificMemory (wasm) | C |
| Memory: engine arenas | ✅ memBytes() | — | own |
| Memory: GPU/VRAM | ❌ | webgl-memory + WebGPU memory | C |
| Memory stability / leaks | ❌ | soak + churn create/dispose | new test |
| Startup: wasm load/instantiate, first scene, TTF | ❌ | bundle size, cold/warm | endel K1, WebEngineTS schema |
| Upload throughput: textures | ❌ | ms/MB per 512²/1K²/4K | three texture upload, SamG texture-upload |
| Bundle size (engine payload) | ❌ | wl.js + wl.wasm bytes | endel K1 |
| Cross-engine apples-to-apples | ❌ | no external runs | B1/B2/B3 locally |

## 4. Recommended baseline plan (in priority order)

### T1 — cheap, high-value (do first; fits our current harness)
1. **Metric schema** (copy WebEngineTS): per scenario JSON = {engine, version, browser, GPU string,
   viewport, DPR, frame time: mean/median/p95/p99, fps, CPU: render/sync/update, scene: calls/tris/
   instances, memory: heap/wasm/engine/VRAM, startup: init/build/first-frame}. Archive in
   `bench/results/<date>-<host>.json`.
2. **Fix run hygiene**: fixed 1280×720 DPR=1 viewport; fresh tab per run; `Page.bringToFront`;
   warmup ≥ 60 frames; R ≥ 5 order-balanced rounds; report median + p90 + IQR; record GPU string.
3. **VRAM**: add vendored `webgl-memory` (MIT) to `bench/examples.html` + game harness; log
   `getWebGLMemoryUsage(gl).total` alongside heap & `memBytes()`. Add `measureUserAgentSpecificMemory`
   (serve with COOP/COEP) for wasm-inclusive JS memory.
4. **Capacity curves** for weblood (native scenes, same visual on three side):
   - instanced cubes 10k → 100k → 1M (static + dynamic upload) [three `webgl_instancing_performance`]
   - separate meshes 1k → 10k → 100k [mvaligursky/driftengine]
   - point lights 8 → 64 → 256 [endel K4]
   - skinning crowd 100 → 1k → 10k [endel K6]
   - max sorted transparent quads [endel K7]
   Metric: "max N at 60 fps (16.7 ms) and at p95 ≤ 20 ms", plus ms vs N curve, same as OSS tables.
5. **Dynamic-instancing throughput**: add `instancing_dynamic_100k` (rewrite N matrices/frame,
   report ms sim + ms upload + MiB/frame) mirroring Residen3d's 32B/64B per instance accounting.
6. **Startup & bundle**: kernel wasm bytes (62,442 B), host JS bytes (gzip/brotli), wasm
   instantiate ms, engine init ms, scene build ms, first-frame ms (cold/warm) — compare three r160
   bundle sizes and Sponza first-frame.
7. **Soak / leak test**: 5–10 min loop (spawn/despawn entities, create/dispose geometries &
   textures, scene churn) sampling heap, `memBytes()`, webgl-memory total every 5 s; pass = flat
   within noise.
8. **GPU timing**: `EXT_disjoint_timer_query_webgl2` around main pass (+ shadow pass) where
   available; report CPU vs GPU split per scenario.

### T2 — bigger ports (after T1)
- Port remaining official canaries: `webgl_instancing_performance` (100k/1M), `webgl_points_dynamic`
  (1–2M points), BatchedMesh example, `webgl_shadowmap_pointlight`, `webgl_worker_offscreencanvas`,
  `webgl_loader_gltf_compressed` + **Sponza** (time-to-first-frame, VRAM, calls/tris), texture
  upload throughput, 256-light stress, transparent sort, pick-10k / pick-1M-tri.

### T3 — external cross-engine validation (true baseline)
- Run `KilledByAPixel/webgl-engine-bench` locally with its three.js/PlayCanvas/Babylon scenes as
  the "other engines" column; add a weblood scene implementing the same deterministic simulation
  and screenshot verification (`npm run verify`-style) → weblood's max sprites / max cubes at 60 fps.
- Re-run `endel` K1–K9 locally (Chrome, same M1 Pro machine) for the three/PlayCanvas/Babylon
  numbers on our hardware; add weblood rows for the tests it supports.
- Reproduce the `mvaligursky` boxes curve (1K–20K) locally with weblood native entities + instanced
  path vs three.js r160 (same r160 we pin, not r186, to isolate engine from three version).

## 5. Honesty rules for the report
- Never compare a weblood number to a published OSS number from another machine — re-run the
  reference engine on the same machine in the same session (paired, order-balanced).
- rAF fps is vsync-capped (~22–25 fps headless here): report CPU frame cost and GPU time as
  primary, fps as secondary; note headless SwiftShader caveat (PlayableIntelligence finding).
- Memory = JS heap + wasm-inclusive measure + engine `memBytes()` + GPU-approx VRAM; say which
  number is which; GPU-approx VRAM is an estimate (webgl-memory disclaimer).
- Capacity = "max N at budget" with the exact budget and resolution stated; state culling/sorting
  policy (off for capacity runs, like webgl-engine-bench).
- Every run archived as JSON with host, browser, GPU string, date, DPR, viewport, rounds.


## 6. Execution status (campaign 2026-12-31)
| T1 item | status |
|---|---|
| (a) JSON schema + archive | DONE — bench/results/2026-12-31-m1-campaign-{blood,three}.json, bench/campaign.{html,js} |
| (b) webgl-memory vendored (bench/vendor/webgl-memory.js, MIT 1.1.3) + logged | DONE (proxy under-counts three buffers: buffers 0 — treat as approximate) |
| (c) run hygiene | DONE for R=3 order-balanced (bench/results/2026-12-31-r{1,2,3}-*), 1280x720 DPR=1, fresh tab, 30 warmup/90 frames, GPU string recorded; R=5+ still nice-to-have |
| (d) capacity curves | PARTIAL (max-N-at-60fps blocked: headless throttles rAF to 8-10 fps; CPU/GPU medians + caps reported) — CPU ms-vs-N for draw calls (500/2000), static instancing (512-4096 vs 10k-100k), dynamic instancing (1024/4096 vs 10k), lights (4 cap vs 8/64/256). Missing: max-N-at-60fps (needs GPU-bound loop), skinning crowd, sorted transparent. |
| (e) dynamic instancing bandwidth | DONE — weblood 0.047 MiB/frame (12 B/entity) vs three 0.61 MiB/frame (64 B/instance @10k) |
| (f) startup + bundle | DONE — payload 3.3x smaller gzip, TTF 44.8 vs 65.7 ms; Sponza not loaded |
| (g) GPU timing | DONE (R=3) — EXT_disjoint_timer_query_webgl2 wired: weblood 2048 entities 0.74 ms GPU median vs three 10k instanced 0.53 ms |
| (h) soak/leak | DONE — engine dispose loop flat; arenas grow-only (documented); three churn +0.8 MB/40 |
| T2 (official canaries, Sponza, points, BatchedMesh, pick-10k, transparent, skinning, upload) | PARTIAL — texture upload 512², pick-1000, drawcalls-4096 measured; Sponza, points 1-2M, BatchedMesh, transparent sort, skinning crowd, pick-10k still OPEN |
| T3 (external OSS suites: webgl-engine-bench, endel K1-K9, mvaligursky boxes) | OPEN |


### Suite health check (2026-12-31)
bench/examples.html?proto=paired&rounds=3&blocks=20 from :8132: all 25 scenarios done, 0 errors (~16 s). Run the paired suite from :8132
(not :8131 — the SW there would swap `three` for the compat shim). Official gate still uses blocks=200 rounds=20 (small scenes 800/12).


### T3 progress (2027-01-01)
- KilledByAPixel/webgl-engine-bench cloned + npm install + Playwright chromium installed in /tmp; quick local runs done for cubes and sprites
  (headed Chromium 153, vsync on) → local reference baselines archived in bench/results/oss-webgl-engine-bench-*.json and table in bench/BENCHMARKS.md.
- Next for weblood: add scenes/cubes/weblood.js + scenes/sprites/weblood.js (shared sim.js, atlas cell 63, tint, reference lighting) and run npm run verify + bench.
- endel K1-K9 and mvaligursky boxes curve: not run yet.


### T3 weblood scene (2027-01-01)
- Added scenes/cubes/weblood.js to a local clone of webgl-engine-bench (/tmp/webgl-engine-bench, archived at bench/oss/webgl-engine-bench-weblood-cubes.js) + registered in harness/manifest.js cubes.
- mode=fixed&n=4096 (headed Chromium 153, Apple M1, quick): weblood 16.7 ms/frame, p95 18.3, CPU 1.40 ms, sim 0.20 — parity with three-instanced (1.20), littlejs-instanced (1.30), playcanvas-instanced (1.50); 5.6x cheaper than three-mesh (7.80).
- Ramp (max N) blocked for weblood by kernel entity cap 4096; suite scene throws above cap.


## 7. Optimization campaign status (2027-01-01, after 14 passes)
| target | measured now | verdict |
|---|---|---|
| 1 entity capacity | 4,096 -> 288,000 max N @60fps (external webgl-engine-bench quick; three-instanced 288,000, playcanvas 384,000) | BEATEN (parity with three-instanced) |
| 2 dynamic instancing 10k | bytes/frame 0.458 MiB vs three 0.61 MiB; precomputed-quat setBatchTransforms 0.2 ms @4096 / 0.7 ms @16384; Euler path setBatchEuler 1.5 ms @10k vs three 0.3 ms | BYTES BEATEN, CPU OPEN |
| 3 point lights 8/64/256 | host cap 16; GL standard path applied 8/8, 16/64; legacy u_ld variants + WGSL still 4 | PARTIAL |
| 4 load/init <=23 ms | load 40-42 ms (fetch 5-7, instantiate 0.6-2.8, preGL 0.1-0.7, initGL 25-71 noisy, afterGL 5.6-7); TTF 59.5 vs three 58.7 (tie) | OPEN (shader compile) |
| 5 arenas/soak flat | resident 0.25-0.31 MB flat, WebGL constant across 24 create/dispose iters | BEATEN |
| 6 VRAM proxy | after-init WebGL 11.36 MB vs three 10.55 (was 42.55) | PARITY |
| 7 keep wins | 500 meshes 0.1 vs 0.3 ms (208x fewer calls), 2000 0.2 vs 0.9 (343x), 4096 0.2 vs 1.7 (514x); payload 79 vs 258 KB gzip; end heap 3.4 vs 74.3 MB; GPU 0.234 ms @2048 vs 0.464 @10k | KEPT/BEATEN |
| 8 external same-N | ref-N CPU 1.80 ms vs three 1.70 ms; max N 288k tie | PARITY |
| final R>=5 campaign + TL;DR + Telegram | NOT DONE (R=1 snapshots archived bench/results/2027-01-01-postopt-*.json) | PENDING |


## 8. Final optimization campaign summary (2027-01-01)
| target | final | status |
|---|---|---|
| 1 capacity | 320,000 max N @60fps external (three-instanced 288,000, littlejs-instanced 288,000, playcanvas 352,000) | BEATEN (beats three-instanced) |
| 2 dynamic 10k | 0.3 ms med / p95 0.4 / 0.16 MiB per frame (three 0.3 / 1.6-4.1 / 0.61) | MET (median tie, p95 + bytes win) |
| 3 point lights | 8/8, 64/64, 256/256 applied (GL standard) | MET on GL standard; legacy u_ld + WGSL still 4 |
| 4 load/TTF | headed Chrome load 54-58 vs 10-17; TTF 74-81 vs 41-54; afterGL ~0.1 ms; initGL 25-37 ms PBR shader compile | OPEN (needs leaner PBR base shader) |
| 5 soak/arena churn | resident 0.31 MB flat, dispose/free API | BEATEN |
| 6 VRAM proxy | 11.36 vs 10.55 MB init; 11.58 vs 72.19 end | PARITY/WIN |
| 7 keep wins | draw-call CPU 0.1/0.2 vs 0.3/0.9 ms (208-514x fewer calls); gzip 79 vs 258 KB; heap 2.78 vs 75.78 MB end; GPU 0.099 @2048 vs 0.496 @10k | KEPT/BEATEN |
| 8 external same-N | render CPU 1.70 = three-instanced 1.70; 320k vs 288k max N | BEATEN |
| verdict | final TL;DR written (bench/BENCHMARKS.md), Telegram sent | DONE |

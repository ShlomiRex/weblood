> NOTE: the synthetic scenario suite below rev 1–5 was replaced in ABI v9 by
> `bench/EXAMPLES.md` — official three.js r160 examples ported 1:1 (apples-to-apples).

# Scenario benchmark results (baseline archive)

Harness: `bench/scenarios.html` + `bench/scenarios.js`.
Protocol: 400 warm-up calls, best of 3 runs × 600 calls, tight synchronous loops,
steady-state CPU ms/frame (no rAF, no GPU backpressure). Machine: Apple Silicon Mac,
Chromium (browser harness), ABI v5, kernel 169 424 B.

How to re-run: from the repo root run `python3 -m http.server 8131`, open
`http://127.0.0.1:8131/bench/scenarios.html`, click **Run all scenarios** (or a group
button), then paste the JSON textarea into a new dated section below.
Scenario definitions are deterministic: the three.js twin runs the identical tunnel
rules (lane sequence, lerp 0.25, speed +0.02/step, lane collision) or the identical
static grid; the glTF scene is engine-only (no twin).





## Baseline — 2026-12-31 rev 5 (ABI v8, skinning + animation)

Changes: vertex stride 16 (joints+weights), kernel animator (wl.anim) inside
wl_step, palette upload in the hosts, loader reads JOINTS_0/WEIGHTS_0/skins/
animations; state 295 712 floats (palette), checksum re-pinned
`9025040131850049032` (0x7d3f622ee6911608); build back to --opt 2, size gate 64 KB
(60.5 KB — --opt s met 50 KB but cost ~30% on the CPU bench); golden pins per
backend (webgl2 0x57c67b4fd2a0fbf, webgpu/metal 0x8d4054537d642325 — the ABI v8
shader branch shifted Metal codegen by an ULP).

| scenario | weblood ms | three ms | speedup |
|---|---|---|---|
| tunnel sim only, N=500 / 2000 / 8000 | 0.0042 / 0.0078 / 0.0168 | 0.0050 / 0.0112 / 0.0360 | **1.20× / 1.43× / 2.14×** |
| tunnel transform only, N=2000 / 8000 | 0.0107 / 0.0418 | 0.0283 / 0.1138 | **2.66× / 2.72×** |
| tunnel full frame, N=500 / 2000 / 8000 | 0.0147 / 0.0192 / 0.0598 | 0.0565 / 0.0805 / 0.1835 | **3.85× / 4.20× / 3.07×** |
| static 256 / 1024 / 4096 (rev 4 numbers, unchanged path) | — | — | 17.36× / 6.04× / 2.80× |

Gate status: **FAIL on one scenario only** — tunnel_sim_500 at 1.20× vs the 1.25×
target (still 20% faster than the three.js twin). ABI v8 added a fixed ~1 µs per
wl_step (extra geo arg + anim gate). Open perf item: trim that fixed overhead
back to rev-4 levels (sim_500 was 1.68×).

## Baseline — 2026-12-31 rev 4 (ABI v7, spawner stagger + replay)

Changes: tunnel spawner staggered (z = 46 + idx*4 — obstacle stream, no wall),
checksum re-pinned `14764265917262124552` (0xcce535a097d0d608), golden hash
re-pinned `0x57c67b4fd2a0fbf`; replay (seed + input stream) added to both hosts;
three.js twin mirrors the stagger.

| scenario | weblood ms | three ms | speedup |
|---|---|---|---|
| tunnel sim only, N=500 / 2000 / 8000 | 0.0032 / 0.0070 / 0.0152 | 0.0053 / 0.0120 / 0.0393 | **1.68× / 1.71× / 2.59×** |
| tunnel transform only, N=2000 / 8000 | 0.0102 / 0.0403 | 0.0273 / 0.1122 | **2.69× / 2.78×** |
| tunnel full frame, N=500 / 2000 / 8000 | 0.0053 / 0.0165 / 0.0568 | 0.0593 / 0.0883 / 0.2013 | **11.13× / 5.35× / 3.54×** |
| static props, 256 / 1024 / 4096 | 0.0037 / 0.0122 / 0.0333 | 0.0637 / 0.0735 / 0.0935 | **17.36× / 6.04× / 2.80×** |
| glTF scene 64 / 256 (engine only) | 0.0012 / 0.0060 | — | — |

Gate (all twin scenarios >= 1.25x): **PASS** (slowest: sim_500 1.68x).
The stagger also halved the visible set (frustum culls the far tail), so emit and
frame numbers improved vs rev 3.

## Baseline — 2026-12-31 rev 3 (ABI v6, Phase 4.6)

Changes: glTF node hierarchy transforms (TRS/matrix, parent chain), per-mesh
bounding-radius frustum culling (MESH_RADIUS in mesh header, wl_render gains geo
slice), quantization measured (`bench/quantize-measure.py`), build uses
`--release --opt 2` (-O3 was unrolling fixed arrays: 57 KB -> 41.7 KB, same perf),
suite scripts updated to the 8-arg wl_render.

| scenario | weblood ms | three ms | speedup |
|---|---|---|---|
| tunnel sim only, N=500 | 0.0030 | 0.0047 | **1.56×** |
| tunnel sim only, N=2000 | 0.0063 | 0.0118 | **1.87×** |
| tunnel sim only, N=8000 | 0.0147 | 0.0383 | **2.61×** |
| tunnel transform only (emit vs compose), N=2000 | 0.0170 | 0.0392 | **2.30×** |
| tunnel transform only (emit vs compose), N=8000 | 0.0675 | 0.1303 | **1.93×** |
| tunnel full frame, N=500 | 0.0082 | 0.0475 | **5.82×** |
| tunnel full frame, N=2000 | 0.0240 | 0.0787 | **3.28×** |
| tunnel full frame, N=8000 | 0.0878 | 0.2097 | **2.39×** |
| static props, 256 | 0.0038 | 0.0453 | **11.83×** |
| static props, 1024 | 0.0123 | 0.0685 | **5.55×** |
| static props, 4096 | 0.0325 | 0.0927 | **2.85×** |
| glTF textured gem scene, 64 props (engine only) | 0.0013 | — | — |
| glTF textured gem scene, 256 props (engine only) | 0.0088 | — | — |

Gate (all twin scenarios >= 1.25x): **PASS** (slowest: sim_500 1.56x).

## Baseline — 2026-12-31 rev 2 (ABI v5.1, gap-closure + perf pass)

Changes vs rev 1: hand-rolled glTF JSON scanner (kernel 169 KB -> 41.5 KB),
multi-primitive glTF flatten, @budget removed from hot helpers + @inline(always)
+ @overflow(wrap) on sim/emit/cull, cached cull radius in entity aux[3],
re-pinned checksum `3254688435153792573`, suite extended to 13 scenarios.

| scenario | weblood ms | three ms | speedup |
|---|---|---|---|
| tunnel sim only, N=500 | 0.0032 | 0.0050 | **1.58×** |
| tunnel sim only, N=2000 | 0.0067 | 0.0118 | **1.77×** |
| tunnel sim only, N=8000 | 0.0150 | 0.0385 | **2.57×** |
| tunnel transform only (emit vs compose), N=2000 | 0.0170 | 0.0398 | **2.34×** |
| tunnel transform only (emit vs compose), N=8000 | 0.0675 | 0.1325 | **1.96×** |
| tunnel full frame, N=500 | 0.0082 | 0.0537 | **6.57×** |
| tunnel full frame, N=2000 | 0.0247 | 0.0812 | **3.29×** |
| tunnel full frame, N=8000 | 0.0872 | 0.1697 | **1.95×** |
| static props, 256 | 0.0032 | 0.0528 | **16.68×** |
| static props, 1024 | 0.0122 | 0.0543 | **4.47×** |
| static props, 4096 | 0.0313 | 0.0675 | **2.15×** |
| glTF textured gem scene, 64 props (engine only) | 0.0012 | — | — |
| glTF textured gem scene, 256 props (engine only) | 0.0108 | — | — |

Gate (all twin scenarios >= 1.25x): **PASS** (slowest: sim_500 1.58x).
Every twin scenario beats three.js; the weakest margins are sim/small-N and
emit at 8000 (~2x). Run-to-run noise ~±20-30% — compare trends, not single runs.

## Baseline — 2026-12-31 (ABI v5)

| scenario | weblood ms | three ms | speedup |
|---|---|---|---|
| tunnel sim only, N=8000 | 0.0307 | 0.0382 | 1.24× |
| tunnel transform only (emit vs compose), N=8000 | 0.0885 | 0.1328 | 1.50× |
| tunnel full frame, N=500 | 0.0105 | 0.0517 | **4.92×** |
| tunnel full frame, N=2000 | 0.0327 | 0.0677 | **2.07×** |
| tunnel full frame, N=8000 | 0.1222 | 0.2128 | **1.74×** |
| static props, 256 | 0.0042 | 0.0520 | **12.48×** |
| static props, 1024 | 0.0167 | 0.0805 | **4.83×** |
| glTF textured gem scene, 64 props (engine only) | 0.0015 | — | — |

Gate (tunnel frame ≥1.25×, static ≥1.0×): **PASS**.
Run-to-run noise on tunnel numbers is roughly ±30% (browser JIT/GPU state); compare
trends across commits rather than single runs, and keep the protocol identical.

Known measurement notes:
- tunnel_sim_8000 is only ~1.2×: the dense-list scan over 8000 entries is dominated
  by per-entity table reads; the JS twin's typed arrays are nearly as fast.
- emit (0.0885 @ 8000) ≈ 4 writes + cull per instance; compose in three is 16-float
  matrix writes; Blood's edge here is ~1.5×.
- static props is the widest gap (engine has no per-object JS work at all; three's
  compose + renderer bookkeeping dominates at small N).
- full-frame ratio shrinks with N because the shared 128 KB instance upload + draw
  dominates both engines at large N.

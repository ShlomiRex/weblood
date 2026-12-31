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

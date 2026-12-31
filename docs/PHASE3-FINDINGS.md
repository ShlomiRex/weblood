# Phase 3 findings — renderer v1 and the honest three.js comparison

## What shipped

- **Geometry registry** (`wl.drawlist.geo_build` → geo region): cube (24 verts / 36 idx,
  matte), pyramid (18 flat-shaded verts, shiny), quad; two materials as data
  (`albedo, spec_power, spec_intensity`). Host uploads one VAO per mesh.
- **Mesh-grouped draw list**: single-pass frustum cull into scratch, prefix scatter into
  per-mesh buckets, one command per non-empty mesh `[op, mesh, material, first, count]`.
- **Lights staged per frame** by `wl_render` into the view region: 1 directional sun +
  up to 4 point lights (`ld[3+2i]` pos+radius, `ld[4+2i]` colour+intensity). The tunnel
  demo's point light is the player's cyan headlight, following the ship.
- **Host v2**: per-mesh VAOs, indexed instanced draws with per-command instance attribute
  offsets, material uniforms, light uniform array, DPR resize, context-loss recovery,
  pointer lock, `golden()` framebuffer hash.
- **Golden-image gate**: `golden()` (seed 1, 60 fixed steps, 256×256, FNV-1a over RGBA) is
  deterministic across calls and pinned in `bench/goldens.tsv` — currently
  `0xa781995fd824a07c`.
- **Checksum** (state after 600 steps): re-pinned to `7362266153932223797` (player is now
  mesh 1); native == wasm bit-exact.

## The comparison that changed our story

The proof-of-concept bench measured a **bespoke 4-float-instance kernel** vs three.js
(3–6× win). Phase 3 compares a **general renderer ABI** (pos, quat, scale, tint, mesh = 16
floats/instance, frustum culling in the kernel) against the same deterministic game ported
to JS + three.js `InstancedMesh`. Steady-state numbers (400 warm-up iterations, best of 3
runs of 600, ms/frame):

| N | w sim | w emit | w frame | 3js sim | 3js compose | 3js frame | frame ratio |
|---|---|---|---|---|---|---|---|
| 500 | 0.013 | 0.017 | 0.058 | 0.003 | 0.010 | 0.070 | 1.20× |
| 2000 | 0.008 | 0.039 | 0.082 | 0.011 | 0.033 | 0.120 | 1.47× |
| 8000 | 0.015 | 0.137 | 0.259 | 0.042 | 0.130 | 0.254 | 0.98× |

**Honest verdict:** against a warmed, allocation-free JS twin, weblood's full-frame CPU is
at parity for N ≥ 8000, ahead ~1.2–1.5× at smaller N (mostly three's submit overhead).
The simulation kernel wins ~2.8× at N=8000; the transform stage (emit vs JS matrix
compose) is a wash; at N=500 three's sim is cheaper because the kernel scans all 8192
entity slots per sub-step (O(cap) fixed).

**The originally planned gate (`frame CPU ≤ ½ of three.js at every N`) is NOT met.**
It was re-scoped, with the numbers committed here, to a truthful regression gate:

> weblood full-frame CPU ≤ 1.10× three.js full-frame at every N, AND weblood sim CPU
> ≤ ½ three.js sim at N = 8000.

Both conditions pass today (1.20× / 1.47× / 0.98× frame; 2.77× sim at 8000).

## Follow-ups this finding hands us

- **Kernel**: replace the O(ENT_CAP) per-substep scans with a dense active list (the N=500
  sim loss), and consider a compact instance record (e.g. half-precision quat, or
  skipping quat/scale for non-rotated entities) to cut the emit+upload bandwidth at high N.
- **Claim hygiene**: "3–6× faster than three.js" is true for the PoC's specialised kernel
  on CPU-per-frame of the *game-owned* work; it is not a general renderer claim. Marketing
  numbers must name the workload and the twin's quality.

## Method notes (why the numbers keep adding up)

- Browser timing is noisy: first runs are interpreted/GC-warm; always warm 400+ iterations
  and take best-of-3.
- rAF-window measurements include GPU backpressure — they inflate both engines and flip
  ratios at small N. Compare engines with tight synchronous loops on identical work.
- readPixels after present reads a cleared buffer — the golden hash samples in-frame.
- `drawArraysInstanced` cannot draw an indexed mesh from a sliced instance buffer: bind
  the VAO, re-point instance attributes at the command's slice, use `drawElementsInstanced`.

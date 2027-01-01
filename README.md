# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status — ABI v15 (wl_version 15). G1 (materials & shading) + G2 (textures & images) + G3 (geometry builders) + G4 (render state & output) + G5 (lighting & shadows) + G6 (loaders & formats) + G7 (post-processing & effects) + G8 (animation API & blending) + G9 (morph targets) + G10 (picking & controls) complete; G11 backend-parity debt registered (WebGPU+Metal share kernel/ABI and goldens; GL-only features tracked) + G12 (ecosystem & tooling: @weblood/core 0.8, TS types, migration guide) + G13 (known-issues register) complete — G1–G13 all closed with tracked debt where noted (see docs/GOAL.md final status).** Pins: `blood test` 55/55 · checksum `334276854849676808` ·
webgl2 golden `0xd6939835f4fba2af` · webgpu/metal golden `0x92cd3d0bb5ac71bd` (native
`--golden-only` match=YES). Bench suite: 20 scenarios (official three.js r160 examples ported 1:1) —
CPU gate 20/20 PASS (1.44×–8.75×) and total RAM WIN 20/20 under the paired+drain protocol.
Game comparison: Star Swarm on both engines — 1.53× faster, 7.8× less RAM, identical simulation.

## Docs

| doc | what it is |
|---|---|
| [docs/GOAL.md](docs/GOAL.md) | **the goal: close every row in GAPS.md** (milestones G1–G13, acceptance criteria, status) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | kernel packages, ABI regions, determinism, budgets |
| [docs/ABI.md](docs/ABI.md) | complete host ↔ kernel contract (v15) |
| [docs/FEATURES.md](docs/FEATURES.md) | chronological log of implemented features (4.3b, 4.4b, M7, M8, M12) |
| [docs/GAPS.md](docs/GAPS.md) | **audit: what weblood does not support yet vs three.js r160** + prioritized backlog |
| [bench/BENCHMARKS.md](bench/BENCHMARKS.md) | benchmark protocol, suite results, Star Swarm game comparison |
| [AGENTS.md](AGENTS.md) | engineering conventions, hard rules, Blood syntax traps |

## Run it

```sh
# gates (tests + checksum + native golden)
./scripts/check-pins.sh

# build the kernel wasm (with size/import gates) and the native Metal host
./scripts/build-kernel.sh
./scripts/build-native.sh && ./native/build/weblood_native --golden-only

# serve and open examples / benchmarks / games
python3 -m http.server 8131
#   examples/01-…16  demos · examples/12-pbr-maps normal maps · 15 lines+points · 16 custom post shader
#   bench/examples.html?proto=paired   official-example bench suite
#   games/star-swarm/index.html?engine=blood|three   playable game
#   games/star-swarm/bench.html        paired performance comparison
```

## What the engine is

- **Kernel (Blood → wasm32, zero imports)**: fixed-step 60 Hz deterministic sim, entity tables
  (`ENT_CAP` / `MAX_INST` 524,288, bulk batch instancing API; 320,000 instanced cubes @60fps in the
  external webgl-engine-bench suite), instanced drawlists, frustum culling, glTF/GLB parser
  (nodes, skins up to 64 bones, 2-clip animation blending, error-reporting reject path), packed
  u16 index storage, 32-byte vertices, pinned state checksum.
- **WebGL2 host (JS, thin)**: instanced rendering with per-command VAOs, lighting (ambient, sun,
  ≤4 point lights, sun spec, hemisphere env `setEnv`, equirect env map `setEnvMap`), per-pixel
  fragment lighting with normal maps (derivative TBN), shadows, tone mapping + exposure,
  skinning, post pass (`renderPost`) + custom post shader hook (`setPostShader`), lines/points
  overlays (`addLines`/`addPoints`/`updateOverlay`), GLB + uncompressed KTX2 loading, raycast
  pick.
- **WebGPU + native Metal hosts**: kernel, instancing, fog, material, ambient + sun + points
  lighting, tone mapping + exposure, per-pixel FS lighting, hemisphere env — see the parity
  matrix and missing stages in [docs/GAPS.md](docs/GAPS.md) §12–13.
- **Packaging**: npm `@weblood/core` (`packages/core`), site at `site/index.html`.

## Non-goals (v1)

- No scene-graph abstraction tax — entity tables + draw lists, not object trees.
- No editor, no networking, no audio synthesis (host services only).
- No support for browsers without WebGL2 or WASM.


Roadmap / status: see `docs/STATUS.md` (done / deferred / not done) and `docs/GOAL.md` Phase 2 (G14–G20).

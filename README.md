# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Goal:** [docs/GOAL.md](docs/GOAL.md) — three.js r160 parity, CPU ≥1.25× and total RAM < three.js in every suite scenario.

**Status: ABI v13 — M6 part 1: MAX_BONES 64 (palette 1024 f32, STATE_FLOATS 148768), ANIM caps 64 nodes / 48 tracks / 512 keys, GLSL u_bones[64]; checksum re-pinned 14048567845041923592 (native==wasm); goldens unchanged; suite unchanged (CPU 2.0×–9.33×, RAM 0.88/23.75/10.95/6.51/1.75 MB). Next: 4.4b animation blending + loader-reject error path.

- [The plan (phases, tasks, budgets)](docs/PLAN.md)
- [Architecture & ABI](docs/ARCHITECTURE.md)

## The one-paragraph pitch

Benchmarks from this machine's proof-of-concept (a 3D tunnel-runner: Blood wasm sim + thin
WebGL2 host vs three.js with InstancedMesh) showed the Blood pipeline using **3–6× less CPU
per frame** (0.13 / 0.22 / 0.25 ms vs 0.44 / 0.59 / 1.50 ms at N=500/2000/8000), with cost
flat in entity count. Weblood productizes that architecture: engine core in Blood (sim,
math, scene tables, draw-list generation, frustum culling, glTF parsing), GPU does rendering
via instancing, JS does nothing but upload buffers and feed input.

## Non-goals (v1)

- No scene-graph abstraction tax — entity tables + draw lists, not object trees.
- No editor, no networking, no audio synthesis (host services only).
- No support for browsers without WebGL2 or WASM.

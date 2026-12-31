# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Goal:** [docs/GOAL.md](docs/GOAL.md) — three.js r160 parity, CPU ≥1.25× and total RAM < three.js in every suite scenario.

**Status: Phase 4 — 4.1 post, 4.2 shadows, 4.3a PBR-ish maps + ACES tone mapping, 4.4a GLB container DONE**; suite unchanged (CPU 2.0×–10.3×, RAM 0.88/23.75/10.95/6.51/1.75 MB). Queued: 4.3b normal maps (FS lighting + TBN), 4.4b >32 joints + animation blending (needs anim caps + the grow-retry error path fix).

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

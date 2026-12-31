# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 6 complete (ABI v7)** — 6.0 spawner stagger (stream; checksum `14764265917262124552`, golden `0x57c67b4fd2a0fbf`), 6.1 replay (run = seed + input stream; bench/replay-check.mjs; press V in example 02), 6.2 native macOS Metal host (`native/`; golden hash identical on WebGL2, WebGPU and native Metal — triple-backend pixel parity). Suite rev 4 gate PASS (frame 11.1×/5.35×/3.54× vs three.js). 53 tests. Next: 6.3 skinning/animation, material v2, text/SDF.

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

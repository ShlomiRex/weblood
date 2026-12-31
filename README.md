# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 4 fully closed (ABI v6)** — glTF: node hierarchy transforms (TRS/matrix), multi-primitive flatten, textures+UV, per-mesh bounding-radius culling, hand-rolled JSON scanner (kernel 41.7 KB, <50 KB gate); `--release --opt 2` build. Checksum `3254688435153792573`, golden hash `0xa781995fd824a07c`, 52 tests. Scenario suite (13 scenarios): faster than three.js in every twin scenario — frame 5.8×/3.3×/2.4×, sim 1.56×/1.87×/2.61×, emit 2.30×/1.93×, static 11.8×/5.6×/2.85×; baseline in `bench/RESULTS.md`. Quantization measured (script `bench/quantize-measure.py`, deferred at runtime). Next: Phase 5 (WebGPU backend, npm package).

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

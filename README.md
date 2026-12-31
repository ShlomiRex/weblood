# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 4 closed (ABI v5.1)** — hand-rolled glTF scanner (kernel **41.5 KB**, <50 KB gate restored), multi-primitive flatten, textures+UV, `wl_spawn`, perf pass (no @budget on hot helpers, @inline(always), @overflow(wrap), cached cull radius). Checksum `3254688435153792573`, golden hash `0xa781995fd824a07c`, 51 tests. Scenario suite (13 scenarios): **faster than three.js in every twin scenario** — frame 6.6×/3.3×/1.95×, sim 1.58×/1.77×/2.57×, emit 2.34×/1.96×, static 16.7×/4.5×/2.15×; baseline in `bench/RESULTS.md`. Next: Phase 5 (WebGPU backend, npm package).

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

# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 5 started (ABI v7)** — 5.2 npm package `@weblood/core` v0.7.0 (packages/core: index.js + index.d.ts + wl.js + wl.wasm, `scripts/pack-core.mjs`, npm pack + install smoke green); 5.3 host services: kernel→host event ring (one collision event per crash), gamepad polling, WebAudio beep, example 02 wired; 5.4 examples 01-hello-triangle and 03-lit-scene built. Checksum `17807658503570470610`, golden hash `0xa781995fd824a07c`, 53 tests. WebGPU (5.1) + docs site remain.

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

# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: ABI v9 — official three.js example benchmarks (apples-to-apples)** — `bench/examples.html` ports 4 official three.js r160 examples 1:1 (instancing_performance, instancing_dynamic, loader_gltf, geometry_terrain); old synthetic scenarios removed; honest gate FAIL: weblood 1.15× on dynamic instancing, 2.8–3.6× on terrain, 0.05×/0.03× on static instancing (three does zero per-frame CPU there; kernel re-emits every entity per frame) and 0.33–0.39× on the single-mesh glTF frame (fixed host overhead). See bench/EXAMPLES.md. Checksum `9025040131850049032`, 55 tests, ABI v9 (geo 2M floats).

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

# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 4 (partial) — glTF 2.0 loader in the kernel (ABI v4)** — `wl.gltf` parses glTF JSON + binary into the geo registry (POSITION/NORMAL/indices, PBR material mapping), `wl_gltf_load` + `wl_hero` exports, `examples/04-gltf-model` renders a loaded gem (blue smooth-shaded octahedron, 5 meshes, golden hash still `0xa781995fd824a07c`, checksum still `13260048706667335663`). Deferred with honest notes: textures/UV (4.4), quantization (4.3), multi-primitive, node transforms, bounds-culling — see docs/PHASE4-FINDINGS.md. Kernel 160 KB cold-path (std.json DOM; hand-rolled scanner planned). 49 tests.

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

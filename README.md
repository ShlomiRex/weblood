# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 4 complete (ABI v5)** — glTF 2.0 loader with textures: TEXCOORD_0 + uv2 vertex stride, baseColorTexture → host-decoded PNG on texture unit 1, PBR roughness→specular mapping, `wl_spawn` static props, `examples/04-gltf-model` renders the textured gem over a spawned base quad (golden hash still `0xa781995fd824a07c`, checksum still `13260048706667335663`). Re-runnable vs three.js scenario suite: `bench/scenarios.html` → baseline in `bench/RESULTS.md` (frame 4.9×/2.1×/1.7× at N=500/2000/8000; static props 12.5×/4.8×; sim 1.24×; emit 1.50×; gate PASS). Deferred with notes: quantization (4.3), multi-primitive, node transforms, bounds culling, hand-rolled JSON scanner (kernel 169 KB cold-path). 49 tests.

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

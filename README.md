# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: ABI v9.4 — RAM pass: ENT_CAP 8192→4096 (state 1.18→0.59 MB, drawlist 0.53→0.07 MB), default geo 256 KiB, one-shot sizing, bitmaps released → baseline 3.69→1.94 MB, terrain 25.0→17.3 MB. CPU still 2.1×–9.7× on all 8 official three.js examples (bench/EXAMPLES.md). RAM still larger than three.js on every scene (textures dominate helmet; duplicate kernel geometry copy + 64B vertex remain). Checksum `9040862241124165128`, goldens: webgl2 `0xd6939835f4fba2af`, webgpu/metal `0x57c67b4fd2a0fbf`.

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

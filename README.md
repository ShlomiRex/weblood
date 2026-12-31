# Weblood — a Three.js-shaped, Blood-powered game engine for the browser

> Web + Blood. A game engine whose entire core is written in [Blood](https://github.com/anomalyco/blood),
> compiled to a tiny zero-import WebAssembly module, with a thin JS host for the browser last mile.
> Goal: **maximum performance browser games** — measured, budgeted, checksum-gated.

**Status: Phase 6 complete incl. 6.3 skinning+animation (ABI v8)** — 64-byte vertices (joints+weights), glTF JOINTS/WEIGHTS/skins/animations loader, `wl.anim` kernel animator (track sampling → bone palette), skinning branches in WebGL2/WGSL/MSL hosts, `examples/05-skinned` waving 3-joint strip (numerically verified: exact T·Rz(22°)·T⁻¹ palette), per-backend golden pins (gl 0x57c67b4fd2a0fbf, gpu/metal 0x8d4054537d642325), checksum `9025040131850049032`, 55 tests, kernel 60.5 KB (64 KB gate). Suite rev 5: all ≥1.4× except tunnel_sim_500 1.20× (recorded open item).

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

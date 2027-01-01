# weblood → Bevy-class ECS engine, faster than Bevy, shipping on WebGL2 + desktop

**Goal:** turn the weblood kernel from a fixed-column scene engine into a Bevy-style
data-oriented engine (ECS World, Queries, Systems, Schedule, Resources, Events, Commands,
render extraction + explicit GPU phases) whose **public surface is the same family of
concepts Bevy exposes**, while **beating Bevy on the matched benchmark suite** and
**keeping every existing win over three.js r160** (25-scenario paired suite, campaign
numbers, 5 shimmed games, external cubes ramp).

**Architecture in one paragraph:** keep the zero-import Blood→wasm kernel as the single
source of truth for the world and the simulation; add an `ecs` package group (world,
component registry generated at build time, queries, schedule DAG, resources/events,
command buffer) + a render-extraction boundary (`RenderExtract` memory packet) so every
host (WebGL2, WebGPU, desktop) only sees flat render data; keep `three-compat` as an
*importer* (Object3D tree → entities/components) so the existing games/benches remain the
continuous parity gate; ship two desktop hosts (native Metal as perf oracle, wgpu host
embedding the same wasm for Windows/Linux/macOS).

**Tech stack:** Blood (zero-import wasm32 kernel), JS/WebGL2 host (`host/web/wl.js`),
WGSL host (`host/web/wl_wgpu.js`), Objective-C Metal native (`native/main.m`), new Rust
wgpu+winit desktop shell (embeds `wl.wasm` via wasmtime or wasm3), three r160 shim
(`games/three-compat/three.module.js`), paired+drain bench harness.

**Status:** planning only — nothing in this plan is implemented yet. **Part II (§12–§18) adds the
performance technique catalog + hard budgets, the all-platforms strategy, the multi-engine benchmark
program (B1–B8, including Bevy/Babylon/PlayCanvas), the end-to-end test program (L0–L12) and the
release E2E checklist; phases P7/P8 are new. Part III (§19–§22) adds the two authoring paths:
Blood-native game authoring with CLI/templates/inspector (W5) and three.js → weblood conversion at
three levels B0/B1/B2 with scanner, codemods, shader/addon mapping and parity verification (W6).
Part IV (§23–§26) adds AI-agent documentation: AGENTS.md, docs/agents/ (guide, generated API index,
cookbook recipes as runnable fixtures, pitfalls, convert guide), llms.txt, skill pack, doctest harness,
and an agent eval suite with automated grader (W7).** Baseline pins to
protect throughout: kernel 63,500 B / 0 imports / ABI 24, checksum
`16367279243278034440`, GL golden `0xd6939835f4fba2af`, native/WGSL golden
`0x92cd3d0bb5ac71bd`, 55/55 tests, `ENT_CAP`/`MAX_INST` 524,288.

---

## 0. Current state (facts, 2027-01-02)

| Area                        | Today                                                                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kernel                      | Blood, zero-import wasm, 63.5 KB, ABI 24; packages `math/pool/scene/sim/cull/drawlist/gltf`; fixed-column SOA arrays sized literally in `kernel/scene/caps.blood`; 60 Hz fixed step with a pinned sim checksum                                             |
| Entities                    | one flat `ENT_CAP = 524,288` table; transform columns live in a GPU static `TEXTURE_2D_ARRAY` store (quat/scale/tint, 3×16384×N); no components, no queries, no schedule — `wl_step` and the drawlist are hand-written                                     |
| Hosts                       | WebGL2 `host/web/wl.js` (uber-FS by `u_kind`, cached VAOs/uniform signatures/replay drawlist, 524k instance capacity, 256 point lights on GL PBR), WebGPU `wl_wgpu.js`, native Metal `native/main.m`; sibling modules geo/loaders/anim/pick/controls       |
| Compat                      | `three-compat` shim runs 5 unmodified three.js games through a service-worker import swap; 25-scenario paired suite + campaign + `webgl-engine-bench` external ramp                                                                                        |
| Measured wins vs three r160 | capacity 320,000 max N @60fps (three-instanced 288k); dynamic 10k 0.3 ms / 0.16 MiB per frame; lights 256; draw-call CPU 4–10× lower; GPU 0.652 vs 1.076 ms (games-fps) / 0.35 vs 0.73 (cannon-fps); VRAM 0.15–0.23×; heap −58%; payload 79 vs 258 KB gzip |
| Measured losses             | load/TTF (K8, deferred); games-fps per-frame CPU 1.24× slower (shim scene sync 0.35 ms + host 0.22 ms); cannon-fps CPU par; legacy-light paths capped at 4 (K9); no shadows/texture for games-fps                                                          |
| Missing for “Bevy-like”     | ECS storage/queries, system schedule (ordering, parallel executor), resources/events, deferred commands, change detection, observers/hooks, plugins/app builder, states, asset handles/cooker, extraction + render phases/graph, desktop win/linux hosts   |

---

## 1. Non-goals (explicitly out)

- Recreating Bevy's Rust type system/reflection, derive macros, or Rust ecosystem crates (bevy_ui, bevy_audio, bevy_physics, bevy_gizmos, hot reload, editor). We only define ECS + schedule + render-extraction + a minimal plugin/app model, and borrow the *concepts*.
- Replacing WebGL2 with WebGPU-only on web. **WebGL2 is the required web baseline** (user requirement: web games); WebGPU and desktop are progressive enhancements with the same extract.
- Breaking any existing public pin, shim game, bench scenario, or the three r160 compat surface.
- WebAssembly threads on the public web (needs COOP/COEP); parallel scheduling is desktop-only until a later opt-in.
- Rewriting the kernel language/toolchain (Blood stays).
- Hot reload, editor UI, Bullet/physics engine vendoring, audio mixer.

---

## 2. Target architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│ App / Plugins (Blood, compiled into the kernel; JS host optional)          │
│   App::new().add_plugin(Core::new()).add_system(Update, movement)…         │
├────────────────────────────────────────────────────────────────────────────┤
│ Schedule (generated DAG: FixedUpdate 60Hz → PostUpdate → Extract)           │
│   build-time access sets: (reads, writes) per system → dependency edges     │
├────────────────────────────────────────────────────────────────────────────┤
│ ECS core (kernel/ecs)                                                      │
│   World: entity slots + generations, component columns (typed SOA),        │
│          resources, events, change ticks, command buffer                   │
│   Queries: generated per-query iterators; `for_each` over the smallest col  │
│   Components: id/stride/kind generated from components.toml by gen_ecs.mjs  │
├────────────────────────────────────────────────────────────────────────────┤
│ RenderExtract (ABI 25 boundary — flat memory packet, host never sees ECS)   │
│   drawlist commands + instance records + material table + camera/lights     │
│   + visibility lists (built by Extract systems from ECS queries)            │
├──────────────┬──────────────────────┬──────────────────────────────────────┤
│ WebGL2 host  │ WebGPU host          │ Desktop: Metal native + wgpu shell   │
│ host/web/wl.js│ host/web/wl_wgpu.js │ native/main.m + crates/wl-desktop    │
└──────────────┴──────────────────────┴──────────────────────────────────────┘
```

**Hard rules**
1. The kernel still never calls the host; exports stay C-ABI slices; ABI version bump per change; all state is in wasm linear memory.
2. Hosts only read `RenderExtract` + call exported control functions. No host code reaches into ECS arrays.
3. Everything a system can touch is declared (component/resource access) in a manifest; codegen produces both the Blood access table and the JS side metadata → zero runtime type lookup.
4. Default-off / opt-in new paths until the old path is replaced; goldens stay bit-identical while demos port.
5. Every phase must keep: `scripts/build-kernel.sh`, `./scripts/check-pins.sh`, `scripts/check-game-unmodified.sh`, the 25-scenario paired suite, games soak ≥600 frames 0 errors, external cubes ramp within-run vs three-instanced.

---

## 3. “Bevy-like” parity map (what we will implement, in priority order)

| Bevy concept                                        | weblood design (Blood)                                                                                                                                                                                                                                                                                            | Priority                         |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `App` + `Plugin`                                    | `app.blood` compile-time builder: `add_plugin(P)`, `add_system(Set)`, `add_resource`; plugins are Blood packages with an `install()` function                                                                                                                                                                     | P1                               |
| `World` / `Entity` (generation ids)                 | `ecs/world.blood`: slot array + generation counter; 32-bit entity refs (index+gen) in SoA columns; ABI exports for host spawn/despawn/commands                                                                                                                                                                    | P0                               |
| `Component`                                         | registry generated from `kernel/ecs/components.toml` → `comp_ids.blood` (pod ids, strides, align), columns as flat `f32`/`i32` arrays; bundles = generated `spawn_bundle` functions                                                                                                                               | P0                               |
| `Query` (`Query<&A, &mut B, With<C>, Without<D>>`)  | codegen per query: `Query_<id>` struct with dense pointers + entity-slot list; iteration = smallest column, sparse-set index for the rest; no per-row allocation; change-tick filtered variant (`Changed<T>`, `Added<T>`)                                                                                         | P0 (basic) / P1 (filters, ticks) |
| `Schedule` / system sets / `.before/.after`         | `ecs/schedule.blood`: DAG in a static table generated from manifests; execution order deterministic; conflict detection **at build time** (writes∩reads), runtime is a flat loop over system function pointers by index                                                                                           | P0 basic / P1 sets               |
| `Commands` (deferred spawn/despawn/insert)          | `ecs/commands.blood`: fixed-size command queue (struct-of-arrays), apply at schedule barrier (`ApplyDeferred`)                                                                                                                                                                                                    | P0                               |
| `Resource`                                          | typed resources region with generation-checked handles; registered in manifest; `Time`, `Input`, `Window`, `AssetServer` are built-in resources                                                                                                                                                                   | P0                               |
| `Event` / `EventReader/Writer`                      | per-event-type ring buffer (double-buffered per frame, like Bevy's update) + readers with cursor                                                                                                                                                                                                                  | P1                               |
| Change detection (ticks)                            | per-component-column tick arrays (u32 frame id) written by `Mut<T>` accessors; `Changed<T>`/`Added<T>` filters read them                                                                                                                                                                                          | P1                               |
| Observers / hooks (`Added`, `Removed`, `on_insert`) | per-component hook fn pointer table invoked from insert/remove sites; observers P2                                                                                                                                                                                                                                | P1                               |
| States / `OnEnter` sets                             | simple `Res<State<S>>` + state-change events, system run conditions                                                                                                                                                                                                                                               | P2                               |
| Asset handles / `AssetServer`                       | existing host loaders (glTF/GLB/OBJ/STL/PLY/textures/audio) exposed as `AssetId` handles in an ECS `Assets<T>` resource; cooked binary assets (packed arena files) to remove runtime JSON parse                                                                                                                   | P1/P2                            |
| `RenderExtract` + render phases                     | Extract systems write `RenderExtract` packet: drawlist commands, instance records (reuse current 16 B/instance layout), material table, camera, lights, visibility; hosts execute **phases** (shadow → opaque → transparent → overlays → post chain) with ping-pong RTs (existing renderPost/renderChain engines) | P0/P2                            |
| Render graph / transient targets                    | Phase table with declared (reads, writes) targets; WebGL2 executor = ordered passes with target cache; WebGPU/Metal = render passes; start with linear phase list, graph only for ordering + target lifetime                                                                                                      | P2                               |
| Parallel system executor                            | Phase 3 (desktop): wasm threads in wl-desktop host; systems run by a fixed worker-pool schedule built from the DAG; web = single-thread fallback (same ordering). Requires `--features threads` build and a deterministic merge barrier                                                                           | P3                               |
| Gizmos / UI / audio / physics plugins               | **Not core**; ship as optional plugins later (audio exists as host service; picking exists in `wl_pick.js`)                                                                                                                                                                                                       | P6                               |

---

## 4. Why this can be faster than Bevy (design levers, each measurable)

1. **Static everything.** Component ids, query layouts, system order and access sets are generated at build time (`scripts/gen_ecs.mjs` → Blood). No `TypeId`, no strings, no HashMap lookups, no dynamic dispatch in hot loops (Bevy resolves `ComponentId`/archetype edges at runtime; its `fetch`/`Changed` path has runtime bookkeeping).
2. **Fixed memory, no allocator.** Columns are pre-sized arenas (same discipline as today's literal caps); spawning/despawning is slot reuse + generation bump; zero malloc/GC in the frame loop. Bevy allocates archetype tables/blobs on structural change and stores `Box<dyn …>`-shaped commands/observers; ours is a flat byte image.
3. **One memory image -> zero-copy extract.** ECS columns, render extract and the GPU static transform store all live in wasm linear memory; the host uploads with `texSubImage3D` bands (already 0.3 ms at 10k dynamic instances; 0.16 MiB/frame). Bevy copies extract data between storage, `Extract` buffers and wgpu staging.
4. **Instancing + persistent GPU transform store already beats Bevy's per-entity draw model** on the matched scenes: our 100k-cube path is one instanced draw with a texture-array transform store; Bevy renders meshes through its material/pipeline cache, batching dependent on `MeshUniform`/`Draw` sorting (Bevy is good, but ours is a single command with zero per-entity CPU work).
5. **Direct Metal backend on macOS desktop** (no wgpu abstraction layer) — wgpu adds validation/recording indirection per draw/pass; our native oracle already matches the WebGPU golden bit-for-bit. wgpu only on Windows/Linux (and as an alternative backend on macOS for vite-style dev).
6. **Small shell.** 63.5 KB kernel + ~0.5–1 MB JS host vs a multi-MB Bevy binary with bevy_render/bevy_ecs/bevy_window/bevy_asset; load/TTF matters on web and is already measured.
7. **Scheduler built from the manifest** (no runtime `SystemParam` fetch, no `Ambiguity` checks at runtime; done at codegen). Desktop parallel executor = static partition of the DAG; workers touch disjoint component columns (build-time proven), so no locks, just a barrier.
8. **Determinism is free**: fixed 60 Hz, integer-ish math, pinned checksum. Bevy's schedule with parallel systems is nondeterministic unless configured; our tests can assert checksums.
9. **Single uber-shader by material kind on WebGL2** keeps program switches near zero per frame (measured cost: `_bindMaterial` caching cut ~90 GL calls → ~10 in small scenes). Optimization K8 (load) is addressed in P2 by splitting material *families* into lazily compiled program variants while keeping the golden path byte-identical.
10. **Bench targets are gated, not aspirational**: every phase re-runs the same paired+drain suite; a regression fails the gate (table in §6).

Honesty constraint: Bevy is a mature engine with more features and a real GPU scheduler; we do not claim across-the-board superiority. We claim and will measure: **for the matched scene suite (ECS transform/iteration micro, 10k–500k instanced render, lights, shadows, physics-ish step, post), weblood ≤ Bevy on CPU frame time and GPU frame time on the same machine/GPU, and ≥ on memory/load.** Where Bevy wins (feature breadth, tooling, ecosystem), say so in docs.

---

## 5. Phases, tasks, gates

Effort sizes: S ≤ 1 day, M 2–4 days, L 1–2 weeks. Each task ends with a commit + the standard gate run unless stated. **TDD where Blood `blood test` applies** (kernel pure functions): write the failing test in the package's `tests` block, run `blood test`, implement, re-run.

### Phase P0 — ECS core + RenderExtract skeleton (the transition foundation)

Exit gate: a demo (`examples/28-ecs-world/`) spawns 10k entities through generated ECS APIs, systems move them in a schedule, Extract draws them; the old scene path still exists untouched (default backend paths bit-identical); checksum/golden pins unchanged (new ABI 25 state region is *additive*, appended after the existing regions so old checksum region stays byte-identical).

| #        | Task                                                                                                                                                                                                                                                                                                                                 | Files                                                                                                                                    | Verify                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0.1 (S) | **Component registry manifest + codegen** — `kernel/ecs/components.toml` lists components for core (`Transform`, `GlobalTransform`, `MeshRef`, `MaterialRef`, `Visibility`, `Light`, plus test `Position`, `Velocity`, `Health`); script emits `kernel/ecs/comp_ids.blood` (const ids, strides, kind) and `kernel/ecs/gen/queries/…` | `kernel/ecs/components.toml`, `scripts/gen_ecs.mjs`, `kernel/ecs/*.blood`                                                                | `node scripts/gen_ecs.mjs --check` exits 0 in CI; `blood check` passes                                                                                       |
| P0.2 (M) | **World + entity table with generations** — slot pool (free list LIFO), `spawn()`/`despawn()`/`is_alive()`, per-component dense columns + sparse entity index; tests: spawn/despawn/reuse generation, column write/read                                                                                                              | `kernel/ecs/world.blood`, `kernel/ecs/column.blood`                                                                                      | `blood test` new tests green; old 55 still green                                                                                                             |
| P0.3 (M) | **Query iterators (generated)** — `for_each` over `(&Position, &mut Velocity)`; iterate smallest column, skip dead/absent; no allocation; access declaration per query                                                                                                                                                               | `kernel/ecs/query.blood`, generated `kernel/ecs/gen/queries.blood`                                                                       | unit test: 10k entities, filter `With/Without`; benchmark micro `bench/ecs.js` vs a JS naive loop (sanity)                                                   |
| P0.4 (M) | **Command buffer** — SOA command queue (spawn/despawn/insert/remove), `apply_deferred()`; flush at explicit barrier                                                                                                                                                                                                                  | `kernel/ecs/commands.blood`                                                                                                              | test: spawn in system visible after `ApplyDeferred`, not before                                                                                              |
| P0.5 (M) | **Resources + events (basic)** — resource table by generated id; double-buffered event ring with readers/cursors                                                                                                                                                                                                                     | `kernel/ecs/resources.blood`, `kernel/ecs/events.blood`                                                                                  | tests for event ordering and reader cursor reset                                                                                                             |
| P0.6 (M) | **Schedule** — generated system table (fn index, access sets), static topological order from manifest `.before/.after`; run in `wl_step` fixed phase; build-time conflict check fails codegen on write/write or read/write overlap without edge                                                                                      | `kernel/ecs/schedule.blood`, manifest `[[system]]` blocks, `scripts/gen_ecs.mjs`                                                         | codegen negative test (conflict → non-zero); determinism test: two runs identical state checksum                                                             |
| P0.7 (M) | **ABI 25 additive exports** — `wl_ecs_init(ptr,len)`, `wl_world_spawn_bundle(...)`, `wl_world_despawn(e)`, `wl_schedule_run()`, `wl_extract(ptr,len)`, `wl_extract_len()`; `host/web/wl.js` ABI consts; `docs/ABI.md`; native/wgpu mirror stubs                                                                                      | `kernel/root.blood`, `host/web/wl.js`, `host/web/wl_wgpu.js`, `native/main.m`, `docs/ABI.md`, `bench/hash.mjs`, `bench/replay-check.mjs` | `scripts/build-kernel.sh` (≤64 KB — expect to need `--features ecs` size management, see risks), `./scripts/check-pins.sh` green with old checksum unchanged |
| P0.8 (M) | **RenderExtract packet v1** — Extract systems write the *existing* kernel drawlist format into the extract region; host reads extract instead of scene arrays when `WL_EXTRACT=1`; old path default                                                                                                                                  | `kernel/ecs/extract.blood`, `kernel/drawlist/emit.blood`, `host/web/wl.js`                                                               | A/B: same scene rendered via old path vs extract → GL golden identical; paired bench within noise                                                            |
| P0.9 (S) | **Demo + docs** — `examples/28-ecs-world/index.html` (10k agents, system schedule, orbit camera, `__demo` probe)                                                                                                                                                                                                                     | `examples/28-ecs-world/*`, `docs/FEATURES.md`, `docs/STATUS.md`                                                                          | browser probe: ≥600 frames, 0 errors, calls ≤ 4                                                                                                              |

### Phase P1 — Bevy ergonomics on top of P0

Exit gate: a demo written only with `App/Plugin/System/Query/Resource/Event/Commands` + change detection; the three-compat shim is ported to spawn ECS entities/components (importer) and **all 5 shim games + 25 bench scenarios stay green with identical goldens**.

| #        | Task                                                                                                                                                                                                                                                   | Files                                                            | Verify                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| P1.1 (M) | App/Plugin builder + `install()` convention; core plugin registers Time/Input/Window resources and the default sets (`First/FixedUpdate/Update/PostUpdate/Extract`)                                                                                    | `kernel/ecs/app.blood`, `kernel/ecs/plugins/core.blood`          | demo uses `App::new().add_plugin(Core)`                                                                                |
| P1.2 (M) | Change detection ticks (`Added<T>`, `Changed<T>` filters; `Mut<T>` writes tick)                                                                                                                                                                        | `kernel/ecs/ticks.blood`, query generator                        | unit tests; micro bench overhead < 5% on 10k iterate                                                                   |
| P1.3 (S) | Hooks (`on_add`, `on_remove` per component) + observer table (basic trigger by component id)                                                                                                                                                           | `kernel/ecs/hooks.blood`                                         | test: spawn dispatches on_add once                                                                                     |
| P1.4 (M) | States + run conditions (e.g. `in_state(Playing)`)                                                                                                                                                                                                     | `kernel/ecs/state.blood`                                         | demo state machine test                                                                                                |
| P1.5 (M) | Asset handles: `AssetId` + `Assets<T>` resource adapter over host loaders; loader calls stay host-side but register into the resource                                                                                                                  | `kernel/ecs/assets.blood`, `host/web/wl_loaders.js`              | demo loads glTF through `Res<Assets<Mesh>>`;                                                                           |
| P1.6 (L) | **three-compat → ECS importer**: shim sync creates/updates ECS entities (`Transform`, `MeshRef`, `MaterialRef`, `Camera`, `Light`, `InstancedBatch`), Extract produces drawlist; remove per-object host `setPos` path once A/B shows identical goldens | `games/three-compat/three.module.js`, `kernel/ecs/extract.blood` | games soak 600+ frames 0 errors; goldens identical; games-fps CPU bench must **not regress** (target: parity — see §6) |
| P1.7 (S) | Port `examples/28` to full Bevy-style API; add `examples/29-ecs-render` (two material families, lights, shadows through Extract)                                                                                                                       | examples                                                         | probes                                                                                                                 |

### Phase P2 — Render graph / phases + load (K8) + material families

Exit gate: renders through explicit phases on GL + WGSL + Metal; K8 load measured and reduced in headed Chrome; goldens per backend unchanged for the default path; parallel compile optional.

| #        | Task                                                                                                                                                                                                                                                    | Files                                       | Verify                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| P2.1 (M) | Phase list in Extract (`shadow, opaque, transparent, overlay, post[]`) with declared target read/writes; host executes phases (merge existing passes: `_ensureCmdVao`, `_drawTransparent`, `_drawOverlays`, `renderPost`, `renderChain`, `renderBloom`) | `kernel/ecs/phases.blood`, `host/web/wl.js` | paired suite identical; GPU timer unchanged or better                                       |
| P2.2 (L) | **Material-family shader split** (K8): compile base PBR/legacy families lazily by `u_kind` group with shared chunks; keep default golden path byte-identical                                                                                            | `host/web/wl.js` shader assembly            | headed load/TTF: target load ≤ three+10 ms (from 54–58 vs 10–17), TTF ≤ 60; GL golden holds |
| P2.3 (M) | WebGPU host consumes same Extract/phases; keep parity matrix rows current                                                                                                                                                                               | `host/web/wl_wgpu.js`                       | `check-pins` native==webgpu golden; in-browser `w.golden()` probe                           |
| P2.4 (M) | Native Metal host consumes Extract (oracle parity)                                                                                                                                                                                                      | `native/main.m`                             | native golden match=YES                                                                     |

### Phase P3 — Desktop product (macOS native + Windows/Linux via wgpu shell)

Exit gate: `examples/28` and a ported shim game run standalone on macOS (native Metal) and at least one of Linux/Windows (wgpu); same wasm, same checksum, same goldens; a `wl-desktop` binary ships with winit input + audio (existing host audio protocol) + asset loading from disk.

| #        | Task                                                                                                                                                                                       | Files                                            | Verify                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| P3.1 (M) | Define desktop host contract: embed `wl.wasm` (wasmtime or wasm3, AOT cache), implement `RenderExtract` reader + GPU backend; window/input events → event ring; `Time` resource fixed-step | `crates/wl-desktop/` (Rust)                      | `cargo run --example 28` on macOS/Linux                                       |
| P3.2 (L) | wgpu backend parity: implement phases/shadow/uber-FS in WGSL or reuse the WGSL host shader sources; goldens compare to native on matching GPU                                              | `crates/wl-desktop/src/render/*`                 | golden hash equals native pin on the same machine/GPU family where applicable |
| P3.3 (M) | macOS: native Metal host elevated to a real app (window, input, audio, vsync, frame pacing) with the same Extract reader                                                                   | `native/main.m` + `native/app/`                  | 60 s soak, no stalls, checksum stable                                         |
| P3.4 (M) | Packaging: `wl-bundle` produce per-platform binaries; asset cooker (`scripts/cook-assets.mjs` → packed arenas, no runtime JSON for glTF)                                                   | `scripts/*`, `crates/wl-meta` optional           | run shipped binary on clean machine; load time measured                       |
| P3.5 (M) | Parallel scheduler (desktop): wasm threads or native worker pool calling exported system functions; deterministic merge; opt-in flag; web fallback unchanged                               | `kernel/ecs/executor.blood`, `crates/wl-desktop` | determinism checksum equal with 1 vs 4 threads                                |

### Phase P4 — Bevy benchmark suite and "faster than Bevy" proof

Exit gate: `bench/bevy/` harness comparing Bevy (latest release, `--release`, wgpu/Metal on macOS) and weblood on the same scenes/data; paired+drain protocol; honest report in `bench/BENCHMARKS.md` + `docs/BEVY_COMPARISON.md`.

| #        | Task                                                                                                                                                                                                                                           | Files                                                               | Verify                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| P4.1 (M) | Mirror scenes in both engines: transform propagation 100k, iterate 10k/100k/1M components, spawn/despawn churn, 100k instanced cubes (static), 10k dynamic cubes, 256 point lights, directional shadow scene, decode/post pass, startup+TTF    | `bench/bevy/` (Bevy crate + JS/Blood runner), `bench/bevy/scenes/*` | each side reports identical entity counts, draw calls, tris |
| P4.2 (M) | Runner: same machine, order-balanced blocks, `gl.finish()`/`device.poll()` + readback drain, CPU med/p95 (frame), GPU timestamp where available, RSS/heap, VRAM/wgpu memory, binary size, load/TTF; archive JSON `bench/results/*-bevy-*.json` | `bench/bevy/run.mjs`                                                | reproducible R≥5; table with protocol + GPU string          |
| P4.3 (S) | Regression gate script: rerun three suite (3 representative scenarios), campaign quick probes, games R=3 paired, bevy micro set                                                                                                                | `scripts/perf-gate.sh`                                              | fails on >10% regression vs stored baselines                |

### Phase P5 — three.js compat on ECS + closing the CPU losses

Exit gate: games-fps per-frame CPU ≤ three r160 (currently 1.24× slower) and cannon-fps stays par or better; all existing wins hold; K9 legacy lights closed if cheap; docs reconciled.

| #        | Task                                                                                                                                                                                        | Files                                                              | Verify                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| P5.1 (M) | ECS importer hot path replaces shim sync for shim games (P1.6 follow-through): engine gets `spawn_batch`/`set_batch_transforms` from change-detected ticks instead of per-object host calls | `games/three-compat/three.module.js`, `host/web/wl.js`             | games-fps R=3: CPU ≤ 3.4 ms med (ratio ≤ 1.0) or documented remaining blocker |
| P5.2 (M) | Legacy `u_ld` kinds light cap (K9) → 16/64 via kernel view layout change (ABI bump, checksum re-pin) or document why deferred                                                               | `kernel/scene/caps.blood`, `host/web/wl.js`, `host/web/wl_wgpu.js` | probe 8/64 lights on legacy kind; goldens hold (default off)                  |
| P5.3 (S) | Multi-light shadows / texture on games-fps if cheap; else leave documented approximations                                                                                                   | shim/host                                                          | A/B screenshots                                                               |
| P5.4 (S) | Docs audit: GAPS rows, STATUS, FEATURES, BENCHMARKS, ABI.md, README; append K-entries for anything deferred                                                                                 | docs                                                               | grep for stale numbers; commit docs separately                                |

### Phase P6 — Ecosystem hardening (optional, after P0–P5)

- P6.1 Audio mixing plugin (WebAudio + desktop), P6.2 physics adapter (interface for cannon-es/Rapier-like backends via ECS resources; no vendoring), P6.3 cooked scene format + serialization of ECS worlds (snapshot/restore), P6.4 WebXR opt-in, P6.5 editor/debug HUD (entity inspector over Extract, like a minimal Bevy inspector), P6.6 publish `packages/core` on npm with stable ABI shims.

---

## 6. Performance gates & targets (every phase reruns these)

Protocol rules (from the prior campaigns, binding):
- Paired+drain only: order-balanced blocks of 200 frames, R≥3 (R≥5 for final claims), `gl.finish()` + 1×1 `readPixels` per block, medians; never quote a sub-ms verdict from an undrained run; same machine/same page/GPU string recorded.
- Apples-to-apples: identical scenes/data, three side runs three's own setup/animate; Bevy side runs Bevy's own idiomatic code. No scenario tuned for us; if we add a capability Bevy lacks, say so.
- State the losses in the table (currently: games-fps CPU 1.24×, K8 load, K9 legacy lights).

| Gate                           | Target                                                                                                                                                                                                                                | Where measured                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Pins                           | `scripts/build-kernel.sh` 0 imports/≤64 KB (ABI bump allowed only with doc + re-pin); `check-pins.sh` 55/55; goldens unchanged unless intentionally re-pinned; `check-game-unmodified.sh` PASS                                        | every commit                                                         |
| three 25-scenario paired suite | no scenario worse than baseline; aggregate CPU median ratio ≤ current                                                                                                                                                                 | `bench/examples.html?proto=paired`                                   |
| Campaign                       | capacity ≥ 320,000 max N @60fps; dynamic 10k ≤ 0.3 ms / ≤ 0.16 MiB per frame; lights 256 GL; GPU ≤ baseline; VRAM ≤ baseline; heap ≤ baseline; payload ≤ 79 KB gzip                                                                   | `bench/campaign.html`, `bench/results/`                              |
| Games (shim)                   | games-fps CPU ≤ 3.4 ms (ratio ≤ 1.0 — **from 1.24×**) or documented blocker; cannon par; both GPU ≤ 0.65 / 0.35 ms; ≥600 frames 0 errors                                                                                              | `bench/game-frame.html` R≥3                                          |
| External cubes ramp            | weblood ≥ three-instanced within-run, ≥ 288k, runs ≥3 times                                                                                                                                                                           | `/tmp/webgl-engine-bench` `node tools/run.mjs --quick --tests cubes` |
| **Bevy suite (new)**           | For each mirrored scene: weblood CPU frame median ≤ Bevy's; GPU ≤ Bevy's where timestamp available; RSS+wasm heap ≤ Bevy RSS; binary+payload ≤ Bevy's; load/TTF ≤ Bevy's. Any scene lost → documented with reason, no scenario tuning | `bench/bevy/run.mjs`                                                 |
| Load/TTF (K8)                  | headed Chrome warm load ≤ three + 10 ms; TTF ≤ 60 ms (from 54–58 / 74–81)                                                                                                                                                             | `tools/run_load2.mjs` in bench clone                                 |
| Determinism                    | fixed-step checksum identical wasm vs native vs webgpu; ECS schedule deterministic with 1 thread and with N threads (desktop)                                                                                                         | `bench/hash.mjs`, `bench/replay-check.mjs`, new schedule test        |

---

## 7. Files likely to change / be created

New:
```
kernel/ecs/package.blood
kernel/ecs/world.blood            entity slots + generations + column storage
kernel/ecs/column.blood           typed SoA columns + sparse index
kernel/ecs/query.blood            query trait/iterator core (generated per query)
kernel/ecs/schedule.blood         static DAG + system table
kernel/ecs/commands.blood         deferred command buffer
kernel/ecs/resources.blood        typed resources
kernel/ecs/events.blood           double-buffered event rings
kernel/ecs/ticks.blood            change detection
kernel/ecs/hooks.blood            on_add/on_remove + observers
kernel/ecs/state.blood            states + run conditions
kernel/ecs/assets.blood           AssetId/Assets<T>
kernel/ecs/extract.blood          RenderExtract builder (drawlist packet)
kernel/ecs/phases.blood           render phase descriptors
kernel/ecs/app.blood              App/Plugin builder
kernel/ecs/components.toml        component/system/query manifest
kernel/ecs/gen/*.blood            generated (checked in; `--check` in CI)
scripts/gen_ecs.mjs               codegen + access-conflict checker
bench/bevy/                      Bevy comparison crate + runner + scenes
crates/wl-desktop/               wgpu+winit desktop shell embedding wl.wasm
examples/28-ecs-world/, 29-ecs-render/
docs/PLAN_BEVY_TRANSITION.md     (this plan — living copy), docs/BEVY_COMPARISON.md
```
Modified: `kernel/root.blood` (exports, version), `kernel/scene/caps.blood`,
`host/web/wl.js`, `host/web/wl_wgpu.js`, `native/main.m`, `games/three-compat/three.module.js`,
`bench/hash.mjs`, `bench/replay-check.mjs`, `bench/examples.js` (STATE_FLOATS copies),
`scripts/check-pins.sh`, `docs/{ABI,GAPS,STATUS,FEATURES,ARCHITECTURE,GOAL}.md`,
`bench/BENCHMARKS.md`, `README.md`, `scripts/pack-core.mjs`.

---

## 8. Risks & mitigations

| Risk                                                                                                          | Mitigation                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Blood expressiveness** (no generics/closures/traits with dynamic dispatch; `let` only; literal array sizes) | Codegen generates every typed query/bundle/schedule as plain functions over ids — avoids language gaps. Prototype P0.1–P0.3 first; if Blood fights the design, fall back to a fixed-width “component slot” runtime (ids not types) generated the same way.                                 |
| **64 KB kernel gate**                                                                                         | ECS core must be lean: P0 code budget ≤ +10 KB generated (total ≤ 73.5 KB) → raise gate explicitly with documented justification, or gate ECS behind `--features ecs` build; keep old kernel export list stable. Decide in P0.1 by measuring codegen output size; record decision in docs. |
| **Checksum/pin churn**                                                                                        | ABI 25 ECS state is appended after existing state region; old checksum region bytes must not move. Each ABI/state change follows the 7-step checklist in the skill; goldens must stay identical; default backend paths bit-identical (features behind flags).                              |
| **Parallel scheduling** nondeterminism / wasm threads unavailable on web                                      | Deterministic schedule order with single-thread default; desktop opt-in; checksum test 1 vs N threads; never expose threads on web.                                                                                                                                                        |
| **Load/TTF (K8)**                                                                                             | P2.2 material-family split; measure in headed Chrome only (headless timing is noisy); accept partial win; report honestly.                                                                                                                                                                 |
| **Desktop scope creep**                                                                                       | Two hosts is intentional: native Metal oracle (already exists) + one Rust wgpu shell (win/linux/mac dev). No platform-specific feature work beyond window/input/audio/vsync; no editor.                                                                                                    |
| **Bevy is faster in some scene**                                                                              | Publish the full table with wins AND losses; if a scene loses, list the measured bottleneck and leave it (no scenario tuning). Re-check whether a fix is a general engine improvement (allowed) or benchmark-specific (forbidden).                                                         |
| **Regressions during migration**                                                                              | Old path stays default until A/B proves identical goldens; `scripts/perf-gate.sh` reruns the key suites before every phase exit; pins green; shim games soak ≥600 frames.                                                                                                                  |
| **Sub-agent/context risk on L tasks**                                                                         | Each task is commit-sized with explicit files/commands; never start a phase without its exit gate command list; land verified slices only (skill rule).                                                                                                                                    |

---

## 9. Open questions (answer before P0 or early P0)

1. **Desktop embedding runtime**: wasmtime (fast AOT, bigger binary, great for dev) vs wasm3 (tiny, slower) — pick by P3.1 bench; if native Metal host can run the ECS directly in Obj-C/Blood→native (blood can target native? confirm toolchain) reconsider. **Draft:** wasmtime with AOT cache for release, wasm3 only if binary size matters.
2. **Kernel size gate**: is raising the 64 KB gate acceptable for the ECS build (e.g. ≤ 96 KB) or must ECS be a separate feature build? User decision before P0.7.
3. **Wasm threads in desktop**: allowed? If not, parallel executor = native host worker pool calling pure exported system functions (possible only if kernel exposes them individually) — check in P0.7.
4. **Bevy version/ecosystem pin** for the comparison (latest stable at execution time) and whether the Bevy side should use standard Material + `MeshUniform` instancing (default) — yes, idiomatic.
5. **Scope of shim games after migration**: ECS importer must keep 5 games working; do we accept dropping shim-only approximations in favour of ECS-native features once parity is proven? Keep until Parity matrix says otherwise.
6. **Desktop renderer**: is a WebGPU-based desktop window (wgpu) acceptable as "desktop", or must it also support macOS Metal native as the primary? Current plan: both, native Metal as oracle/primary on macOS.

---

## 10. Suggested execution order (first 12 commits)

1. `docs: add Bevy-transition plan` (this file is the living plan at `docs/PLAN_BEVY_TRANSITION.md`)
2. `kernel/ecs/components.toml` + `scripts/gen_ecs.mjs` skeleton emitting `comp_ids.blood` (P0.1)
3. `kernel/ecs/world.blood` slot/generation + `blood test` (P0.2)
4. columns + sparse index + tests (P0.2)
5. generated query `for_each` + `With/Without` + tests (P0.3)
6. commands buffer + `apply_deferred` + tests (P0.4)
7. resources + events + tests (P0.5)
8. schedule table + static order + conflict test (P0.6)
9. `wl_ecs_*` exports + ABI 25 constants in hosts + `docs/ABI.md` (P0.7) — pins
10. extract v1 + `examples/28-ecs-world` (P0.8–P0.9) — GL golden A/B
11. shim importer behind flag (P1.6 start) — games soak + goldens
12. begin P2.2 shader-family split (K8) — load bench
 
(After each commit: `--gates`: `blood test` if available else `./scripts/check-pins.sh`; `scripts/build-kernel.sh`; `scripts/check-game-unmodified.sh`; targeted benchmark for the touched subsystem; commit + push; update FEATURES/STATUS docs.)

---

## 11. Completion criteria for the overall transition

- [ ] An app can be written in the Bevy mental model: App/Plugin, spawn/despawn entities with generated components, query with `&`/`&mut`/`With`/`Without`, order systems in a schedule with resources/events/commands/change-detection, run systems in a fixed step, and render via Extract phases.
- [ ] Same kernel/wasm runs on WebGL2 (web), WebGPU (web), Metal (macOS desktop), wgpu (Windows/Linux desktop), with per-backend goldens green.
- [ ] `bench/BEVY_COMPARISON.md` shows the matched-suite table with wins and losses and states weblood is faster (or equal) on the agreed headline metrics: CPU frame time, GPU frame time, memory, load; three.js suite still at ≥ current wins and games-fps CPU at parity/better.
- [ ] Pins green, all 5 shim games unmodified & soak clean, 25-scenario suite and campaign intact, external cubes ramp intact, docs reconciled with no stale claims.
- [ ] Deferred items (bevy_ui/audio/physics/editor/reflection) are explicitly listed with reasons in docs/STATUS.md, not silently missing.

---

# Part II — Performance, platforms, multi-engine benchmarks, end-to-end testing (additions)

These sections extend Parts I: they are binding workstreams (W1–W4) that run **across** phases P0–P6
and add new phases P7 (scale/GPU-driven) and P8 (release hardening). They exist because “Bevy-like and
faster than Bevy/three.js, on every platform, proven end-to-end” needs explicit engineering budgets and
test machinery, not only a feature list.

Cross-reference: Part I §5 phases keep their names; new tasks are listed as W*/P7/P8 below. **Every
phase exit gate now also includes the W4 E2E smoke (headless browser + desktop where available) and
the W3 regression comparison.**

---

## 12. Performance program — how we out-engineer Bevy and three.js

### 12.1 Budgets (hard numbers, checked every phase exit)

| Budget | Budget value | Current baseline | Measured by |
|---|---|---|---|
| Fixed-step sim (10k entities, 1 system move + transform propagation) | ≤ 0.35 ms/frame CPU | new (not yet) | `bench/ecs.js` micro |
| ECS query iterate 100k (read 2 components, write 1) | ≤ 0.25 ms/frame | new | `bench/ecs.js` |
| Dynamic instancing 10k transforms | ≤ 0.3 ms, ≤ 0.16 MiB/frame | 0.3 ms / 0.16 MiB (at target) | `bench/campaign.html?only=be10` |
| Capacity | ≥ 320k instances @60 fps; stretch 500k | 320k | external cubes ramp |
| Frame CPU, games-fps | ≤ 3.4 ms (ratio ≤ 1.0 vs three r160) | 4.2 (1.24× slower) | `bench/game-frame.html` R≥3 |
| GPU frame, games-fps / cannon-fps | ≤ 0.64 ms / ≤ 0.35 ms (keep ratio ≤ 0.7×) | 0.64 / 0.35 | same, GPU timer |
| VRAM / heap | ≤ 0.25× / ≤ 0.75× of three on the same scenes | 0.23× / 0.74× | webgl-memory + performance.memory |
| Load / TTF headed Chrome | warm load ≤ three + 10 ms; TTF ≤ 60 ms | 54–58 vs 10–17; 74–81 | `tools/run_load2.mjs` |
| Binary size | kernel ≤ 96 KB (WASM, gzip ≤ 32 KB); JS host total ≤ 500 KB raw / ≤ 140 KB gzip | 63.5 KB kernel; 79 KB gzip payload | build script + gzip |
| Zero-allocation frame loop | 0 heap allocations per frame in steady state (wasm: 0 `blood_alloc` after init; JS: 0 arrays in `_sync`/`_bindMaterial`) | partly | Chrome heap timeline + allocation counters |
| Determinism | identical checksum across wasm/native/webgpu and 1 vs N threads | pinned | `bench/hash.mjs`, `bench/replay-check.mjs` |
| Bevy matched scenes (see §14) | weblood CPU median ≤ Bevy; GPU ≤ Bevy where timestamps exist; RSS+heap ≤ Bevy; binary ≤ Bevy's | TBD (P4) | `bench/bevy/run.mjs` |

### 12.2 Technique catalog (ranked by expected payoff; * = must-not-regress gate)

| # | Technique | Where it applies | Expected payoff | Phase | Verification |
|---|---|---|---|---|---|
| T1 * | Static codegen ECS (ids, queries, schedule, access sets) — no runtime TypeId/reflection | all platforms | removes runtime dispatch; 2–5× faster iterate vs dynamic ECS | P0–P1 | `bench/ecs.js` vs Bevy `iter` |
| T2 * | Fixed arenas + free-list + generation reuse; zero allocator calls in steady state | all | removes GC/free stalls; predictable frame times | P0 | allocation counter == 0; 24 h soak RSS flat |
| T3 * | One memory image: ECS columns ↔ extract ↔ GPU static texture-array store; `texSubImage3D` dirty bands | web+desktop | 0.3 ms/10k dynamic instancing; 0.16 MiB/frame | existing; keep | campaign dyn probes |
| T4 * | Instanced drawlist as the primary draw path (held in GPU memory; replay when unchanged) | WebGL2/WebGPU/Metal | 1–2 GL calls per material family; 4–10× lower draw-call CPU than three | existing; keep | 25-scenario suite |
| T5 | Build-time schedule DAG + access-set conflict proof; desktop parallel executor on disjoint columns (threads opt-in) | desktop first | 2–4× sim throughput on multi-system frames | P3.5 | determinism checksum 1 vs N threads; `bench/ecs.js` multi-system |
| T6 | SIMD (`wasm simd128`) for math/transform/query kernels (transform propagation, frustum test, batch packing); fallback scalar build | web (baseline in modern browsers) + desktop | 1.5–3× on packed math | P7.1 | wasm-opt simd vs scalar micro; Safari/Firefox feature detect |
| T7 | GPU-driven rendering (WebGPU + desktop): compute frustum/LOD culling writing indirect draw args + meshlet/cluster pipeline; WebGL2 falls back to CPU cull (already in kernel) | WebGPU, Metal, wgpu | 2–5× draw submission reduction at 100k+ | P7.2 | 100k cube + 1M tri scene: GPU timer, CPU median |
| T8 | Bindless texture/material arrays on WebGPU/desktop; WebGL2 keeps fixed unit map + caching | WebGPU/desktop | fewer binds; more materials per draw | P7.3 | material-switch microbench |
| T9 | `WEBGL_multi_draw` / `WEBGL_draw_instanced_base_vertex_base_instance` when available; otherwise batched indirect emulation | WebGL2 | fewer JS/GL calls | P7.4 | draw-call counter on suite |
| T10 | Material-family shader split + parallel compile (`KHR_parallel_shader_compile`) + pipeline cache (WebGPU `createRenderPipelineAsync`, Metal binary archive) | all | fixes load/TTF (K8): load 54→≤25 ms, TTF 74→≤60 ms | P2.2 | headed load bench |
| T11 | Clustered/forward+ lighting for 64–1024 lights; shadow atlas + cached shadow maps (autoUpdate=false already); instanced shadow pass | WebGL2+WebGPU+Metal | 256 lights at ~flat cost; fewer shadow passes | P7.5 | lights benchmark table |
| T12 | Cooked binary asset pipeline (mesh/geometry/anim/texture) + GPU-compressed textures (KTX2/Basis → BC/ETC/ASTC by platform) + range-request streaming; no runtime JSON parse in release | all | 5–20× faster asset load, smaller payload; lower VRAM | P3.4, P7.6 | load bench + payload size gzip |
| T13 | OffscreenCanvas + Worker render loop (web) with SharedArrayBuffer extract when cross-origin isolation is available; main thread only does input | web | no jank when main thread is busy; 1.2–1.8× frame pacing headroom in games | P7.7 | games soak under synthetic main-thread load |
| T14 | Software occlusion culling (rasterized occluder boxes at reduced res) + PVS/portal support + LOD system with hysteresis; culling earlier in the pipeline | all | 1.5–3× less GPU work in dense scenes | P7.8 | occlusion benchmark (city/interior scene) |
| T15 | Frame pacing: triple-buffer safety, vsync-aware scheduler, fixed-step interpolation/rollback snapshot ring | all | stable 60 Hz under drops; determinism preserved | P7.9 | frame-time p99 histogram |
| T16 | Host hot-path discipline: cached VAOs, uniform signatures, cached texture binds, zero `localStorage`/regex/Set churn in `_sync`; property-based lint in CI | web hosts | games-fps sync 0.35 → ≤ 0.15 ms | P5.1 | games R≥3 bench |
| T17 | Native Metal path on macOS (no wgpu layer); wgpu on Windows/Linux | desktop | 1–2 ms lower frame overhead vs wgpu-bound stacks at 60 Hz | P3.3 | matched native vs wgpu bench |
| T18 | Kernel AOT variant on desktop (if Blood native codegen exists → native binary; else wasmtime AOT with cached module + SIMD) | desktop | remove wasm startup + 1.5–2× math vs interpreter | P3.1 | load/startup + micro bench |

Rule: each technique is measured with the campaign protocol before/after; any technique that does not
beat its budget or regresses another gate is reverted (precedent: `wl_batch_euler`, `_syncWorld`
rewrite, `KHR_parallel_shader_compile`). Do not add a technique just because Bevy has an analogue.

### 12.3 Where we deliberately won't compete on features

Bevy has UI, audio, reflection, ECS ecosystem, editor-adjacent tooling and a large plugin community. We
match/beat its **runtime performance on matched scenes** and **web/desktop footprint**, and explicitly
list feature gaps in `docs/STATUS.md` (not hidden). Feature breadth is a P6/P9 roadmap question, not a
gate.

---

## 13. Platform support strategy (“all platforms”)

### 13.1 Support matrix (target end-state)

| Platform | Runtime | Renderer | Input | Status | Milestone |
|---|---|---|---|---|---|
| Web — Chrome/Edge/Firefox/Safari (desktop) | wasm + JS | **WebGL2 baseline**; WebGPU progressive (Chrome/Edge/Safari 26+) | pointer/keyboard/gamepad | shipped today | keep green; P7.7 workers |
| Web — mobile (iOS Safari, Android Chrome) | wasm + JS | WebGL2 (ES3) only; texture formats ETC2/ASTC; low memory tier | touch/pointer | new: tests + device presets | P7.10 |
| macOS desktop | wasm embedded (wasmtime) + native host | Metal (native oracle) + wgpu option | winit/AppKit | native oracle exists | P3.1–P3.3 |
| Windows 10/11 desktop | wasm embedded | wgpu → DX12 (default) / Vulkan | winit | new | P3.1–P3.4 |
| Linux desktop (X11/Wayland, Steam Deck) | wasm embedded | wgpu → Vulkan | winit | new | P3.1–P3.4 |
| Android / iOS native (optional, stretch) | wasm embedded via JNI/Swift glue, or wgpu winit mobile | wgpu → Vulkan / Metal | native touch | P8 stretch | P8.3 |
| Consoles (stretch, explicit non-goal until licensed) | — | — | — | excluded | — |
| Headless CI/bench | wasm + JS or native CLI | GL via SwiftShader/ANGLE or Metal | none | exists (native/main.m, browser probes) | keep green; CI §15 |

Limits per platform to encode in tests/profiles: WebGL2 = no compute shaders, no indirect draw, max
uniform vectors (ANGLE Metal 512 vec4 — already near the 256-light ceiling), no bindless; iOS Safari =
memory ceilings, aggressive tab eviction, `OffscreenCanvas` support is partial; Windows = DX12 vs Vulkan
driver variance; Linux = Wayland scaling. WebGPU availability is an enhancement, never required.

### 13.2 Platform workstream (W2)

| # | Task | Files | Verify |
|---|---|---|---|
| W2.1 (M) | Platform profile table checked into code (`host/web/wl_profiles.js`: web-desktop, web-mobile, native-metal, desktop-wgpu) with caps (max instances, max textures, texture format preference, max lights) chosen at init | new file + hosts | mobile profile runs 10k scene ≥30 fps in throttled emulation; desktop unchanged |
| W2.2 (M) | **Mobile web tier**: texture-format negotiation (ASTC/ETC2/BC), KTX2 upload path check, DPR clamp option, memory caps; Playwright WebKit + Android Chrome emulation tests | `host/web/wl.js`, tests | pixel-hash tolerance + soak on emulated mobile; no OOM in 500k-tri scene |
| W2.3 (M) | OffscreenCanvas/Worker loop (T13) with feature detect + main-thread fallback; input via SharedArrayBuffer/Atomics or postMessage | `host/web/wl_worker.js` | games run in worker, 600 frames 0 errors; fallback parity |
| W2.4 (L) | Windows/Linux wgpu desktop build + CI matrix (GitHub Actions ubuntu/windows/macos runners; GPU-less runners use llvmpipe/SwiftShader for smoke, self-hosted Mac for perf) | `crates/wl-desktop`, `.github/workflows/*` | `cargo test` + smoke binary in CI on 3 OSes |
| W2.5 (S) | Release packaging + signing config docs; versioned artifact names; install smoke on clean VM | `scripts/package.*`, docs | artifact runs and reports golden |
| W2.6 (M, stretch) | Native mobile shell (iOS Metal via Swift/Metal or wgpu metal; Android via wgpu Vulkan + NativeActivity) — optional P8.3 | `crates/wl-mobile/*` | smoke demo on emulator/device |

---

## 14. Multi-engine benchmark program

### 14.1 Suites (all use the same core rules: identical scenes/data, order-balanced blocks, drain, medians, GPU string recorded, JSON archived, losses printed)

| ID | Suite | Engines compared | Scenarios | Harness | Cadence |
|---|---|---|---|---|---|
| B1 | Official three.js paired suite (existing) | weblood vs three r160 | 25 scenarios | `bench/examples.html?proto=paired` (R rounds, 200-frame blocks) | every commit to hosts/kernel; full suite per phase |
| B2 | Campaign suite (existing) | weblood vs three | capacity ramp, dynamic instancing, lights 8/64/256, VRAM, heap, GPU, load/TTF, dispose loop, batch micro (be10/be100) | `bench/campaign.html`, `tools/run_load2.mjs`, external `webgl-engine-bench` | phase exit + quick probes per commit |
| B3 | Games suite (existing) | weblood vs three (5 unmodified games) | games-fps, cannon-fps, turbo-tour, catapult-blade, sunny-meadow: CPU/GPU med+p95, calls, tris, heap, VRAM, load, soak frames | `bench/game-frame.html` + `bench/games.html` protocol | each shim/host change; phase exit |
| B4 | **Bevy matched suite (new)** | weblood vs Bevy (latest stable, `--release`) on macOS Metal (and Windows/Linux wgpu where available) | see list below | `bench/bevy/run.mjs` + `bench/bevy/` crate | P4, then phase exit |
| B5 | **Cross-engine OSS suite (new)** | weblood vs three.js vs Babylon.js vs PlayCanvas (all local copies, pinned versions) | cubes ramp (max N @60fps), dynamic instancing 10k, many lights 256, shadow scene, textured grid, post bloom, glTF helmet, payload+heap+VRAM+load | `bench/oss/` unified runner; adapters per engine | per phase; release |
| B6 | **ECS/engine micro suite (new)** | weblood ECS vs Bevy ECS vs plain JS arrays (reference ceiling) | iterate 10k/100k/1M, spawn/despawn churn, query filters + change detection, schedule 8 systems, transform propagation 100k, event ring, command buffer flush | `bench/ecs.js` + `bench/bevy/ecs_micro` | every ECS phase |
| B7 | Stress/soak & leak | weblood (all platforms) | 30 min + 24 h soak (keys: flat RSS/wasm heap, flat VRAM, stable p99 frame time, checksum over 60 Hz steps), context loss/restore, resize/DPR churn, tab background | `bench/soak.mjs`, CI nightly | nightly |
| B8 | Release artifact bench | weblood artifacts vs published engine bundles | kernel gzip, JS gzip, wasm+JS load, cold start; desktop binary size + startup | `bench/size.mjs` | each release |

### 14.2 Bevy matched scenario list (B4) — precise, fair, both sides idiomatic

| Scenario | What runs | weblood side | Bevy side | Headline metric |
|---|---|---|---|---|
| `iter_100k`, `iter_1m` | 100k/1M entities with Pos+Vel, one system adds Vel*dt | ECS query `for_each` | `Query<(&mut Pos, &Vel)>` + `par_iter`/single | CPU/frame |
| `transform_100k` | parent→child hierarchy 100k nodes; rotate root each frame | ECS GlobalTransform system | Bevy `Transform` propagation | CPU/frame |
| `spawn_churn` | spawn 1k + despawn 1k per frame, 60 frames | commands buffer + apply | `Commands` | CPU/frame |
| `instanced_static_100k` | 100k instanced cubes, 1 draw, static | drawlist (1 instanced command) | `Mesh3d` + `InstancedMesh`/custom | CPU+GPU |
| `instanced_dynamic_10k` | 10k cubes, transforms rewritten per frame | `setBatchTransforms`/ECS ticks → static store | per-entity transform → `MeshUniform` upload | CPU+GPU, MiB/frame |
| `lights_256` | 256 point lights, PBR spheres | GL standard (u_pointPos[256]) | Bevy clustered forward | CPU+GPU |
| `shadow_dir` | 200 objs + directional shadow 2048² | shadow pass | Bevy shadow | CPU+GPU |
| `post_bloom` | HDR bloom chain | `renderBloom` | bevy post-process | GPU |
| `gltf_world` | 24k-tri world + physics-like loop (Octree-equivalent JS/cannon-es?) | extract+phase render | Bevy glTF scene | load+CPU+GPU |
| `startup_load` | cold process/page start → first frame | wasm+JS | Bevy binary startup | ms, MB |

Fairness rules: same GPU & machine, Bevy release profile, Bevy runs idiomatic bevy code (no hand-rolled
instancing tricks on the Bevy side, no scenario tuned for weblood), same resolution/clear/tonemapping,
same entity counts verified (query counts printed), order-balanced R≥5, drain with `gl.finish()` +
readback (Bevy: `gpu_context.poll`/timestamp readback), publish per-scenario table with ratio and
explicit win/loss column. If Bevy lacks a comparable API, record “n/a” and say why.

### 14.3 Unified harness design (new under `bench/`)

`bench/matrix/`:
- `scenario.js` — scenario registry: `{id, title, engine: 'weblood'|'three'|'bevy'|'babylon'|'playcanvas'|'js', setup(), frame(), verify()}`; scenarios shared where engines allow (B1/B2/B3 adapters stay as-is; B5/B6 written in this schema).
- `runner.mjs` — launches per-engine pages/binaries (separate top-level navigations for web engines like the game protocol — no two-GL-context pages), 200-frame blocks after warmup, order-balanced rounds, drain, collects `{cpuMs[], gpuMs[], calls, tris, heapMB, vramMB, loadMs, ttfMs, gpuString, fps?}`, writes `bench/results/YYYY-MM-DD-<suite>-<engine>-<scenario>.json`.
- `stats.mjs` — median, p95, trimmed mean, Mann-Whitney/U to flag non-significance when deltas are within noise, ratio vs baseline, pass/fail vs budgets (§12.1).
- `report.mjs` — generates `bench/BENCHMARKS.md` tables (sortable, terminal-friendly) and a machine-readable `bench/results/summary.json`; CI compares against `bench/baselines/*.json` and fails on >10% regression.
- `adapters/`: `three`, `bevy` (spawns the Rust bench binary, parses its JSON + Metal/wgpu timing), `babylon`, `playcanvas`, `js`.
- `scripts/perf-gate.sh` — runs quick subset (B1 3 scenarios, B2 be10, B3 R=3 one game, B6 4 micros) under 10 min for commit hooks/CI PR; full suites nightly.

### 14.4 Perf workstream (W3) tasks

| # | Task | Files | Verify |
|---|---|---|---|
| W3.1 (S) | `bench/matrix/stats.mjs` + JSON schema + baseline store | new | unit tests on synthetic samples (median/p95/noise flag) |
| W3.2 (M) | Unified runner for web engines (three, babylon, playcanvas) + adapters; port 2 scenarios from B1 to validate parity | `bench/matrix/*` | runner numbers match `bench/examples.html` within noise |
| W3.3 (M) | Bevy bench crate: scenes `iter_100k`, `transform_100k`, `instanced_dynamic_10k`, `lights_256`, `shadow_dir`, `startup_load` first | `bench/bevy/` | Bevy side reports entity count + frame ms; runs on macOS |
| W3.4 (M) | weblood side ECS micro runner + B6 scenarios | `bench/ecs.js`, `bench/matrix/adapters/weblood.js` | numbers + budgets table |
| W3.5 (S) | Report generator + `bench/results/summary.json` + CI regression gate | `bench/matrix/report.mjs`, `.github/workflows/perf.yml` | a synthetic regression fails the gate |
| W3.6 (M) | B5 cross-engine full scenario set + B7 soak harness + B8 size bench | `bench/oss/*`, `bench/soak.mjs`, `bench/size.mjs` | nightly job produces tables; soak 30 min flat memory |
| W3.7 (S) | Docs: `docs/BENCHMARK_AUDIT.md` / `bench/BENCHMARKS.md` sections for each suite; method + GPU string + honest losses | docs | stale-number grep clean |

---

## 15. End-to-end testing program (W4)

### 15.1 Test pyramid & layers

| Layer | What | Tooling / command | Gate |
|---|---|---|---|
| L0 Kernel unit tests | pure Blood functions: ECS world/columns/queries/commands/schedule/events/ticks, math, pool, gltf parser | `blood test` (55 → target 150+ tests) | every commit |
| L1 Determinism & replay | fixed-step checksum wasm==native==webgpu; replay from seed; 1 vs N thread schedule checksum (desktop) | `bench/hash.mjs`, `bench/replay-check.mjs`, `scripts/check-pins.sh` | every commit |
| L2 ABI contract tests | every export: signature, version bits, buffer bounds, null/edge inputs; host-side conformance harness calling every export in order; kernel never traps on malformed slices | new `tests/abi/` (JS harness + Blood test entry) | every ABI change |
| L3 Generated-code tests | codegen snapshot tests (`gen_ecs.mjs --check`), conflict-detector negative tests, query/bundle compile checks | `node scripts/gen_ecs.mjs --check`, `blood test` | every manifest change |
| L4 Host integration (headless browser) | feature probes per capability (materials/textures/lights/shadows/post/geo/gltf/anim/pick/overlay/background/helpers) — existing `__demo` probes; pixel reads/two-color textures; `__threeCompat.errors == []`, `gaps == []`, GL `getError()==0` | CDP Playwright probes (`bench/examples.html`, `examples/*`) | phase exit |
| L5 Visual goldens | per-backend framebuffer hashes: GL `0xd6939835f4fba2ab`, native/WGSL `0x92cd3d0bb5ac71bd`; ECS path A/B identical; new scene goldens with tolerance for cross-GPU (perceptual SSIM ≥ 0.99 or exact hash per backend) | `bench/hash.mjs`, `bench/goldens.tsv`, screenshot diff tool `scripts/imgdiff.mjs` | every shader/render change |
| L6 Unmodified game soak | 5 shim games: fresh tab, `/sw-helper.html`, ≥600 frames, 0 console errors, 0 `__threeCompat.errors`, 0 gaps, GL error 0, screenshot + `__threeCompat.cam` A/B vs HEAD, manifests PASS | `bench/game-frame.html`, `scripts/check-game-unmodified.sh` | every shim/host change; nightly long soak |
| L7 Cross-browser | Chrome (primary), Firefox, WebKit/Safari (Playwright), Android Chrome + iOS WebKit emulation: L4 probes + B1 quick + one game each; WebGPU tests skipped where unsupported | `.github/workflows/browser.yml`, Playwright projects | PR + nightly |
| L8 Cross-platform desktop | macOS native Metal app + wgpu Windows/Linux binaries: startup, 300-frame smoke, input injection, resize, audio device mock, checksum, golden; packaging run on clean VM | `cargo test`, `scripts/e2e-desktop.sh` in CI matrix | PR for `crates/`, nightly full |
| L9 Asset pipeline E2E | cook glTF→packed arena→load→render→golden; texture compression per platform; malformed asset fuzz (no crash, clear error) | `scripts/cook-assets.mjs` + tests | per asset change |
| L10 Performance E2E | B1/B2/B3/B4/B6 quick gate per PR; nightly full; budgets §12.1 enforced; regression >10% fails | `scripts/perf-gate.sh`, `bench/matrix/report.mjs` | PR + nightly |
| L11 Robustness | context loss/restore (`WEBGL_lose_context`), resize/DPR 1→2→1, tab hidden/visible, two engines one page limit, SW update, offline load, 24 h soak (flat RSS/heap/VRAM), fuzz command/event/asset inputs | `bench/robustness.mjs`, CI nightly | nightly |
| L12 Release E2E | from clean checkout: build kernel → pins → full suites → package artifacts → run packaged desktop app + serve web build → smoke all play pages → sign-off checklist auto-generated | `scripts/release-e2e.sh` | every release |

### 15.2 E2E mechanics

- **Fake clock / determinism in hosts**: tests drive `wl_step` with a fixed dt and compare checksums after N steps; browser tests never assert on fps (rAF throttling), only on frames advanced + CPU/GPU medians.
- **Probe contract**: every demo exposes `window.__demo = {frames, err, info, cam?}`; every play page exposes `__threeCompat` (`frames/errors/gaps/stats/cam`); the E2E runner asserts on these, never on screenshots alone (screenshot attached to failure artifacts).
- **Artifacts on failure**: screenshot PNG, console log, `__demo`/`__threeCompat` JSON, last 200 frame timings, GL error, GPU string → `test-artifacts/<run>/`. CI uploads on failure.
- **Pixel assertions**: use unambiguous two-color textures/data images (existing rule), not mostly-white fixtures; post-effects use histograms of distinct hues.
- **Test data**: small fixtures under `examples/06-geometries/`, glTF helmet/world, generated scenes for ECS (no external downloads; offline test run possible).
- **Browser matrix automation**: Playwright projects `chromium`, `firefox`, `webkit`, plus emulated devices (`iPhone 15`, `Pixel 8`) for L7; headless for logic, headed Chrome for load/TTF timing (headless timing is noisy — existing rule).
- **CI layout**: `.github/workflows/ci.yml` (L0–L3, fast), `browser.yml` (L4–L7 on ubuntu + macos runners), `desktop.yml` (L8 matrix macos/windows/ubuntu), `perf.yml` (nightly full suites + report), `soak.yml` (nightly 30 min, weekly 24 h), `release.yml` (L12 on tag). Self-hosted macOS runner for perf (GPU timing needs real Metal). Local equivalents: `scripts/e2e.sh --fast|--full`, `scripts/perf-gate.sh`, `scripts/release-e2e.sh`.
- **Flake policy**: perf and browser probes are timed-stable by protocol (medians, R≥3, drain); any retried test records retry count; a test that needs >1 retry is marked flaky and quarantined with an issue (never silently green).

### 15.3 E2E workstream tasks

| # | Task | Files | Verify |
|---|---|---|---|
| W4.1 (S) | ABI contract harness: enumerate exports from `scripts/wasm-names.cjs` allow-list, call each with valid/edge inputs on a fresh engine, assert no trap and documented return | `tests/abi/*.mjs` | all exports covered; new export fails until added |
| W4.2 (M) | Playwright browser matrix for existing probes: L4 prompt suite + L6 game soak + L7 firefox/webkit/mobile emulation; shared `scripts/e2e-browser.mjs` | `tests/e2e/*`, workflows | green on chromium; firefox/webkit known-gap list explicit |
| W4.3 (S) | Golden screenshot diff tool (`scripts/imgdiff.mjs`, SSIM + per-pixel hash) and stored baseline screenshots per backend/scene | `bench/baselines/img/*` | A/B identical scene passes; injected 1% pixel change fails |
| W4.4 (M) | Desktop E2E script + CI matrix; packed-artifact smoke (launch binary, run 300 frames, emit checksum+golden) | `scripts/e2e-desktop.sh`, workflows | passes on 3 OSes with software GPU on linux runner |
| W4.5 (M) | Robustness suite L11 (context loss/restore, resize/DPR, hidden tab, offline SW, 30 min soak) | `bench/robustness.mjs`, `bench/soak.mjs` | all green; leak flatness numbers recorded |
| W4.6 (S) | `scripts/release-e2e.sh` + generated release sign-off report (all gates + suite summaries + artifact hashes) | `scripts/release-e2e.sh` | dry-run on HEAD produces report and exits 0 only when all gates pass |
| W4.7 (S) | Fuzz/malformed-input tests for loaders, command buffer, event ring, query/entity handles (out-of-range/generation mismatch → deterministic error, no trap) | `tests/fuzz/*` | 1000 random cases per input, 0 traps |

---

## 16. Updated roadmap (sequencing with workstreams)

| Phase | Part I scope | W1 perf | W2 platforms | W3 benchmarks | W4 E2E |
|---|---|---|---|---|---|
| P0 (core ECS + Extract) | §5 P0.1–P0.9 | T1–T3 budgets; `bench/ecs.js` micro | profile file W2.1 start | W3.1 – W3.2 (stats+runner skeleton) | L0–L3 + W4.1 ABI harness; L4/L6 keep green |
| P1 (ergonomics + importer) | §5 P1.1–P1.7 | ECS micro meets §12.1 budgets; games importer hot path prep | mobile profile W2.1 done | W3.4 ECS micro runner | W4.2 browser matrix (chromium first); L5 ECS A/B |
| P2 (phases + K8 + GPU backends) | §5 P2.1–P2.4 | T10 shader split → load/TTF targets | W2.3 OffscreenCanvas/Worker | B1/B2/B3 regression gate per PR | W4.3 image diff; L5 goldens per backend |
| P3 (desktop hosts + packaging) | §5 P3.1–P3.5 | T17/T18 native vs wgpu; T5 parallel executor | W2.4–W2.5 desktop CI/package | B8 size bench; B4 Bevy crate start | W4.4 desktop E2E; L8 |
| P4 (Bevy comparison) | §5 P4.1–P4.3 | T6/T11/T14 selected by measured gaps from P4.1 | — | **W3.3/W3.5/W3.6 full B4/B5/B6/B7/B8 + report + CI perf gate** | L10 perf gate; L11 nightly soak |
| P5 (three compat on ECS + CPU parity) | §5 P5.1–P5.4 | T16 host discipline; games CPU ≤1.0× | mobile web W2.2 | B3 games suite extended to all 5 | L6 all games full soak; W4.5 robustness |
| P7 (scale / GPU-driven, new) | — | T6 SIMD, T7 GPU-driven compute culling, T8 bindless, T9 multi-draw, T11 clustered lights, T14 occlusion/LOD, T15 pacing | W2.4 stretch (Windows/Linux features), W2.6 stretch mobile native | B5 full cross-engine; B7 24 h soak | W4.7 fuzz; cross-browser full |
| P8 (release hardening, new) | — | T12 cooked assets/streaming finish; final budgets review | W2.5 signed packages all OS; mobile native stretch | B8 + final report refresh | W4.6 release E2E; all gates in one run |

Dependency rule: P7 performance techniques land only after the matching benchmark exists (B4/B5/B6) so
each proves its budget; P8 release E2E only after W4.1–W4.6 exist.

---

## 17. Additional risks & open questions (Part II)

| Risk | Mitigation |
|---|---|
| SIMD unsupported/immature in Blood toolchain (T6) | P7.1 spike: verify `wasm simd128` emission (blood flags/wasm-opt); if unavailable, use `wasm-opt --enable-simd` post-pass on linear math functions or drop T6 and record |
| GPU-driven (T7) only on WebGPU/desktop → feature divergence | WebGL2 path = CPU cull (existing vector culler) + instanced draws; parity matrix marks backend-specific features; no gameplay depends on compute |
| Cross-engine benchmark fairness (B5/B6) | identical scene code where possible (shared scenario descriptors), same resolutions/timing, idiomatic Bevy/Babylon/PlayCanvas adapters, publish loss rows, fail CI only on regressions vs our baseline, never on “we lost to X” |
| CI cost / GPU runners | software GPU for smoke; self-hosted Apple Silicon runner for perf; nightly full, PR quick gate <10 min; perf gate tolerates 10% noise |
| Mobile web memory/context limits | W2.1 profiles, DPR clamp, texture compression, KTX2 lower tiers, explicit low-memory tests; iOS/Android emulation in L7 |
| E2E flake | probe contracts + medians + retries recorded; quarantine policy in §15.2 |
| Scope explosion (W2 native mobile, P7 GPU-driven) | they are explicit stretch/P7 items; P0–P5 and P8 web+desktop+native are the committed path; mobile native only after desktop wgpu is stable |
| wasm threads (desktop) + SharedArrayBuffer (web) availability | T5/T13 opt-in with feature detect; single-thread is always the reference path; determinism tests cover both |

Open questions to decide before their phase:

1. Desktop embedding runtime: wasmtime vs wasm3 (P3.1 bench) — default wasmtime AOT.
2. Whether Blood can compile native (T18) — provider/toolchain check in P3.0 spike.
3. Kernel size gate for ECS build: raise 64 KB → ≤96 KB vs feature build flag (P0.1 measurement).
4. Whether wasm threads are allowed on desktop builds (T5) or worker-pool-in-host only.
5. B5 engine pins: Babylon.js and PlayCanvas versions to freeze; how many scenarios in the cross-engine set (proposal: 8).
6. Whether P7 GPU-driven WebGPU path is a release gate or experimental (proposal: experimental until it beats the CPU-cull path by ≥1.5× GPU on 100k+ scenes on two GPU vendors).
7. Mobile web browser floor: minimum iOS Safari / Android Chrome versions (proposal: iOS 16+, Chrome 110+).

---

## 18. Master exit checklist (superset of §11)

- [ ] P0–P5 exit gates met; P7/P8 tasks landed or explicitly deferred in docs/STATUS.md with reasons.
- [ ] All §12.1 budgets met or documented losses; `scripts/perf-gate.sh` green; nightly suites green.
- [ ] B1–B8 all exist, run in CI, results archived, report generated; Bevy comparison includes wins and losses and at least states parity-or-better on the agreed headline metrics.
- [ ] Platform matrix §13.1 verified: WebGL2 desktop browsers, mobile web tier, macOS native + wgpu, Windows, Linux; stretch items marked.
- [ ] E2E layers L0–L12 implemented and runnable via `scripts/e2e.sh --fast|--full` and `scripts/release-e2e.sh`; release report generated from a clean checkout.
- [ ] Pins green (kernel size gate documented, checksum, goldens, 55+→150+ tests, manifests PASS) and the 5 shim games soak clean on the final build.
- [ ] Docs reconciled: README, GOAL, STATUS, FEATURES, GAPS, ABI, ARCHITECTURE, BENCHMARKS, BENCHMARK_AUDIT, BEVY_COMPARISON, BEVY_TRANSITION; no stale numbers; deferred items listed, not hidden.

---

# Part III — Dual authoring paths: (A) Blood-native weblood games, (B) three.js → weblood conversion

The engine must be usable two ways, both first-class and both gated:

- **Path A — Blood-native:** a developer writes a new game in Blood with the weblood ECS/App/Schedule
  API (Bevy mental model), targets web (WebGL2/WebGPU) and desktop, keeps full determinism and the
  performance budgets of §12.
- **Path B — three.js conversion:** a developer brings an existing three.js codebase and gets it running
  on weblood. Three conversion levels, honest about what is automatic and what is manual:
  - **B0 runtime compat (exists today, productize):** unmodified three.js page/project runs through
    `@weblood/three-compat` (service-worker import swap or bundler alias) on the weblood engine.
  - **B1 ECS-native JS/TS (new):** the three.js scene graph/materials/loaders are converted to weblood's
    ECS via an AST codemod + JS/TS SDK while keeping the developer's JS gameplay logic.
  - **B2 Blood-native (new, assisted):** the converter emits a weblood Blood project scaffold (components,
    systems, schedule, assets, custom passes) plus a conversion report; anything non-convertible is
    flagged with file:line and a manual task, never silently dropped.

Both paths share the same engine internals (ECS → Extract → GPU phases), the same platforms (§13), the
same benchmarks (§14) and the same E2E layers (§15). A game produced by either path must be provable by
the same harness: 600-frame soak, 0 console/GL errors, golden parity, paired benchmark vs three.js.

---

## 19. Path A — Blood-native authoring (workstream W5)

### 19.1 Developer surface (what a Blood game author writes)

```blood
// main.blood — a weblood-native game (Bevy mental model, Blood syntax)
needs { weblood.ecs.app, weblood.ecs.query, weblood.ecs.schedule, weblood.render.components }

fn move_agents(dt: f32) { for_each(&mut Position, &Velocity) { p.x += v.x * dt; p.y += v.y * dt } }

fn main() {
  App.new()
    .add_plugin(Core::new())            // Time, Input, Window, Assets, default sets
    .add_system(FixedUpdate, move_agents)
    .add_system(Update, camera_follow)  // camera: Transform + Camera3d components
    .add_plugin(MyGame::new())
    .run()                               // host drives: wl_step (60 Hz) → Extract → GPU phases
}
```

Authoring surface is exactly the Part I P0/P1 list: `App`, `Plugin`, `World` (spawn/despawn bundles),
generated components (from `kernel/ecs/components.toml` or the project's own `game_components.toml`),
queries (`&T`, `&mut T`, `With<T>`, `Without<T>`, `Added/Changed`), `Schedule` sets
(`First/FixedUpdate/Update/PostUpdate/Extract`) with `.before/.after`, `Res<T>`, `EventWriter/Reader`,
`Commands` (deferred spawn/insert), states + run conditions, `AssetId` handles, and render components
(`Mesh3d`, `Material3d`, `Camera3d`, `Light3d`, `Shadow3d`, `Batch3d`, `Line3d`, `Sky3d`, `PostChain3d`)
that Extract converts to drawlist commands/phases (no manual drawlist code in gameplay).

Project layout produced by the CLI (Blood workspace member + web/desktop packaging):

```
mygame/
  game_components.toml        # components, resources, events, systems, access sets (single manifest)
  src/main.blood              # app + systems
  src/plugins/*.blood         # optional Blood plugin packages
  assets/                     # source assets (glTF, png, ogg) → cooked on build
  weblood.toml                # targets (web, desktop), profiles, budgets
```

### 19.2 Tooling (CLI, all JS/Node — no new ecosystem to install)

| Command | What it does | Phase |
|---|---|---|
| `weblood new <name> [--template blank|3d|fps|platformer]` | scaffolds project above; copies working template from `templates/` | W5.1 |
| `node scripts/gen_ecs.mjs --project <dir>` | runs component/query/schedule codegen for the project manifest (also on every build) | P0.1/W5.1 |
| `weblood dev` | builds kernel with the project package, caches wasm, serves static site on local port, rebuilds on manifest/source change; opens the game page with the profile picker (web-desktop/web-mobile) | W5.2 |
| `weblood build [--target web|desktop]` | compiles kernel + host bundle; cooks assets (`scripts/cook-assets.mjs` → packed arenas, texture compression per profile); emits size report vs §12.1 budgets | W5.2/P3.4 |
| `weblood test` | `blood test` for the project + headless E2E probe (L4/L5: frames, errors, screenshot, checksum) | W5.3 |
| `weblood run --desktop` | launches the wgpu/native host with the built kernel | W5.3 (P3) |
| `weblood inspect` | opens the Inspector HUD overlay (entity/component/resource viewer over Extract, frame timings, GPU timer, drawlist inspect, schedule timings) | W5.4 |
| `weblood bench [--vs three] [--vs bevy]` | runs B3/B4/B6 for the project's scenes and prints the table | W5.5 (with W3) |

### 19.3 Developer experience details the plan commits to

- **Compile errors with context:** `blood check` errors print file:line in project Blood sources; codegen errors print the manifest path + component/system name. Any gap that needs a host feature fails at codegen/build (not at runtime with a black screen).
- **Prefabs/bundles:** manifest supports `[[prefab]]` name → default component values (e.g. `Player`, `Crate`, `Light`) used from Blood (`spawn_prefab(Player, x, y, z)`), so gameplay does not repeat 8-component bundles; prefabs export to the JS side too so tools/tests can spawn them.
- **Deterministic replay for free:** every project gets a replay file (`seed + input events`) and a checksum test; `weblood test` runs 600 fixed steps twice and compares the checksum.
- **Templates are the docs:** `--template 3d` is a small playable ECS scene (moving instanced crowd + orbit camera + one light/shadow) that doubles as the Path A example; `--template fps` (capsule/world collision analog without physics engine) and `--template platformer` exercise 2D-ish sprites/lines overlays.
- **Escape hatches:** a Blood system can call host services (audio/loaders via `AssetId` handles; raw GL hook only through explicit `Extract` custom passes — not inside gameplay systems) and can use `CustomPass3d` for post shaders; all other rendering goes through components.
- **Optional TS/JS SDK (`@weblood/engine`) shares the same ECS via kernel exports** (Level B1 API): JS can be used for gameplay logic where a developer refuses Blood; components/resources declared in the same manifest with generated TS types. Not a separate engine — same world, same Extract; performance-critical systems are expected in Blood and the SDK documents which calls are cheap vs host-bridge (a `perf-lint` test flags per-frame host calls over budget).

### 19.4 W5 tasks

| # | Task | Files | Verify |
|---|---|---|---|
| W5.1 (M) | CLI skeleton `tools/weblood-cli.mjs` + templates (blank/3d) + `weblood new/build/dev/test` wired to existing scripts; project manifest extends codegen (project-local components/systems) | `tools/weblood-cli.mjs`, `templates/`, `scripts/gen_ecs.mjs` | `weblood new demo && weblood build --target web` produces runnable page; E2E probe green |
| W5.2 (M) | `weblood dev` rebuild/watch + asset cook pipeline hook + profile picker; `weblood build --target desktop` wired after P3 | CLI + `scripts/cook-assets.mjs` | edit → save → rebuild < 3 s for template; cooked load faster than JSON path |
| W5.3 (M) | Templates `3d`, `fps`, `platformer` with gameplay systems (queries, commands, events, state), prefabs, replay+checksum test; `weblood test` runs them | `templates/*`, `examples/30-blood-game-*` | each template: ≥600 frames 0 errors; 2× fixed-step checksum equal; web+desktop |
| W5.4 (M) | Inspector HUD over Extract (entity/component/resource tables, schedule timings, drawlist/phases, GPU timer + CPU frame split, pause/step) | `host/web/inspector.js` (+ desktop overlay later) | inspector works on templates; no effect on frame CPU when closed |
| W5.5 (S) | `weblood bench --vs three|bevy` wrapper over W3 runner; per-project scene config | CLI + `bench/matrix` | produces a table for template `3d` vs three/Bevy |
| W5.6 (M) | Optional `@weblood/engine` TS/JS SDK: generated TS types from manifest, thin wrappers over `wl_ecs_*`/`wl_world_*` exports, prefab spawn, asset handles; example `examples/31-js-ecs-sdk` | `packages/engine/`, `examples/31-*` | JS system runs in same schedule as Blood system; parity test |

---

## 20. Path B — three.js → weblood conversion (workstream W6)

### 20.1 Three supported conversion levels (each shipped, each tested)

| Level | Input | What the developer does | Output | Status after phase |
|---|---|---|---|---|
| **B0 runtime compat** | unmodified three.js page/script (r160 ESM, legacy r122 demo, vendored builds) | drop folder in, run `weblood-three <dir>` or use the play-page wrapper; no code edits | game runs on weblood through `three-compat` shim (SW import swap or bundler alias) | exists as shim; productize as package + CLI + scanner + parity harness (W6.1) |
| **B1 ECS-native JS/TS** | three.js project (npm project or HTML with modules) | run `weblood convert --mode native-js <dir>`; review report; fix flagged items | JS/TS project on `@weblood/engine`: Scene→hierarchy components, Mesh/Material/Light/Camera→components, loops→systems; three addons mapped where possible | new (W6.2/W6.3) |
| **B2 Blood-native** | same, with `--mode blood` | run converter; reviewer passes manual list; finished project builds with `weblood build` | Blood ECS project scaffold (`game_components.toml`, systems from animation loop, materials/shaders/passes translated or flagged) + report | new (W6.2/W6.3) |

Honesty rule: **B0 is the guaranteed path for arbitrary unmodified three.js games** (already proven on
5 games). B1/B2 are assistive and partial — the converter emits a report with every non-converted site
(`file:line`, reason, suggested manual task, estimated effort S/M/L). We never claim “any three.js app
converts to Blood automatically”; the goal is maximizing the auto-converted fraction over the fixture
corpus and making the remaining manual work obvious.

### 20.2 Converter architecture (`tools/convert/`)

```
tools/convert/
  scan.mjs        # static analysis: detect three version/build, imports (bare/relative/CDN),
                  #   API surface usage (Scene/Mesh/Geometry/Material/Light/Camera/Renderer/Loaders/
                  #   Controls/PostProcessors/ShaderMaterial/onBeforeCompile/Points/Sprites/Audio/
                  #   InstancedMesh/SkinnedMesh/MorphTargets), addons list, SW/CSP presence,
                  #   raw WebGL / custom render targets; output compat-report.json + score
  rewrite.mjs     # Level B0/B1: import-map/CDN rewrite to local pinned three or @weblood/three-compat,
                  #   bundler alias (vite plugin), SW/CSP neutralization at serve time (never edits snapshot)
  codemod.mjs     # Level B1/B2: AST transforms (acorn/jscodeshift-style JS visitor)
  shaders.mjs     # ShaderMaterial GLSL → weblood material params or custom FS hook translation;
                  #   uniform type map, texture2D overload removal, varying→in/out, precision/defines
  addons.mjs      # known-addon mapping table + manual fallbacks (see 20.3)
  emit-blood.mjs  # Level B2: emit Blood scaffold files + game_components.toml + comments for manual items
  report.mjs      # human + JSON report: auto/manual counts, per-API support, estimated effort
  verify.mjs      # generated parity harness: original three page vs converted page, R≥3 paired bench,
                  #   screenshot SSIM, 600-frame soak, errors/gaps diff
```

AST codemod rule set (Level B1/B2, deterministic, no LLM needed):

| three.js pattern | B1 (JS/TS ECS) | B2 (Blood scaffold) |
|---|---|---|
| `new THREE.Scene()` / `scene.add(obj)` | `Hierarchy`/`Transform` components + `add_child` system bindings | `Child` component; hierarchy system generated |
| `new THREE.Mesh(geometry, material)` | `Mesh3d` component + geometry/material asset refs | `Mesh3d` + `Material3d` component definitions + spawn code |
| `BoxGeometry/Sphere/...Geometry` | `wl_geo` builders → mesh registry/asset | same, cached in asset table; custom BufferGeometry → cooked mesh |
| `MeshStandardMaterial/MeshBasicMaterial/...` | `Material3d` component with mapped fields (color, roughness, metalness, emissive, maps, side, transparent) | same, constants emitted |
| `DirectionalLight/AmbientLight/HemisphereLight/PointLight/SpotLight` | `Light3d` components | same |
| `PerspectiveCamera` / `OrthographicCamera` | `Camera3d` component + active camera resource | same |
| `renderer.setAnimationLoop(fn)` / `requestAnimationFrame` loop | `fn` body split into systems: input → update(dt) → postupdate; `renderer.render` removed | systems emitted, `App::run` in main.blood |
| `THREE.Clock.getDelta()` | `Res<Time>` delta | same |
| `Vector3/Euler/Quaternion/Matrix4` math | shim math (JS) or ES Vector (B1) | Blood math types; inline simple cases, flag complex |
| `InstancedMesh` + `setMatrixAt` | `Batch3d` component + `setBatchTransforms` | `setBatchTransforms` system |
| `OrbitControls/PointerLockControls` | `wl_controls` mapping (OrbitControls exists; PointerLock via controls module or generated camera system) | same/flag |
| `GLTFLoader/OBJLoader/...` | `Assets<Mesh>`/`AssetId` + host loaders | asset cook entry + handle |
| `EffectComposer` + built-in passes (bloom/blur/grayscale/vignette…) | `PostChain3d` → `setPostPasses`/`renderChain` mapping table | same |
| `ShaderMaterial` / `onBeforeCompile` | `shaders.mjs` translation; unknown GLSL → custom FS hook + flag | translated hook or flagged |
| `Points` / `Sprites` / `Line` | overlays/sprites host paths | same |
| `TextureLoader/CanvasTexture/DataTexture` | `AssetId`/texture data | asset pipeline |
| `THREE.Audio`, `AnimationMixer` | host audio/animation APIs (wl_anim) | flagged/manual if advanced |

### 20.3 Addon & feature mapping table (what converts, what is flagged)

**Auto-mapped (B1/B2):** GLTFLoader/GLB, OBJ/MTL/STL/PLY loaders, OrbitControls, stats.module (replaced by engine HUD), basic post passes (bloom, blur, vignette, grayscale, invert, custom fullscreen frag), texture loaders (URL/canvas/data/HDR/DDS/KTX2), environment/cube textures + PMREM-ish env, AnimationMixer basics (clip playback/crossfade via `wl_anim`), morph targets (≤4), fog, tone mapping modes, shadow basic/PCF/soft, instancing, helpers (Grid/Axes/Box per shim), lines/points overlays.
**Flagged manual (report explains why + suggested path):** arbitrary runtime-generated GLSL beyond the translator (use `CustomPass3d`/custom FS hook), `onBeforeCompile` chains touching built-in internals, Raycaster-heavy picking (use `wl_pick.js` API), Reflector/Refractor/Water/Ocean (mirrored camera + clip plane not implemented — K-row), WebXR, physics addons (cannon-es/Rapier stay as-is in B0; B1/B2 keep the lib and bridge transforms), service-worker-owned apps/CSP apps (B0 served with SW guard; B1/B2 manual), Draco/meshopt-compressed glTF (loader waiver — convert to uncompressed cook asset with a tool note), Sprite sheet animation, ShaderMaterial with custom lighting, multi-engine shared canvas tricks, raw WebGL calls.
**Not converted, B0 only:** apps relying on internal three APIs, custom renderer hooks, `three/examples` debugging UI.

### 20.4 Compatibility scanner and `weblood scan` output (shipped early, low risk)

`weblood scan <three-project>` prints a table like:

```
three r160 (games/games-fps)  score: 0.92  → B0 ready, B1 ~85% auto, B2 ~60% auto
  API usage: Scene 1, Mesh 1, MeshStandardMaterial 1, GLTFLoader 1, Octree(addon) 1, DirectionalLight 1, ...
  gaps: none blocking (B0); manual for B2: Octree physics loop, custom textures, onBeforeCompile
```

Score formula documented (weighted by API frequency × auto-convertibility); tracked over the fixture
corpus (5 shim games + 25 three examples + converter fixtures) in `bench/results/convert-*.json`.

### 20.5 Verification: every conversion is proved, not claimed

For every converted fixture the generated `verify.mjs` runs:
1. Original three page at :8132 and converted page (weblood) — fresh tabs, 600 frames, 0 console errors,
   0 `__threeCompat.errors`, GL error 0 (for B0) / ECS error counters (B1/B2).
2. Visual parity: screenshot at frames 60 and 600 — SSIM ≥ 0.95 vs three (documented approximations
   listed); camera pose equality for scripted scenes.
3. Paired bench R≥3: CPU/GPU medians, calls/tris, heap, VRAM; converted must not be slower than the
   unmodified B0 shim run by more than 10% (and target: equal or faster).
4. Determinism: fixed-step replay checksum on B2 projects.
5. Conversion report archived; manual-item list printed.

### 20.6 W6 tasks

| # | Task | Files | Verify |
|---|---|---|---|
| W6.1 (M) | **B0 productization**: `packages/three-compat/` (shim module + SW-less launcher `weblood-three` using the same importmap/alias), `weblood scan` scanner CLI + compat-report JSON, offline CDN rewrites, Vite/ESBuild alias plugin; docs page “run any three.js game on weblood” | `packages/three-compat`, `tools/convert/scan.mjs`, `weblood-three.mjs`, docs | scanner on 5 games matches known usage; B0 launch of games-fps/cannon/turbo/catapult/sunny from npm-style folder; 600 frames 0 errors |
| W6.2 (L) | **Converter core**: AST codemod for the §20.2 rule table (mutate scene graph→components, loop split→systems, materials/lights/cameras, instancing, assets), `--dry-run`/`--report`; outputs B1 JS project | `tools/convert/{codemod,report}.mjs` | fixture 1: `examples/01-spinning-cube` converts to B1, runs, SSIM ≥0.98; fixture 2: a mid-size example (e.g. `02-tunnel-runner`) converts with report |
| W6.3 (L) | **B2 Blood emitter**: emit `game_components.toml`, `src/main.blood`, systems, prefabs, asset manifest; shader translator (`shaders.mjs`) + addon map (`addons.mjs`) | `tools/convert/{emit-blood,shaders,addons}.mjs`, `templates/` | fixture 1 converts to B2 and builds with `weblood build`; 600 frames; manual items listed |
| W6.4 (M) | **Verify harness generator** (`verify.mjs`): original vs converted pages, soak, SSIM, paired bench, report; wires into `weblood convert --verify` | `tools/convert/verify.mjs` | green on fixtures; intentionally broken conversion fails (negative test) |
| W6.5 (M) | **Fixture corpus** run: all 5 shim games + 25 three suite examples + 4 converter fixtures; publish convert scorecard (auto vs manual per API); track improvements per commit | `bench/results/convert-*.json`, docs/CONVERSION.md | scorecard reproducible; regressions flagged |
| W6.6 (M) | **Docs**: `docs/guides/from-threejs.md` (three levels, scanner, codemod, shader/addon table, manual checklist, parity harness), `docs/guides/blood-games.md`, README “Two ways to build” section; update GAPS/S-FEATURES/STATUS with K-entries for flagged items | docs | doc walkthrough works from clean checkout |

---

## 21. Roadmap with W5/W6 and updated exit criteria

Add to §16 table: W5 (Blood authoring) starts after P1 (needs App/Plugin/ECS API) and continues through
P3 (desktop run/build); W6 (conversion) starts with W6.1 in P1 (scanner/package, low risk), W6.2–W6.4 in
P2–P4 (codemods on top of the shim + extract), W6.5–W6.6 in P5; B1/B2 are **not** prerequisites for
P0–P4 — they are a parallel track gated on their own fixtures.

| Path | Milestone | Exit gate |
|---|---|---|
| A | A0 (P1) ECS+App usable from Blood | `weblood new demo --template 3d && weblood dev` — runs via ECS/Extract, ≥600 frames, 0 errors, ECS micro budgets §12.1 met |
| A | A1 (P2–P3) templates + desktop target | `fps`/`platformer` templates run web + desktop with replay checksum; inspector works; `weblood build --target desktop` artifact launches |
| A | A2 (P4–P5) Path A benchmarked | `weblood bench --vs bevy` runs on template scenes; conversion/authoring docs shipped; TS SDK optional example green |
| B | B0 (P1) productized runtime compat | `weblood scan` + `weblood-three` on 5 shim games; 600 frames 0 errors each; parity harness green |
| B | B1 (P2–P3) ECS-native JS/TS | ≥2 fixtures (`spinning-cube`, `tunnel-runner`) auto-convert to B1 with SSIM ≥0.95 and 600 frames; report lists manual items |
| B | B2 (P3–P5) Blood-native scaffold | same 2 fixtures convert to B2, build via `weblood build`, checksum + soak pass; scorecard published |

Master exit checklist additions:
- [ ] A developer can create a new game in Blood with `weblood new` → `weblood dev` → web (and desktop) without touching JS host code; a template game runs 600+ frames 0 errors and meets §12.1 budgets.
- [ ] `weblood scan` + `weblood-three` run any of the 5 unmodified three.js games from a folder (B0); `weblood convert` produces B1 and B2 outputs for the fixture corpus with a conversion report; every converted fixture is verified by the generated parity harness (soak + SSIM + paired bench).
- [ ] Path B is honest: docs/guides/from-threejs.md lists supported/flagged APIs with reasons; no claim of full automatic conversion of arbitrary three.js codebases.

## 22. Part III risks & open questions

| Risk | Mitigation |
|---|---|
| Blood DX feels too low-level for “Bevy-like” authoring | Templates + prefabs + inspector + clear compile errors are part of W5, not an afterthought; W5.3 games are the acceptance test; optional JS/TS SDK as escape hatch |
| Converter overpromises on arbitrary three.js code | Only the deterministic rule table is advertised; every non-converted site is reported with file:line; B0 remains the universal fallback; corpus scorecard keeps the honest number visible |
| Shader translation (GLSL → weblood materials/hooks) fidelity | Translate only common ShaderMaterial/onBeforeCompile shapes; anything else flagged with `CustomPass3d` guidance; screenshots verify |
| Maintaining two authoring surfaces doubles docs/tests | One engine (ECS/Extract); both paths use the same E2E harness; docs templated from the same scaffold; CI runs a template game and a converted fixture every night |
| three.js APIs change (r161+ / WebGPU renderer) | Pin supported three versions explicitly (r160 ESM primary, legacy r122 demo path via shim); scanner reports unsupported versions; add new versions by adding fixtures, not by assumption |
| Conversion of physics/animation-heavy games (Octree, cannon-es, SkinnedMesh) | B0 keeps JS physics/animation untouched; B1/B2 keep the lib bridged to transforms, or flag for manual port; add fixtures opportunistically |
| Ecosystem/distribution of `weblood` CLI and `@weblood/engine` | Node-only CLI, no new deps beyond existing dev toolchain; packages published from this repo; `weblood dev` works with plain static server fallback |

Open questions:
1. Is `@weblood/engine` (JS/TS gameplay SDK) in scope for the first release or a later add-on? (Plan: W5.6 optional, after Blood-native templates.)
2. Codemod depth for B2: do we auto-emit Blood for the *entire* game or only the hot loop/render systems while keeping slow setup code in JS? (Proposal: emit Blood systems + prefabs, leave bootstrap/asset loading in a generated JS entry; mixed projects allowed, flagged in the report.)
3. Which third-party fixtures to vendor for conversion tests (license + size)? (Proposal: the existing 5 shim games + three.js `examples` already in repo bake set + 2 new tiny MIT fixtures.)
4. Should `weblood convert --mode native-js` target plain `@weblood/engine` JS or TypeScript-first with generated `.d.ts`? (Proposal: TypeScript-first, JS accepted.)

---

# Part IV — Documentation for AI agents: how to write games with weblood (workstream W7)

Goal: an AI coding agent (Hermes, Codex, Claude Code, Cursor, Copilot, or a plain LLM with a shell)
given only this repo should be able to **create, convert, run, debug and benchmark a weblood game
correctly on the first attempt**, without guessing APIs. Agent docs are a first-class deliverable and
are *tested like code* (doctests, drift checks, agent eval suite).

## 23. What exists for agents (deliverables)

| Deliverable | Path | Contents | Phase |
|---|---|---|---|
| Root agent contract | `AGENTS.md` (repo root) | rules (never edit `games/**`; pins/gates to run; where things live; how to verify); points to the guides; short, imperative, no prose fluff | W7.1 |
| Agent entry guide | `docs/agents/README.md` | “read me first”: 3 lanes (Blood-native / JS-SDK / three.js conversion), recipe index, copy-paste bootstrap commands, verification commands | W7.1 |
| Blood-native authoring guide | `docs/agents/write-a-game-blood.md` | step-by-step from `weblood new` to a running game: manifest, components, queries, systems, schedule order, resources, events, commands, states, assets, render components, replay/checksum test, bench | W7.2 |
| Engine API reference (human + machine) | `docs/agents/api/**.md` + `docs/agents/api-index.json` | per-symbol signatures, component names/fields, query syntax, render component fields, host functions, ABI exports; JSON index generated from `components.toml` manifests + codegen tables so it can never drift | W7.2 |
| Cookbook (task recipes) | `docs/agents/cookbook/*.md` | each recipe = goal, minimal working snippet, files touched, expected `__demo` output, common failure + fix. At minimum: hello-ECS; orbit camera; first-person camera + pointer lock; input actions; spawning N instanced boxes; moving instances per frame (batch API); glTF/GLB load; textures + SRGB; lights + shadows; post bloom; lines/overlays; picking/raycast; audio; animation clip/mix; states (menu→play→pause); save/replay; desktop target; benchmark your scene; convert a three.js page | W7.3 |
| three.js conversion guide (agent-oriented) | `docs/agents/convert-threejs.md` | `weblood scan` → `weblood-three` (B0) → `weblood convert` (B1/B2) → `--verify`; how to read the conversion report; manual-item checklist; shader/addon mapping table; what to never attempt (raw WebGL, SW/CSP, internals) | W7.4 |
| Engine traps & hard rules | `docs/agents/pitfalls.md` | condensed from the dev skill: sampler-unit init, texture-unit map, `_invalidateDlist` rules, static-region transforms vs entity record, `blood_alloc` detaches views, `let` not `let mut`, literal caps must match hosts, sibling-module cache-busters, headless rAF throttling, paired+drain verdicts, A/B visual checks against HEAD, no scenario tuning | W7.1 |
| Machine-readable manifests | `docs/agents/api-index.json`, `docs/agents/examples.json` | symbol list with signatures + source file/line; component/resource/event tables; example index (id, path, description, probe key, expected outputs) | W7.2 |
| LLM site files | `site/llms.txt`, `site/llms-full.txt` | short index + concatenated agent docs (small window friendly); served at `/llms.txt` | W7.5 |
| Skills / prompt packs | `skills/weblood-game-author/SKILL.md` (+ optional `.hermes/skills` symlink or copy), `templates/prompts/*.md` | reusable agent skill (loaded by Hermes/Codex) with the same workflow; prompts: "new game from scratch", "add a feature to existing ECS game", "port this three.js page", "make my scene faster", "fix errors" | W7.5 |
| Starter templates | `templates/{blank,3d,fps,platformer}` | same as W5; every template contains an `AGENT.md`-style comment block: what each file is, what to edit, how to test | W5.1/W7.2 |
| Doctest harness | `scripts/doctest.mjs` | extracts fenced code blocks from `docs/agents/**.md` and runs them (as snippets against the built kernel or as full E2E fixtures), fails on drift | W7.6 |
| Agent eval suite | `bench/agent-eval/` | fixed task list (10–15 tasks: e.g. "spawn 100 instanced boxes and move them; camera orbits; add shadows; load a glb; convert examples/02 and keep SSIM") with an automated grader (builds, runs E2E probe, checks asserts, no editing protected paths, pins unchanged); run with stub/empty context (agent gets only `AGENTS.md` + `docs/agents/` + repo) | W7.7 |

## 24. Agent-documentation conventions (binding)

1. **Every snippet compiles and runs.** Docs snippets are extracted by `scripts/doctest.mjs`; a snippet is either a full file in `examples/` or a marked fragment (`// doctest:full` fixture). CI runs doctests on every docs/API change. API reference is generated from `components.toml`/exports, not hand-typed, so names cannot drift; a drift test compares `api-index.json` against the generated symbols and fails the build.
2. **Recipe format is fixed**: `Goal` → `Minimal code` (complete, runnable, no ellipses) → `Files` → `Run & verify` (exact commands + expected `window.__demo`/`__threeCompat` values) → `Pitfalls`. No hand-wavy prose, no “TODO”, no pseudo-code.
3. **Every guide has a verification section** with exact commands (`weblood dev`, probe URL, `node scripts/doctest.mjs --only <id>`, expected frames/errors/checksum, exit code). Agents must be told how to prove success, and the same commands are the grader’s.
4. **Headless flow is documented**: probe contract (`__demo = {frames, err, info, cam}`, `__threeCompat = {frames, errors, gaps, stats, cam}`), how to read it via browser CDP, `?v=N` cache-busters, `sw-helper.html` visit rule, :8131/:8132 servers, :8140 save server, rAF throttling caveat — agents write automated checks, not screenshots-by-eye.
5. **Performance is part of the docs**: never present numbers without protocol (`paired+drain`, R≥3, medians, GPU string); the agent guide includes “how to benchmark your game” recipe (`weblood bench`, `bench/example.html`, `bench/game-frame.html`) and forbids scenario tuning; documents the known losses (K8 load, games-fps CPU) so agents don’t “fix” them by cheating.
6. **Safety rails for agents**: never edit `games/**`, never edit pins to make tests pass, never delete checks, no `curl | sh`, no network dependencies in game fixtures, do not touch another profile’s files, do not create new engine features silently inside a game task; when a gate fails, the doc tells the agent to fix the cause or revert and report.
7. **Failure-first docs**: pitfalls.md puts the 10 silent killers (sampler unit default 0 → GL 1282 black frame; `_invalidateDlist` after program/RT changes; writing transform offsets to the entity record instead of the static region; `blood_alloc` detaching views; `let mut` parse fail; caps literal mismatch; unpkg/CDN absolute URLs; unpinned cache-busters; wrong `E2E_*_URL` env names targeting shared stack; measuring fps in headless) at the top with symptom → cause → fix.
8. **Both languages, one voice**: Blood-native. Three.js conversion, and (optional) JS-SDK recipes live in separate files but share one glossary (`docs/agents/GLOSSARY.md`: entity, component, resource, query, system, schedule, extract, phase, drawlist, batch, overlay, prefab, asset id, golden, paired+drain, B0/B1/B2).
9. **Token-budgeted layering**: `llms.txt` (≤ 2 KB index) → `docs/agents/README.md` (≤ 200 lines) → per-topic files (≤ 400 lines each) → `api-index.json` for lookup. Agents can load only what they need; each file ends with “next: links”.
10. **Versioned with the engine**: docs state supported versions (Blood toolchain, three r160 / legacy r122, ABI 24/25); a changelog section in each guide notes API changes per ABI bump; stale-doc grep + doctest + drift test are CI gates.

## 25. W7 tasks & gates

| # | Task | Files | Verify |
|---|---|---|---|
| W7.1 (S) | `AGENTS.md` root contract + `docs/agents/README.md` + `pitfalls.md` + `GLOSSARY.md` (condensed from the existing dev skill; includes gates table and headless probe contract) | new docs | doc lint (links, line budgets); pitfalls cross-checked against skill list |
| W7.2 (S) | API index generator + generated reference: `scripts/gen-agent-docs.mjs` reads `components.toml` manifests, kernel export list (`scripts/wasm-names.cjs`), hosts’ public methods, emits `docs/agents/api/*.md` + `api-index.json` + `examples.json`; drift test compares against build | `scripts/gen-agent-docs.mjs`, `docs/agents/api/*` | regenerate → git diff empty (drift gate green); every symbol has file:line |
| W7.3 (M) | Blood-native guide + cookbook (recipes list in §23) with **every recipe as a runnable fixture** (`examples/agent-recipes/<id>/`) and probe asserts | `docs/agents/write-a-game-blood.md`, `docs/agents/cookbook/*.md`, `examples/agent-recipes/*` | each recipe: ≥120 frames 0 errors; `node scripts/doctest.mjs --only <id>` passes; checksum stable where fixed-step |
| W7.4 (M) | three.js conversion guide + report-format spec (works in tandem with W6); includes `weblood scan`/`weblood convert --verify` walkthrough on a fixture, manual checklist, mapping tables | `docs/agents/convert-threejs.md` + shared `docs/guides/from-threejs.md` | walkthrough executed from clean checkout by a script (`scripts/doc-walkthrough.mjs`) |
| W7.5 (S) | LLM site files (`site/llms.txt`, `site/llms-full.txt` built from docs/agents) + skill pack `skills/weblood-game-author/SKILL.md` + prompt templates `templates/prompts/*.md` | `site/*`, `skills/*`, `templates/prompts/*` | served files valid; skill loads and references only existing files (link check) |
| W7.6 (M) | Doctest harness: extract fenced blocks, compile/run, cache-bust, report per-block pass/fail; CI hook (fast: Blood snippets; full: recipes) | `scripts/doctest.mjs`, `.github/workflows/docs.yml` | injected broken snippet fails; current docs pass |
| W7.7 (L) | Agent eval suite: 12 tasks (new ECS game; add instancing to existing; add shadows; add post; load glb; convert examples/02 (B0/B1); optimize a scene; fix a failing probe; desktop build; add a component + query; add a screenshot-parity check; benchmark and report honestly) with automated grader (builds, probes, asserts, protected-path check, pins check, time budget); run against a clean agent with only agent docs; record pass rate in `bench/results/agent-eval-*.json` | `bench/agent-eval/` | ≥ 80% tasks pass with docs only (target; iterate docs from failures); grader fails if pins changed or `games/**` edited |
| W7.8 (S) | Docs freshness: changelog hooks on ABI bump (`scripts/gen-agent-docs.mjs --check-release` fails if `docs/agents/` not updated when ABI/API symbols change) + README agent section pointing to `docs/agents/README.md` | scripts, README | ABI bump without doc update fails CI (negative test) |

Gates added to every phase: `node scripts/doctest.mjs --fast` + `node scripts/gen-agent-docs.mjs --check` must pass; agent docs and code land in the same commit when an API changes (no “docs later”).

## 26. Roadmap integration, exit criteria, risks & open questions (Part IV)

Sequencing: W7.1–W7.2 immediately after P0 (API exists and is stable enough to generate), W7.3 after P1
(App/plugin/ergonomics), W7.4 with W6.1–W6.4, W7.5–W7.6 at P2, W7.7 at P4–P5 (agent eval runs on the
finished authoring surfaces). W7 is a **required** workstream for release, not stretch.

Master exit checklist additions:
- [ ] `docs/agents/README.md` lets an agent build a runnable Blood-native game via `weblood new` → `weblood dev` → verified probe, using only the docs (agent eval ≥80% pass rate recorded).
- [ ] `api-index.json`/generated reference is drift-free against codegen/manifests; doctests cover every recipe; docs update hook fails CI on API changes without docs.
- [ ] `convert-threejs.md` walkthrough works from a clean checkout; pitfalls.md covers the silent-killer list; `llms.txt`/skill pack shipped and link-valid.
- [ ] Agent eval grader confirms no protected files edited and pins green on every task run.

| Risk | Mitigation |
|---|---|
| Docs drift from code | Generated API reference + drift test + doctests + ABI-change hook (W7.2, W7.6, W7.8) — stale docs fail CI, not trust |
| Docs too long / context overflow for agents | Token-budgeted layering (§24.9), `llms.txt` index, per-topic files ≤400 lines, JSON index for lookup |
| Agents “cheat” benchmarks or edit games/pins | AGENTS.md hard rules + grader protected-path/pin checks (W7.7) + standing perf rules duplicated in pitfalls |
| Blood syntax surprises for LLMs (no `let mut`, needs, literal arrays) | pitfalls.md top-10 + minimal snippets in every recipe + doctests that compile |
| Headless verification is flaky/obscure | Probe contract documented with exact URLs, cache-busters, expected outputs; doctests wrap it |
| Docs become a maintenance burden | Generation from single sources (manifests, exports, examples) instead of hand duplication; doctest failures point at the exact block |

Open questions:
1. Do we vendor the agent skill pack into the repo (`skills/`) or publish it as a separate package? (Proposal: both — source in repo, published later.)
2. Should `weblood` CLI expose a machine mode (`weblood agent check` = doctest + drift + gates) that agents call as their final step? (Proposal: yes, W7.6/W7.8 add it.)
3. Agent eval budget: local model required or any API model allowed? (Proposal: run with two models, report both; grader is deterministic.)
4. Do we include the JS/TS SDK recipes (W5.6) in agent docs on day one or only after Blood-native recipes? (Proposal: Blood-native first; JS-SDK appendix after W5.6.)

---

## Execution log (living)

- 2027-01-02 P0.1 DONE: `kernel/ecs/components.toml` (12 components, 4 resources, 2 events, 2 prefabs) + `scripts/gen_ecs.mjs` (`--check`, `--print-size`, `--dir`, `--out`; validates names/fields/defaults/prefabs/system access+conflict). Generated `kernel/ecs/gen/comp_ids.blood` (7,925 bytes source). `kernel/ecs/package.blood` added to `workspace.blood`; registry self-test `kernel/ecs/registry.blood`. Tests 55→56, kernel 63,500 B, pins green. Decision: ECS package is added to the workspace but not yet imported by `kernel/root.blood`, so the 64 KB gate and ABI 24 are untouched until P0.7 (size measured then; no user decision taken yet — will keep ≤64 KB or record a gate change in this log).
- 2027-01-02 P0.2 DONE: `kernel/ecs/world.blood` — entity slots with generations + free-list stack, f32 column store + per-component presence flags (`HDR/GEN/ALIVE/FREE/VAL/HAS`, parametric cap, `ECS_DEFAULT_CAP=65536`), `init/spawn/despawn/is_alive/has/add/remove/set/get/alive_count`. 3 TDD tests (spawn/despawn generation reuse, full→0→room, defaults/round-trip/clear). Tests 56→59, kernel 63,500 B, pins green.
- 2027-01-02 P0.3 DONE: `[[query]]` entries in `components.toml` (PosVel, HealthDecay, VisibleMeshes) → generator emits `kernel/ecs/gen/queries.blood` (first/next/count slot iterators with presence/absence bitmasks + column-base helpers; `--check` now covers both generated files). `kernel/ecs/query.blood` tests: PosVel count/iteration/mutation through columns, with/without masks, despawn removal. Tests 59→61, kernel 63,500 B, pins green. Iteration is O(cap) slot scan for now (dense-list optimisation queued in P7/W1; bench/ecs.js stub pending W3.4).
- 2027-01-02 P0.3 fix: query tests corrected to Bevy semantics (a `writes` term requires the component to be present; `writes` does not auto-add). Tests 61/61.
- 2027-01-02 P0.4 DONE: `kernel/ecs/commands.blood` — flat 5-float command queue (`OP_SPAWN/DESPAWN/ADD/REMOVE/SET`), bounded push, `apply` runs in order against the world and clears the queue. 2 tests (deferred-then-apply ordering, overflow). Note: deferred SPAWN returns no handle to callers yet (prefab/spawn handles land in P1). Tests 61→63, kernel 63,500 B, pins green.
- 2027-01-02 P0.5 DONE: `kernel/ecs/resources.blood` (dense singleton resource records from manifest defaults; init/reset_defaults/set/get, generated `res_default`) and `kernel/ecs/events.blood` (double-buffered event rings per event id, bounded push of 6-field payloads, count_current/read, `update` swaps banks + clears new current). 2 tests (resources defaults/round-trip; events push/read/age-out). Tests 63→65, kernel 63,500 B, pins green.
- 2027-01-02 P0.6 DONE: `[[system]]` manifest entries (set/reads/writes/before/after/impl) → generator validates resource/component refs, runs Kahn topo-sort per set bucket (First→FixedUpdate→Update→PostUpdate→Extract, declaration tie-break, cycle error, build-time conflict rejection) and emits `kernel/ecs/gen/systems.blood` (order table, access masks, `sys_dispatch` calling each `impl`). `kernel/ecs/systems.blood`: core systems `time_tick`, `drag_velocity`, `move_posvel`, `health_decay`; `kernel/ecs/schedule.blood`: `run` (flat loop + event ring aging), `run_one`, `apply_deferred`. 2 tests (order/edges/dt math/access masks; events aging + deferred flush). Negative codegen test: conflicting writes without edge → exit 1 (verified via temp manifest). Tests 65→67, kernel 63,500 B, pins green.
- 2027-01-02 P0.7 DONE: ABI bumped 24→25 (`wl_version() = 25`) with additive ECS regions + exports: `wl_ecs_init`, `wl_world_spawn_bundle` (prefab 1-based, generated prefab accessors), `wl_world_despawn/add/set/get/alive_count`, `wl_schedule_run`, `wl_extract` (v0: 8-float header [1, alive_count, 0..]) + `wl_extract_len`. `kernel/package.blood` deps + ffi allow-list updated; root test covers exports; mirrors: `host/web/wl.js` (`ABI.VERSION 25` + `ECS_*` consts), `host/web/wl_wgpu.js` VERSION 25, `docs/ABI.md` §ABI 25 (regions + export table + sizes). **Kernel gate decision (taken without asking per the run directive): raised 64 KB → 96 KB in `scripts/build-kernel.sh` because wiring ECS into the root exports measures 79,356 B (+15,856 B over the old 63,500 B); checksum (16367279243278034440), GL/native goldens and all legacy state layouts unchanged.** Gates: 68/68 tests, kernel 79,356 B, 0 imports, pins green, hash/replay ok, manifests 7/7, browser probe of games-fps on weblood: 157 frames, 0 errors, 0 gaps, engine abi=25.
- 2027-01-02 P0.8 DONE (slice 1): `kernel/ecs/extract.blood` RenderExtract v1 — 8-float header `[version=2, alive, record_count, 0..]` + 12-float records `[mesh, material, x,y,z, qx,qy,qz,qw, sx,sy,sz]` for live entities with Transform+MeshRef+Visibility (visible>0.5, flags&1). `wl_extract` now builds it; `wl_extract_len()` = record stride 12; `docs/ABI.md` updated; test covers visibility filtering + despawn. Tests 68→69, kernel 79,356→81,346 B (≤96 KB), pins/checksum/goldens hold. Remaining for full P0.8: host `WL_EXTRACT=1` drawlist A/B path (deferred to P0.9/host integration).
- 2027-01-02 P0.9 DONE: `host/web/wl.js` `ecsInit(w, cap)` (allocates world/res/events/commands + extract buffers via blood_alloc, calls `wl_ecs_init`, exposes typed views + spawn/despawn/add/set/get/alive/run/extract wrappers); `examples/28-ecs-world/{index.html,game.js}` — 1200 prefab `Crate` entities spawned through ABI-25 exports, schedule runs `time_tick/drag_velocity/move_posvel/health_decay` each frame, host mirrors the RenderExtract v1 records into engine draws (no ECS internals read by host). Probe: `__demo = {frames 84, err null, entities 1200, records 1200, calls 3, tris 8006, cpu 2.46 ms}`; screenshot shows the scene. Gates: 69/69 tests, kernel 81,346 B, pins green, manifests 7/7.
- P0 COMPLETE (P0.1–P0.9): ECS registry/codegen, world+generations+columns, queries, commands, resources, events, schedule DAG+systems, ABI 25 exports + mirrors, RenderExtract v1, ECS demo. Next: W3.1–W3.2 bench/matrix, W4.1 ABI contract harness, W7.1–W7.2 agent docs, P1 (App/Plugin, ticks, hooks, states, assets, three-compat ECS importer).
- 2027-01-02 W3.1 DONE: `bench/matrix/stats.mjs` (median/p95/percentile/mean/stdev/trimmedMean/ratio, tie-corrected Mann-Whitney U + normal-approx p, `summarize`, `compare` with 10% tolerance + significance rule, `verdictFromBlocks`), unit tests `bench/matrix/stats.test.mjs` (all pass), `bench/matrix/schema.json` result schema, `bench/baselines/README.md` policy. No kernel/host changes (pins untouched).
- 2027-01-02 W4.1 DONE: `tests/abi/abi-contract.mjs` — Node ABI contract harness: instantiates `host/web/wl.wasm` with zero imports, asserts the export set equals the documented allow-list (26 exports; a new export fails until listed+documented), parses host ABI mirrors, then calls every export with valid + edge inputs (reset/zeroed/step/render/geo_build/spawn/hero/despawn/gltf minimal+empty json, alloc/free, wl_root, ECS init/spawn_bundle prefab+unknown/despawn/add/set/get/alive_count/schedule_run/extract header record, cap=0 world, dead handles, bad comp ids) asserting documented results and no traps. 40/40 assertions pass. Pins untouched.
- 2027-01-02 W7.1 + W7.2 DONE: `docs/agents/README.md`, `pitfalls.md` (10 silent killers + ECS-specific traps), `GLOSSARY.md`, `write-a-game-blood.md` (current lane-A workflow with the real ABI-25/`ecsInit` surface and honest "not yet available" list), `convert-threejs.md` (B0 available now, B1/B2 planned); `scripts/gen-agent-docs.mjs` + `docs/agents/api-index.json` + generated `docs/agents/api/{ecs,abi}.md` (ABI 25, 21 exports, 12 components, 4 resources, 2 events, 2 prefabs, 3 queries, 4 systems) with `--check` drift gate; `scripts/gen_ecs.mjs --json` dump. Remaining W7: W7.3 cookbook fixtures, W7.4 walkthrough, W7.5 llms.txt/skill, W7.6 doctest harness, W7.7 agent eval, W7.8 freshness hook.
- 2027-01-02 W7.6 + W7.8 DONE: `scripts/doctest.mjs` (validates ```js blocks with node --check, ```blood blocks via brace/`let mut`/keyword lint, and every backticked repo path in docs/agents/**; `--only`, `--verbose`, planned paths via `docs/agents/.planned-paths`) → 26 passed / 0 failed on 7 docs; `gen-agent-docs.mjs --check-release` freshness hook (kernel wl_version == host VERSION == docs/ABI.md ABI vN == agent api-index) → ok at ABI 25. Remaining W7: W7.3 cookbook fixtures, W7.4 walkthrough script, W7.5 llms.txt/skill, W7.7 agent eval.
- 2027-01-02 W7.5 DONE: `scripts/gen-llms.mjs` → `site/llms.txt` (<=2 KB index) + `site/llms-full.txt` (all docs/agents files) with `--check`; `skills/weblood-game-author/SKILL.md`; `templates/prompts/{new-game,add-feature-ecs,port-threejs,make-faster,fix-errors}.md`. Remaining W7: W7.3 cookbook fixtures, W7.4 walkthrough, W7.7 agent eval.
- 2027-01-02 W3.2 + W3.5 DONE (harness core): `bench/matrix/runner.mjs` (`runPaired` order-balanced R>=3 block orchestration, R<3 and empty-sample rejection, per-engine stats/metrics/blocks, `comparison` ratio + Mann-Whitney noise flag, schema shape validation), `bench/matrix/runner.test.mjs` (order sequence, ratio ~0.5, rejects, synthetic report run — all pass), `bench/matrix/report.mjs` (terminal table + `bench/results/summary.json`), `bench/matrix/adapters/README.md` (adapter contract for web/desktop/js sides). Remaining W3: adapters for the live web engines (babylon/playcanvas), Bevy crate (W3.3), soak/size benches (W3.6).
- 2027-01-02 P1.2 DONE (change ticks): world layout gains a TICK column region (`tick_base(cap)`, `floats(cap) += COMP_COUNT*cap`), `bump_frame`, `tick(w,cap,e,comp)`; `add`/`set` stamp the current frame, `remove`/`despawn` clear ticks; `schedule.run` bumps the frame; generator emits `q_<Name>_changed_{first,next,count}(w, cap, since)` per query over written components. ABI 25→26 (`wl_version()=26`): export `wl_world_tick(w, cap, e, comp) -> f32`, host `ecsInit` worldFloats formula + `ecs.tick()` wrapper, mirrors (wl.js VERSION 26 + formula, wl_wgpu.js 26, docs/ABI.md v26 + region size 5,701,384 f32, abi-contract 43/43 incl. tick edge cases + coverage). Tests 69→71 (tick stamping/clear; changed query since-frame). Kernel 81,346→82,815 B (≤96 KB), checksum/goldens unchanged, game manifests 7/7. Note: App/Plugin builder (P1.1) still pending.
- 2027-01-02 P1.3 DONE: hooks — manifest `[[hook]]` (component + `on_add`/`on_remove` impl identifiers) validated & emitted to `kernel/ecs/gen/hooks.blood` (`hook_on_add(comp, mut w, cap, e)` / `hook_on_remove(...)`), wired from `world.add/remove/despawn` (`on_remove` runs after presence clear, for components that were present); new `Touched {frame}` component + `hook_touched_added` impl stamps the world frame. Host mirrors updated (ECS_COMP_COUNT 13, SUM_COMP_STRIDE 64, ecsInit formula, docs/ABI region size 6,094,856 f32); agent docs regenerated (13 components, 1 hook). Tests 71→72 (hook on_add stamps frame, set does not re-run, remove/despawn clear, re-add re-runs). Kernel 82,815→82,562 B, pins/checksum/goldens unchanged, abi-contract 43/43, doctest 26/26. App/Plugin builder (P1.1) still pending.
- 2027-01-02 P1.4 DONE: `kernel/ecs/state.blood` (GameState resource get/set + `in_state`, `set` emits StateChanged from→to and returns false on no-op); manifest `run_if_state` per system (validated numeric) → generated `wl.ecs.gensystems.sys_run_if(id, r)`; `schedule.run` skips gated systems (returns executed count); `health_decay` gated on state 1. ABI 26→27: exports `wl_state_get(r)`, `wl_state_set(r, ev, to)`, `wl_version()=27`; host `ecs.getState()/setState()`, VERSION 27 (wl.js + wl_wgpu.js), docs/ABI v27 rows, abi-contract 48/48 (29 exports incl. state get/set/gating counts). Tests 72→73 (state set/events/no-op; schedule gating run counts 3 vs 4 + dt math). Kernel 82,562→84,215 B (≤96 KB), pins/checksum/goldens hold, manifests 7/7, browser: demo 93 frames err null, games-fps 0 errors abi=27. Remaining P1: P1.1 App/Plugin, P1.5 assets, P1.6 three-compat ECS importer.
- 2027-01-02 W6.1 (part 1) DONE: `tools/convert/scan.mjs` (`weblood scan <dir>` static three.js scanner: file count, three build/version detection, bare/relative/CDN import counts + CDN URLs, 26 API usage patterns, flags (serviceWorker, CSP, raw WebGL), documented scores B0/B1-auto/B2-auto + manual notes; `--json`). Tests `tests/tools/scan.test.mjs` (games-fps: Scene/Mesh/GLTF/Light/bare imports, B0 ready, B1 auto 0.805/B2 0.604; synthetic fixture: SW/CSP/raw-WebGL/CDN/ShaderMaterial/EffectComposer detection + score penalty). 
- 2027-01-02 W6.1 (part 2) DONE: `tools/convert/weblood-three.mjs` — B0 launcher (`<dir> [--name] [--dry-run] [--no-manifest]`): rejects projects outside the repo or without index.html (exit 2), writes/checks `UNMODIFIED.sha256` (hashes tracked files), writes `play-weblood-<name>.html` redirect, prints before/after URLs + verification steps; `tests/tools/weblood-three.test.mjs` passes; agent convert guide updated with scan + launcher commands. W6.1 core complete (package alias plugin for bundlers remains).
- 2027-01-02 W3.4 DONE + generator fast path: `bench/ecs.js` (Node-direct on wl.wasm: `wl_schedule_run` step, spawn/despawn churn, plain-JS-array ceiling; `--n`, `--iters`, `--json`, `--save` → bench/results/<date>-ecs-micro.json). First measurement: 10k schedule 0.481 ms — **§12.1 budget NOT MET** because generated `q_*_ok` looped all 13 components with bitmasks per slot per query. Fixed generator: per-query `q_<Name>_ok` now emits direct presence checks for exactly that query's components (no inner loop/bitmask). Re-measured: 10k 0.194 ms med / 0.830 p95 → **budget MET (≤0.35 ms)**; per-entity 19.4 ns; churn (N despawn+N spawn) 11.8 ms; JS typed-array ceiling 0.014 ms (reference only, not an engine). Kernel 84,215→84,412 B; 73/73 tests; pins/goldens unchanged; abi-contract 48/48. 100k point recorded in bench/results/2027-01-01-ecs-micro.json (see file). Note: query iteration remains O(cap) slot scan — dense active lists remain a P7 item.
- 2027-01-02 W3.6 (part) DONE: `bench/size.mjs` (B8 artifact size bench: kernel/host modules/shim raw+gzip, totals, §12.1 budgets; `--json`, `--save`) → kernel 82.4 KB raw / 30.1 KB gzip, core kernel+host 379.5 KB raw / 110.6 KB gzip: kernel≤96 KB MET, kernel gzip≤32 KB MET, host core raw≤500 KB MET, host core gzip≤140 KB MET. Saved bench/results/2027-01-01-size.json. (Soak harness B7 still pending.)
- 2027-01-02 W7.7 (part) DONE: `bench/agent-eval/tasks.json` (10 executable tasks: kernel tests, ABI contract, docs drift, protected games, pins, ECS micro budget, matrix harness, converter B0 tests, new-game scaffold, threejs B0 flow) + `bench/agent-eval/grader.mjs` (`--list`/`--task`/`--all`, shell checks with timeout, writes bench/results/<date>-agent-eval.json, exit!=0 on any failure) → **10/10 pass** (baseline run saved). Agent README gained section 4b. Remaining W7.7: run the prompts from `templates/prompts/` with an actual model given only AGENTS.md + docs/agents/ and record pass rate (needs a model run, not derivable offline).
- 2027-01-02 W7.4 (part) DONE: `scripts/doc-walkthrough.mjs` — runs 9 documented agent-guide commands non-destructively and asserts substrings (gen_ecs --check, gen-agent-docs --check-release, abi-contract, doctest, scan on games-fps, weblood-three dry-run, ecs micro budget, stats test, grader --list) → 9/9 verified; added as agent-eval task `docs_walkthrough` (now 11 executable tasks).
- 2027-01-02 W7.3 (part) DONE: first cookbook recipe fixture `examples/agent-recipes/hello-ecs/` (200 Crate prefab entities, schedule move/drag, RenderExtract v1 mirror draws) + `docs/agents/cookbook/hello-ecs.md` (Goal / minimal code / files / run & verify / pitfalls). Browser probe: 109 frames in 10 s, err null, entities 200, records 200, calls 3, tris 1548, screenshot shows ring of cubes/cones. Doctest 29/29 (8 docs). Remaining W7.3: the rest of the ~19 recipes as fixtures.
- 2027-01-02 W6.2/W6.3 (slice 1) DONE: `tools/convert/convert.mjs <dir> --out <out> [--mode report|scaffold]` — deterministic converter report (rule table over 26 APIs → auto/partial/manual counts + manual task list; games-fps: auto 61.2% of 147 uses, 4 manual APIs) and B2 scaffold (`components.toml` manifest that passes `gen_ecs --dir <out>` + generates 4 Blood files, `src/main.blood` with TODO comments per manual API, README). Tests `tests/tools/convert.test.mjs` (report schema, manual tasks incl. PhysicsAddon, scaffold files, gen_ecs --dir/--check on emitted manifest, report mode writes no manifest). Agent convert guide updated. Remaining W6.2/W6.3: AST codemod that rewrites scene code to `@weblood/engine` / Blood systems; emit-blood for real materials/shaders.
- 2027-01-02 W5 (slice) DONE: `tools/weblood.mjs` CLI dispatcher — `version` (ABI 27 + kernel bytes), `new <name> [--out]` (project scaffold: components.toml + src/main.blood + README, runs `gen_ecs --dir` and `--check`, rejects non-empty target/bad names), `scan`/`convert`/`three` passthroughs, `verify` (agent-eval grader), help/unknown-command exit 2. Tests `tests/tools/weblood-cli.test.mjs` (version/help/scan json/unknown cmd/new scaffold files + generated ECS + bad name). Agent README section 1b. Remaining W5: `dev`/`build`/`test` commands, full template set (3d/fps/platformer), inspector HUD, pack-core.
- 2027-01-02 W6.4 (offline part) DONE: `tools/convert/verify.mjs --converted <dir> [--project <three-dir>]` — checks report schema + item/total consistency, components.toml present + `gen_ecs --dir`/`--check` clean, every manual API cited as TODO in src/main.blood, optional B0 `UNMODIFIED.sha256` integrity (detects tampering); writes `<converted>/verification.json`, exit 1 on any failure; on games-fps scaffold + project: 6/6 pass (manifest 9/9 files match). Tests `tests/tools/convert-verify.test.mjs` (pass case + tampered manifest fails). Agent convert guide updated. Remaining W6.4: browser part (600 frames 0 errors, SSIM@60/600, paired bench converted ≤ +10%) and W6.5 fixture corpus.
- 2027-01-02 P1.5 (slice) DONE: `kernel/ecs/assets.blood` — AssetId registry over a caller-provided f32 table (layout `HDR(8)|GEN|KIND|STATE`, handle = gen*cap+slot+1; states FREE/LOADING/LIVE/FAILED): `init/register/is_valid/is_live/kind/state/set_state/release/live_count`; generation-checked handles survive slot reuse (stale handles rejected; full table returns 0). Test added (74/74 total). Not yet exported through ABI (dead-code eliminated: kernel bytes unchanged 84,412) — host wiring/export lands with the asset pipeline task. Bug lessons: handle decode must use `(h-1) % cap` for slot and `(h-1)/cap` for gen; `is_live` requires ST_LIVE while `is_valid` covers LOADING/FAILED too; Blood locals are mutable by default (no `let mut`).
- 2027-01-02 W7.3 (2nd recipe) DONE: `examples/agent-recipes/changed-ticks/` + `docs/agents/cookbook/changed-ticks.md` — states via `ecs.setState/getState`, run_if_state gating, spawning every 30 frames while Playing (cap 120), state toggle every 240 frames, change-tick probe via `ecs.tick`. Browser: 143 frames in 12 s, err null, entities 45, records 45, state 1, spawnedTotal 45, calls 3. Doctest 31/31 (9 docs). Remaining W7.3: further recipes (OrbitControls, GLTF, characters, custom passes...).
- 2027-01-02 P1.1 (slice) DONE: `kernel/ecs/app.blood` — App/Plugin registry over a caller f32 table (`floats(cap)=8+2*cap`; `init/add/count/has/set_enabled/is_enabled/enabled_count`; id 0 reserved, duplicates rejected, enable toggles) + manifest `[[plugin]]` (name + systems validated against declared systems, duplicates rejected) → generated `kernel/ecs/gen/plugins.blood` (`PLUGIN_COUNT`, `PLUGIN_<Name>`, `register_builtins(mut a, cap) -> u64`, `plugin_systems(id) -> bitmask`); core plugin declared with the 4 kernel systems. Test added (75/75). Agent docs regenerated (Plugins section). Not yet ABI-exported (DCE: kernel bytes 84,412 unchanged); host wiring + plugin-gated systems land with the next P1 step. Remaining P1.1: App struct/runner integrating plugins with schedule dispatch and host.
- 2027-01-02 W6.5 (slice) DONE: `scripts/convert-corpus.mjs` — converter report sweep (report mode, read-only, temp out dirs) over the 5 vendored three.js games → auto/manual scorecard: games-fps 61.2% (147 uses; manual: MorphTargets, PhysicsAddon, SkinnedMesh, AnimationMixer), cannon-fps 28.6% (49; PhysicsAddon — mostly inline GLSL/SHADER chunks), turbo-tour 92.3% (405; r170 build, CSP+serviceWorker flags; manual: onBeforeCompile, ShaderMaterial, Sprites, Reflection), catapult-blade 100% (472), sunny-meadow 95.5% (112; Audio, ShaderMaterial, Reflection). Saved bench/results/2027-01-01-convert-corpus.json; added `convert_corpus` agent-eval task (13 tasks). Games manifests still 7/7 ok. Remaining W6.5: verify harness per fixture (browser) + B0/B1 SSIM bench suite.
- 2027-01-02 P1.1 wiring DONE (ABI 27→28): exports `wl_app_init`, `wl_app_register_builtins`, `wl_app_set_enabled`, `wl_app_is_enabled`, `wl_app_enabled_count` (slices cross as ptr+len — host `appInit(w, cap)` passes `(ptr, floats, cap)`); `enabled_count` clamps count to slice capacity (cap 0 safe). Mirrors: `wl_version()=28`, wl.js VERSION 28 + `appInit`, wl_wgpu VERSION 28, docs/ABI v28 rows, abi-contract **60/60** (34 exports incl. 12 app assertions), agent docs regenerated (--check-release ok ABI 28). Kernel 84,412→87,182 B (≤96 KB); tests 75/75; pins/checksum/goldens unchanged; manifests 7/7. Still kernel-only gating: plugins are not yet consulted by schedule.run (plugin disable does not skip systems yet).
- 2027-01-02 P1.1 gating DONE (kernel): `GameState` resource gains `plugin_mask` (stride 1→2; SUM_RES 12→13; host resFloats 64 unchanged); `state.PLUGIN_MASK_FLAG = 2^23` (f32 24-bit mantissa: flag|bits exact only below 2^24 — first tries with 2^31/2^24 silently lost the core bit, caught by the new gating test), `state.plugin_mask/set_plugin_mask`; `app.mask(a, cap)` builds `FLAG | Σ 2^(id-1)` for enabled plugins and `app.apply_to_state(a, cap, r)` copies it into GameState. Generated `sys_run_if` gates every system owned by a plugin (`[[plugin]] systems`): explicit mask with bit clear → skipped; mask 0 = default all enabled (back-compat). Test: core disabled → schedule.run returns 0, entity unchanged; re-enabled → 4; mask 0 → 4. **76/76**, kernel 87,519 B, abi-contract 60/60 (34 exports), pins/checksum/goldens unchanged, manifests 7/7, docs regenerated (--check-release ABI 28). Host wiring: `appInit(...).applyToState(ecs)` not yet added — next micro-step.
- 2027-01-02 P1.1 host wiring DONE (ABI 28→29): export `wl_app_apply_state(a, cap, mut r) -> f32` (calls app.apply_to_state); host `appInit(...).applyToState(ecs)` passes `(ptr, floats, cap, ecs.ptrs.rp, ecs.lens.resFloats)`; root test enables core before applying and restores mask 0; abi-contract 69/69 (35 exports; plugin gating through the ABI: core disabled → 0 systems, re-enabled → 4) — coverage list updated. Mirrors: wl_version 29, wl.js VERSION 29, wl_wgpu 29, docs/ABI v29 rows + resources 8+13, agent docs regenerated (--check-release ABI 29). Kernel 87,519→88,339 B, tests 76/76, pins/checksum/goldens unchanged, manifests 7/7. P1.1 complete for kernel+host (dynamic plugin install API beyond manifest remains a future enhancement).
- 2027-01-02 P1.5 wiring DONE (ABI 29→30): 8 exports `wl_asset_init/register/set_state/state/kind/is_live/release/live_count` over the `8 + 3*cap` slice; host `assetInit(w, cap)` + `ASSET` state constants (granted: loads via `load(kind)` helper set LIVE). Mirrors: wl_version 30, wl.js VERSION 30 + assetInit, wl_wgpu 30, docs/ABI v30 rows, agent docs regenerated (--check-release ABI 30), contract **86/86 (43 exports)** incl. generation-reuse, stale-handle set rejection, double release, full table, cap 0; root native test exercises the 8 exports. Kernel 88,339→**93,053 B** — only ~5.2 KB headroom under the documented 96 KB gate (gate was user-pending; next kernel growth must either shrink code or require the user's explicit sign-off on a higher gate). Tests 76/76, pins/checksum/goldens unchanged, manifests 7/7.
- 2027-01-02 SIZE AUDIT: `bench/size.mjs` now records wasm section breakdown (type/import/func/export/code/data/custom). Kernel at ABI 30: 93,053 B raw; **code section 90,840 B (97.6%)**; no name/custom bloat; no wasm-opt available locally; build already `--opt 2` (downgrading to `--opt s` shrinks a lot but costs ~30% CPU — rejected, perf verdicts matter). **Budget status: raw 90.9 KB of 96 KB gate MET (~5 KB headroom); gzip 32.4 KB vs 32 KB gzip budget NOT MET (regressed from 30.1 KB before ABI 27-30 ECS growth).** Both budgets derive from the same user-pending 64→96 KB gate decision. No gate raised; reported as open budget decision. Trimming candidates if needed: legacy path dedupe, generated query variant pruning (count/changed variants only when referenced), moving ABI wrappers into fewer exports.
- 2027-01-02 DECISION (user, explicit): kernel raw/gzip size budgets may grow — **performance is the only gate**. Gates updated: `scripts/build-kernel.sh` raw 96 KB → **160 KB**; `bench/size.mjs` gzip 32 KB → **48 KB** (raw budget key renamed kernel_le_160kb). Kernel at ABI 30: 93,053 B raw / 32.4 KB gzip — both MET now. Lift any size concerns for P2/P3 work; keep verifying paired+drain perf numbers.
- 2027-01-03 P6.3 (slice) DONE (ABI 30→31): `world.snapshot(w, cap, out, out_cap)` / `world.restore(mut w, cap, src, src_cap)` (copies the full world region; refuses short buffers and bad header magic; restore is a straight copy so header/frame/alive count/generations/free list/columns/has/tick all round-trip together); exports `wl_world_snapshot(w, cap, out)`, `wl_world_restore(w, cap, src)`; host `ecs.snapshot()` → Float32Array and `ecs.restore(snap)` (uses scratch f32 + refreshViews). Kernel test (77/77): despawn+overwrite after snapshot → restore → alive count, values and tick stamps all come back; corrupt magic refused, world untouched; short buffers refused. Contract 95/95 (45 exports) incl. ABI-level snapshot/restore + refused-buffer cases; root native test snapshots. Mirrors: wl_version 31, wl.js VERSION 31, wl_wgpu 31, docs/ABI v31. Kernel 93,053→94,918 B (gate 160 KB), pins/goldens unchanged, manifests 7/7, docs regenerated (--check-release ABI 31). Remaining P6: audio/physics adapters, WebXR, inspector HUD, npm package.
- 2027-01-03 P2.1 (kernel part) DONE: RenderExtract header VERSION 2→3 with a **phase list**: header `[ver=3, alive, records, opaque, transparent, overlay, 0, 0]`; records grouped opaque → transparent → overlay; phase derived from Visibility.flags bits (bit0 visible, bit1 transparent, bit2 overlay; priority overlay > transparent > opaque); `extract.phase_of(flags)` helper; `emit_phase` writes one bucket per pass using direct column reads (no per-record world.get calls — likely cheaper than the old path; verify with ecs micro/extract timing later). Host `ecs.extract()` now returns `{n, count, rec, phases:{opaque,transparent,overlay}}`. Root test expects VERSION 3; contract 95/95 (extract header v3 checks); docs/agents generated extract description updated; --check-release ABI 31 ok. Kernel 94,918→95,218 B; tests 77/77; pins/goldens unchanged; manifests 7/7. Host phase execution (drawing opaque/transparent/overlay slices + post[]) still pending — current consumers draw records in order, which is already phase-grouped.
- 2027-01-03 P2.1 kernel test added: phase grouping proven — spawn order overlay/opaque/transparent/transparent → header counts opaque=1 transparent=2 overlay=1, records emitted in order 22(opaque),33,44(transparent),11(overlay), sum==total; hidden entity (MeshRef.visible=0) removed → opaque bucket 0. 78/78 tests; kernel 95,218 B; pins/checksum/goldens unchanged.
- 2027-01-03 P2.1 HOST DONE: `host/web/wl.js` exports `mirrorExtract(w, ex, ids, phase?)` — consumes RenderExtract v3 phase buckets in order (opaque → transparent → overlay; optional single-phase draw) and mirrors records to host draws (spawn once per record index, then setPos/setQuat/setScale). Both recipe fixtures (`hello-ecs`, `changed-ticks`) switched to it (verified 213 frames / 200 records / 3 calls and 225 frames / 48 records / 3 calls, err null). Agent api index regenerated (host exports include mirrorExtract). Post[] pass list and per-phase GL state still future work.
- 2027-01-03 bench/ecs.js now measures **wl_extract** too (P2.1 phase-bucket emit; entities given Transform+MeshRef+Visibility first): N=10k extract med **0.185 ms** (10,000 records emitted), N=100k **1.876 ms** (100,000 records); schedule unchanged (10k 0.178 ms med, budget ≤0.35 MET; 100k 1.806). Results saved to bench/results/2027-01-01-ecs-micro.json. Note: extract is O(cap) with 3 phase passes (one per bucket) — 10k extract ≈ same cost as the 4-system schedule step; still cheap vs a frame budget but a candidate for a single-pass emit if it ever matters.
- 2027-01-03 W5.3 template DONE: `templates/minimal/{index.html,game.js}` (browser-verified hello-ecs scene; name/title placeholders; host import `../../host/web/wl.js` assuming `games/<name>/` layout); `weblood new <name> [--out]` now copies the template (runnable page + game loop) in addition to components.toml/src/main.blood/README and runs gen_ecs --dir/--check. CLI test asserts index.html/game.js created + name substitution. Remaining W5: fps/platformer templates, dev/build/test commands, inspector HUD.
- 2027-01-03 P2.1 note (per-phase GL state investigation): the legacy drawlist path already has the full transparent pass (`_drawTransparent` at wl.js:1184 — back-to-front sort, depthMask(false), blend modes normal/additive/multiply/subtract, depthMask(true) restore) and post/bloom chains, but the ECS `mirrorExtract` path draws through per-object `spawn/setPos/setQuat/setScale` calls that carry no blend/depth state. Implementing per-phase GL state on the ECS extract path therefore needs host pass hooks (begin/end transparent on `w`, or an ECS-side drawlist build) rather than just reordering records. `wl_wgpu.js` binds no wasm at all today (no `wl_*` symbols) — P2.3 means adding a full ECS/extract binding there, not a small port. Next step stays P2.2 (K8 shader-family split — load/TTF only, doesn't touch ECS) or P1.6 behind a flag.
- 2027-01-03 P2.1 ABI test added: contract now spawns overlay/opaque/transparent entities through the real ABI and asserts `wl_extract` emits 3 records in phase order (22 opaque, 33 transparent, 11 overlay) with header counts 1/1/1; hiding the opaque entity (MeshRef.visible=0) yields opaque 0 / transparent 1 / overlay 1. Contract 112/112 (45 exports). P2.1 verified at kernel, ABI and host (mirrorExtract) levels.
- 2027-01-03 W7.3 (3rd recipe) DONE: `examples/agent-recipes/orbit-camera/` + `docs/agents/cookbook/orbit-camera.md` — `wl_controls.OrbitControls` (drag rotate, wheel zoom, right-drag pan, autoRotate, damping) driving `w.setCamera(controls.eye(), controls.target, ...)` + `mirrorExtract` over ECS entities (60 crates). Browser: 77→139 frames in 3 s, err null, entities 60, records 60, calls 3, tris 406, eye `[5.89,3.09,6.07]`→`[8.32,3.09,1.52]` (autoRotate confirmed). Doctest 32/32 (10 docs).
- 2027-01-03 P2.1 perf: extract emit rewritten from 3 phase passes to 2 passes (count per phase, then write into per-phase cursors: opaque 0, transparent c0, overlay c0+c1). Node bench (iters 40): extract 10k **0.185→0.168 ms**, 100k **1.876→1.703 ms** (~9% faster); schedule unchanged (10k 0.183 ms, budget ≤0.35 MET). All phase tests (kernel grouping, ABI order/counts/hidden) pass 78/78, contract 112/112; kernel 95,218→95,753 B.
- 2027-01-03 P2.2 investigation: shader programs are compiled eagerly across `host/web/wl.js` (main program ~line 258; line overlay 1300/1362; post/bloom 1988/2090/2179/2291/2495/3101/3865 — 10 compile sites). K8 lazy family compile is a broad restructure of init: every site must become lazy-on-first-use while keeping the default GL golden (`0xd6939835f4fba2af`) bit-identical, and load/TTF proves only in headed Chrome (headless timing is noisy per plan §8). Verdict: do not attempt as a drive-by edit; needs a dedicated pass with headed measurements before/after. Recorded so the next session starts with the site list.
- 2027-01-03 W5.3 template #2: `templates/orbit` (verified orbit-camera recipe, `__NAME__`/`__TITLE__` placeholders); `weblood new <name> --template minimal|orbit` (unknown template → exit 2); CLI test covers both templates + name substitution + bad template.
- 2027-01-03 W5 test command: `weblood test` runs the fast gates in one shot (blood test, abi-contract, gen_ecs --check, gen-agent-docs --check-release, gen-llms --check, doctest --fast) with per-step ok/FAIL output and exit 1 on any failure; agent README 1b updated. Remaining W5: `dev`/`build` commands, fps/platformer templates, inspector HUD, pack-core.
- 2027-01-03 W5 build/dev commands: `weblood build` (runs scripts/build-kernel.sh, inherits exit code), `weblood dev [--serve]` (prints server command + recipe/ECS demo URLs; --serve starts `python3 -m http.server 8131` in repo root). CLI test covers help entries + dev output. Remaining W5: fps/platformer templates, inspector HUD, pack-core.
- 2027-01-03 note: `docs/agents/api-index.json` embeds the kernel size (sizeBytes) so it must be regenerated after every kernel build; `weblood test` now runs `gen-agent-docs --check` (file drift: api-index + api/*.md) in addition to `--check-release` (ABI version consistency). Committed the regenerated index (95,753 B).
- 2027-01-03 P6.5 (slice) DONE: `host/web/wl_hud.js` `InspectorHud(w, ecs)` — DOM overlay (opt-in): frames + fps EMA, live entities, extract counts with phase split, render calls/tris, JS heap; refresh every 10 frames; `destroy()`. Recipe fixture `examples/agent-recipes/inspector/` + `docs/agents/cookbook/inspector.md`. Browser: 195 frames err null; HUD text `frames 190 fps 25.8 / entities 200 / extract 200 (o200 t0 v0) / calls 3 tris 1620 heap 2.3MB`. Remaining P6.5: per-entity inspector table with selection, toggle UI.
- 2027-01-03 P6.5 entity table added: `InspectorHud(w, ecs, { entities: 8 })` lists the first N extract records (`#i m<mesh> (x,y,z) <phase>`; `entities: 0` disables). Browser-verified on the inspector recipe: table shows `#0 m0 (3.00,-0.50,0.00) opaque` … `#7 m1 (5.66,0.40,1.27) opaque` (tris 1680, 191 frames err null). Remaining P6.5: selection/detail panel, toggle UI.
- 2027-01-03 P6.5 toggle+select: InspectorHud `toggleKey` (default `h`, case-insensitive; null disables; listener removed on destroy) and `setSelect(i)` row marker ` *`. Browser-verified toggle shown→hidden→shown on the inspector recipe (181 frames err null). Remaining P6.5: click-to-select wiring on a rendered list.
- 2027-01-03 W5.3 template #3: `templates/inspector` (verified inspector recipe with InspectorHud); `weblood new --template minimal|orbit|inspector`; CLI test covers all three templates + name substitution.
- 2027-01-03 P6.5 keyboard selection: ArrowDown/ArrowUp cycle `InspectorHud.select` (-1 = none, clamped to live row count; `opts.navKeys: false` disables), `getSelect()`. Browser-verified: ArrowDown → `#0 m0 (3.00,-0.50,0.00) opaque *`, ArrowDown → `#1 m1 (3.40,-0.20,0.11) opaque *`, ArrowUp×2 → no selection. Remaining P6.5: mouse/click selection + detail panel.
- 2027-01-03 P1.6 (building block) DONE: `host/web/wl_scene_bridge.js` `SceneBridge(ecs)` — diffing importer from a plain three-like object list (`key/mesh/material/pos/quat/scale/visible/flags`) to ECS entities: spawn from Crate prefab with only non-default transform writes, per-field diff writes through `ecs.set` (change ticks only for real changes), despawn removed keys, `stats{spawned,updated,despawned,fieldsWritten}`, `count()`, `handle(key)`. Fixture `examples/agent-recipes/scene-bridge/` + cookbook doc. Browser: 28 moving crates → 28 entities/records, 56 fields written/frame (x+z only), 30 spawned / 2 despawned, 269 frames err null, calls 3. Not yet wired into the shim (`_syncMesh`) — that hookup behind a flag + games soak/goldens is the remaining P1.6 work.
- 2027-01-03 P1.6 hook-point analysis (for the shim wiring pass): `games/three-compat/three.module.js` syncs meshes in `_syncMesh(o, seen)` (lines ~1265–1306): early-outs for `name==='sky'`, `renderOrder<=-999`, `visible===false`, bisect-debug localStorage flags (`nobasic/noterrain/onlyterrain/nosky`), `_gap` on `ls.maxmesh` cap, mesh id from `_meshIdFor(geometry, material)` (`<0` → skip), `w.spawn(id, x, y, z, 1)`, then per-object dirty fields `_lpx/_lpy/_lpz`, `_lq0.._lq3`, `_lsx/_lsy/_lsz` gating `w.setPos/setQuat/setScale`; special `sf` (ShaderMaterial with `cameraPosition`) overrides transform with camera pos/identity; `seen.add(o)`, then presumably hide/despawn for unseen in `_sync`. An ECS importer must keep: the early-out semantics, the `_gap` reporting, per-field diffing (it already exists via `_l*`), and the hide path (`w.setScale(ent,0)` → for ECS: MeshRef.visible=0 or Visibility flag), with the flag default-off and `__threeCompat.cam`/golden checks per game. This is a dedicated pass; `SceneBridge` (shipped 0a30796) provides the diffing/entity lifecycle half.
- 2027-01-03 ABI 31 shim-game regression check (browser, play pages on :8131, shim unchanged): games-fps **619 frames, 0 errors, 0 gaps, abi 31**; cannon-fps **731 frames, 0 errors, 0 gaps, abi 31** — the ≥600-frames-0-errors gate holds for the two demanding three.js games after the ABI 25→31 host/ECS growth. (turbo/catapult/sunny not re-run this pass.)
- 2027-01-03 ABI 31 shim-game regression check completed: games-fps 619f 0err 0gap · cannon-fps 731f 0/0 · catapult-blade 775f 0/0 · turbo-tour 545f in 42 s 0/0 (slower scene, not yet 600 in window) · sunny-meadow 665f 0err **3 gaps** (documented PointsMaterial approximations: opacity→point alpha, additive blending mapped, size treated as pixels — informational gaps, not errors) via direct URL because no play-weblood-sunny.html existed; added a play-weblood-sunny.html redirect (same pattern as turbo) so the standard play URL works. Manifests still 7/7 (wrapper is repo-root, not games/**). turbo-tour needs a longer soak window to cross 600 frames on this machine.
- 2027-01-03 turbo-tour soak completed: **652 frames in 55 s, 0 errors, 0 gaps, abi 31** — now all five shim games have ≥600-frame runs at ABI 31 (games-fps 619, cannon-fps 731, catapult-blade 775, turbo-tour 652, sunny-meadow 665 direct with 3 documented PointsMaterial gaps).
- 2027-01-03 P1.6 (shadow import, opt-in) DONE: `games/three-compat/three.module.js` — with `?ecs=1` the renderer lazily creates `wl.ecsInit(w, 4096)` + `SceneBridge` and after each `_sync` mirrors every synced mesh (`this._objects`) into ECS entities (`_syncEcsShadow`, stable key per object via WeakMap, pos/quat/scale/visible/flags), publishing `__threeCompat.stats.ecs = {entities, spawned, despawned, fieldsWritten, alive}`. Default (no flag) path is unchanged. Browser on games-fps: default → 420 frames, 0 errors, 0 gaps, no `stats.ecs`; `?ecs=1` → 986 frames, 0 errors, 0 gaps, **101 entities spawned/alive** (matches 101 synced meshes). Shadow only — rendering still uses the legacy host path; switching `mirrorExtract`/extract to drive draws (and dropping the per-object setPos path once A/B goldens prove equal) is the remaining P1.6/P5.1 work.
- 2027-01-03 P1.6 shadow import second game: cannon-fps `?ecs=1` → 926 frames, 0 errors, 0 gaps, **13 entities spawned/alive** (matches the 13 synced meshes of the interior scene), fieldsWritten 21 over the run (static scene — only a few moved). Shadow import verified on both demanding games; default (no flag) path remains untouched.
- 2027-01-03 P1.6 shadow step 2: shadow entities now carry the real mesh id (`_meshIdFor` cached per object as `o._ecsMesh`), and each frame `_syncEcsShadow` also runs `ecs.extract()` publishing `stats.ecs.extract = {count, opaque, transparent, overlay}`. Browser games-fps `?ecs=1`: 493 frames, 0 errors, 0 gaps, 101 entities, **extract count 101 (opaque 101, transparent 0, overlay 0)** — the RenderExtract pipeline produces records for a real game scene through the shim shadow. Draws still use the legacy path (remaining P1.6/P5.1: switch draws to these records + goldens).
- 2027-01-03 P1.6 shadow step 2 verified on cannon-fps: `?ecs=1` → 526 frames, 0 errors, 0 gaps, 13 entities, **extract count 13 (opaque 13)** — RenderExtract produces records for both demanding games' real scenes through the shim shadow (games-fps: 101/101). Shadow path complete for both games; draw-path switch remains.
- 2027-01-03 §15 e2e (offline slice) DONE: `scripts/e2e.mjs [--json] [--fast]` runs deterministic levels and writes bench/results/<date>-e2e.json — L0 kernel build, L1 blood test, L2 ABI contract, L3 doc drift/doctest/walkthrough, L4 pins (checksum+golden+tests), L5 game manifests, L6 determinism (hash 600 + check-sums + replay), L7 tool tests (CLI/scan/three/convert/verify/matrix), L8 agent-eval grader (4 fast gate tasks), L9 budgets (size + ECS micro 10k ≤0.35 ms). Run: all levels pass (incl. L6, L8). Remaining L10–L12: browser page-loads/play URLs, shim-game 600-frame soaks, paired-suite + games-bench spot checks, release-e2e packaging.
- 2027-01-03 §15 L10/L11 browser evidence archived in bench/results/2027-01-01-e2e-browser.json: L10 all six ECS pages load and advance with err null and entities==records (28-ecs-world 157f/1200, hello-ecs 143f/200, changed-ticks 128f/45, orbit-camera 141f/60, inspector 154f/200, scene-bridge 112f/29, calls 3); L11 five shim games ≥600 frames 0 errors at ABI 31 (sunny-meadow 3 documented gaps). Browser levels are probe-collected (CDP), not part of the offline scripts/e2e.mjs run; L12 release-e2e packaging still open.
- 2027-01-03 §15 L12 DONE (offline slice): `scripts/release-e2e.mjs` — runs scripts/e2e.mjs (L0-L9), checks the ABI version mirrors agree (kernel `wl_version()` == host `wl.js` VERSION == docs/ABI.md) and that `host/web/wl_wgpu.js` inherits it dynamically (`import { ABI } from './wl.js'` + `w.e.wl_version()` — it has no own VERSION constant; earlier per-bump edits to it were no-ops and are superseded by this dynamic check), verifies 22 required release artifacts exist, and enforces the 160 KB kernel gate. Result: **25/25 checks pass**, ABI 31, kernel 95,753 B; saved bench/results/2027-01-01-release-e2e.json. L12's remaining part is packaging/distribution (npm pack-core) which depends on W6.6/P6.6.
- 2027-01-03 W5.3 templates #4/#5 DONE: `templates/fps` (PointerLockControls + WASD via wl_controls `update(dt, keys)` + ECS crate arena; verified 204 frames, 48 entities/records, calls 3, pos [0,1.6,8], yaw 3.142, err null) and `templates/platformer` (2D camera, gravity/jump/one-way platform landing in JS, ECS platforms + JS player appended as an extra opaque extract record; verified 263 frames, 5 platforms, player lands at y=0.65 on platform 0, D moves x -3→0.98, Space jump y 0.65→1.93→0.65 with jumps=1). Real bug caught by the browser test: Space sets `keys[' ']` — jump initially checked `keys.space`; fixed. `weblood new --template minimal|orbit|inspector|fps|platformer`; CLI test covers all five + name substitution. Remaining W5: inspector HUD in `dev` docs, pack-core (needs W6.6).
- 2027-01-03 USER-DIRECTED DELIVERABLE: game + Bevy comparison + desktop.
  - Game: `examples/game-cube-rush/` — playable weblood ECS game (Arrow/WASD steering, kernel `drag_velocity`+`move_posvel` simulation, 3 gems + 2 chasing enemies, 3 lives + 1.5 s invulnerability, 60 s timer, R restart, best score in localStorage; `__demo` probe). Browser-verified: player moves right x 0→6.83, up z 0→−4.7, survives a hit (lives 2, play continues), err null. Real gotchas fixed during bring-up: `move_posvel` writes `Position` (comp 9) while RenderExtract reads `Transform` (comp 0) → game syncs Position→Transform each frame; enemies could spawn on the player and hit every frame → far spawn + invulnerability.
  - Bevy comparison (pins: **bevy_ecs 0.19.1**, the version cached locally; offline build): `bench/bevy-ecs-sched/` (Rust crate, release opt3/lto/cgu1) vs weblood kernel state-0 schedule (3 systems, Node-direct wasm), matched workload 10k/100k entities. Result: Bevy **0.0358 ms** @10k / **0.2599 ms** @100k med; weblood **0.1182 ms** @10k / **1.1877 ms** @100k med → Bevy wins by 3.3× / 4.6× on this pure ECS-compute micro (honest loss; cause: O(cap) slot-scan queries vs Bevy dense archetypes; fix = P7/W1 dense active lists). Artifact: bench/results/2027-01-03-weblood-vs-bevy-ecs.json. Scope: CPU ECS only — no GPU/render/full-game Bevy app yet.
  - Desktop: `desktop/cube-rush/main.swift` + `scripts/build-game-desktop.sh` → `dist/desktop/CubeRush.app` (native macOS WKWebView shell that starts `python3 -m http.server 8131` for the repo root and opens the game; reuses an already-running server). Smoke test `--smoke` in the real app: **232 frames, err null, state play, entities 6, records 6, calls 3**, HUD `score 0, time 56.1s, lives ♥♥`. Play: `open dist/desktop/CubeRush.app`.
- 2027-01-03 PSX game deliverable (in progress): assets/psx/ = 17 CC0 GLBs (Vuena free-game-assets-mega-starter-cc0: blocky hero/wizard/pirate/zombie, ghost, skeleton, pumpkins, jack-o-lantern, gravestones, skull, candles, barrels, crate, chair, vhs, note) + ASSET provenance. Engine fix (real bug): host/web/wl.js multi-GLB texture retention — each loadGltfData uploaded doc images at slots 1..n overwriting earlier GLBs' textures and material base slots; added `_glbTexBase` (textures upload at base+1+i) and base-slot derivation from md.base + texBase for base/AO/emissive/normal/MR slots. Verified: 17 GLBs → 29 textures retained (was 2). UNRESOLVED: BlockyPalette materials (emissiveFactor[1,1,1]+emissiveTexture+baseColorTexture, doubleSided) render flat white in our engine (barrel/px_* textured fine); emissive off makes no difference → likely palette UV/base-texture sampling; needs investigation. Game page examples/psx-night-haunt/ renders scene (22 meshes, 19 props, 5 NPCs, 4 candle lights, sun shadow, fog, bloom, ACES; calls 38, tris 90k) but colors wrong until palette issue fixed. NOT DONE YET: Bevy 0.19.1 full app with same scene (must confirm offline build of bevy_render/bevy_winit), identical gameplay, screenshot/parity check, perf comparison.
- 2027-01-03 PSX bring-up round 2 (host fixes, all browser-verified): (1) emissive maps on BlockyPalette materials (emissiveFactor[1,1,1]+emissiveTexture) sampled white and blew out the surface → loader now drops emissive map+factor on such materials until the emissive-texture sampling path is fixed (base palette + lights now show, gravestone "REST IN PEACE" legible); (2) **shadows + bloom was black**: the sun-shadow pass inside render() ended with `bindFramebuffer(null)`, redirecting the main pass away from the render target so the bloom chain composited an empty RT — fixed to restore `this._rtTarget.fbo` (and its viewport) when a target is active. Default scene now renders with sun shadows + 4 candle point lights + fog + ACES + bloom, 38 calls / 90,284 tris, 0 errors. OPEN: skinned characters (hero, zombie, ghost, skeleton, wizard, pirate — glTF skins/JOINTS_0) are not rendered (invisible in minimal probe too); Bevy 0.19.1 twin app, screenshot parity, perf comparison still to do.
- 2027-01-03 PSX hero/NPC step: skinned glTF renders only through `w.hero(mesh, scale)` (kernel single global bone palette + wl_step anim evaluate) — verified with blocky_01_hero: full palette colours (skin/hair/blue shirt/face), animated. Since only ONE skinned character is supported, NPCs are non-skinned PSX haunts in the weblood build (jack-o-lanterns/skulls/pumpkin patrolling + chaser); the rigged NPC GLBs (zombie/ghost/skeleton/wizard/pirate) stay in assets/psx for the Bevy twin. Engine gap logged: per-entity skinned palettes (multi-skin ECS) would be needed for rigged NPCs in weblood. Game now: 28 calls, 65,108 tris, 0 errors with hero + haunts + 4 candle lights + sun shadow + fog + ACES + bloom. Still open: Bevy 0.19.1 twin app (same scene incl. rigged NPCs), screenshot A/B parity, perf comparison.
- 2027-01-03 BEVY TWIN RUNNING: `bench/psx-night-haunt-bevy` (Bevy 0.19.1, default features, release; pinned crate = 0.19.1). Same 17 GLB assets (+ hero), identical PROPS table, candle lights, camera (fov 55°, eye [0,5.6,9.7]→[0,1.35,1.5]), DistanceFog linear 12–26, TonyMcMapface tonemap, Bloom::NATURAL, moon DirectionalLight 260 lux + cascaded shadows, GlobalAmbientLight brightness 26, 4 PointLights 2600. Bevy 0.19 API notes: glTF scenes spawn via `WorldAssetRoot(Handle<WorldAsset>)` (needs bevy_world_serialization), bloom at `bevy::post_process::bloom::Bloom`, Exposure at `bevy::camera::Exposure`, Projection as `Projection::Perspective(PerspectiveProjection{..})` component, AssetPlugin.file_path needed absolute (resolves next to exe otherwise); default features needed (trimmed feature set panicked "unregistered type" in world_asset_spawner); bevy_image needs zstd_rust if trimmed. Verified screenshot: night scene, RIP gravestones, blue-shirt skinned hero, skull, pumpkins, crates, warm candle lights, moon shadows, fog — colours correct (palette comes from emissiveTexture, which explains our weblood white/emissive-map bug to fix next). Steady-state avg frame 15.60 ms (frames 300-420, 1280x720, no-vsync requested; vsync may still cap). STILL OPEN: fix emissive-texture sampling in weblood (palette colours), rigged NPCs parity (weblood multi-skin), identical-scene A/B evidence (screenshots + camera + hashes), paired perf numbers.
- 2027-01-03 palette investigation (no visual fix yet): UV dump shows palette atlases are sampled in a top band (hero u 0.031..0.969, v 0.031..0.156; gravestone u 0.406..0.656, v 0.156), i.e. solid colour cells, not white. Tested & ruled out: texture filtering/mipmaps (nearest filter → still pale), GL upload V-flip (added opt-in `w.setGltfFlipY(false)`; unflipped upload → unchanged, barrel text went wrong → default flipY=true is correct for glTF here), material binding (forced colour works), texture slot mapping (29 textures, slots verified). Conclusion: the PSX palette colours in Bevy come from the emissive texture (emissiveFactor [1,1,1] × emissiveTexture), which our shader path renders white (unbound/badly-sampled emis slot) — that is what must be debugged next (compare `_bindMaterial` unit 5 sampling / `d.maps.emis` vs `matExtra.emisSlot`; check shader emissive term). `setGltfFlipY` kept as a default-true opt-in (legacy path unchanged).
- 2027-01-03 palette root cause narrowed: `blocky_palette_emissive` PNG is **fully black (0,0,0)** → Bevy's PSX colours come from the BASE palette atlas (`blocky_palette.png` 256×256 = grid of colour cells incl. many near-white cells; UVs sample a top band v 0.03..0.16 for hero, u across). Our weblood render shows near-white → base `texture(u_tex, xuv)` is sampling the wrong cells for palette UVs (not emissive; emissive is black). Ruled out: mip/filter, upload flip (setGltfFlipY(false) → unchanged), slots (29 textures correct), material binding. Next concrete debug: in the standard shader output `texture(u_tex, xuv)` unlit as the colour, and inspect the exact `xuv`/UV attribute values the kernel loads (check whether UVs arrive unscaled/flipped/zero for these meshes; compare against glTF TEXCOORD_0 dump u 0.031..0.969, v 0.031..0.156). Experimental emissive re-enable was reverted (unverified, regressed to white).
- 2027-01-03 palette debug round 3 (no fix, narrowed): kernel-loaded UVs are CORRECT (hero u 0.156..0.344 v 0.031; gravestone u 0.406..0.656 v 0.156 — matches glTF dump; note vertex offsets read at `geo[vo]` absolute, stride 8 floats: pos,normal,u,v at +6,+7). But rendered output is a CONSTANT texel per material: default flip → flat near-white, `setGltfFlipY(false)` → flat blue for ALL palette meshes, while px_barrel (full-range UV 0.003..0.997) samples correctly. So the shader's `xuv` is not varying with the vertex UV for these meshes (or samples one fixed texel); next: output `xuv`/`a_uv` as colour in a debug shader variant to see what the fragment stage receives.
- 2027-01-03 palette root cause CONFIRMED by pixel proof: palette PNG sampled at glTF UV row directly (unflipped) has the real colours — hero v=0.031 row: (247,200,150) skin at u=.03, (36,52,120) blue at u=.22; gravestone v=0.156 row: (31,184,166) teal at u=.41, (216,34,46) red at u=.64 — while the vertically-flipped row (v=0.969 / 0.844) is MAGENTA (255,0,255) filler. So glTF images must be uploaded UNFLIPPED (top-left origin); our default UNPACK_FLIP_Y=true was sampling the magenta gutter → white/pale after lighting. `examples/psx-night-haunt/game.js` now calls `w.setGltfFlipY(false)`. NOTE: host default kept flip=true (legacy/shim pages rely on it); fix candidate = make glTF loader default unflipped and audit legacy pages. After switching, weblood still renders washed/pastel under the night lighting (28 calls/65k tris, 0 errors) — second factor to investigate next: exposure/light intensities (ambient 0.22 + moon 1.35 + ACES 1.05 vs Bevy 260 lux / 26 ambient) and/or the standard-shader base sample under tone mapping; compare unlit `texture(u_tex,xuv)` vs Bevy albedo.
- 2027-01-03 lighting tune (examples/psx-night-haunt): exposure 1.05→0.85 ACES, ambient (0.22,0.24,0.34)→(0.07,0.08,0.12), moon intensity 1.35→0.55, candle point lights 11→6 / range 7.5, bloom threshold .6 / intensity .7 → night mood restored, coloured objects visible (pumpkin orange, crate pink, candles glowing; 28 calls / 65k tris / 0 errors). REMAINING: each palette mesh renders ONE flat palette cell (hero uniform blue-grey, stones grey-blue) instead of per-face colours — vertex UV variation is not reaching the fragment sample even though geo UVs are correct (hero u .156..344 v .031) and upload flip is now glTF-correct (magenta proof). Next: inspect `u_uvB`/`uvX` uniform values + `a_uv` attribute binding (location 4, offset/stride) on the live page — likely uvX repeat=0 or the vertex attrib pointer for palette meshes.
- 2027-01-03 PSX PALETTE BUG SOLVED: single-asset trace rendered gravestone correctly (unlit+nearest, unflipped) → multi-load wipe confirmed: `_growGeo`/geo grow re-invokes `initGL()`, which did `this.textures = [wt]` (reset to white default), wiping every earlier GLB's uploaded textures while `_glbTexBase` kept advancing → only the last doc's texture existed, everything else sampled white (one crate sampled the magenta gutter). Fix in `host/web/wl.js initGL`: preserve the existing `this.textures` array across re-init (only slot 0 white default replaced). Verified in examples/psx-night-haunt (28 calls / 65,108 tris, 0 errors): full PSX look — RIP gravestones, blue-shirt hero with face/hair, orange pumpkins, crates, skulls, 4 candle lights, sun shadows, fog, ACES, bloom. Legacy default flipY unchanged (game opts in with setGltfFlipY(false)). NOTE: context-restore now reuses old GL texture handles (context-loss re-upload not handled yet).
- 2027-01-03 A/B + perf (first pass): screenshots archived `bench/results/2027-01-03-psx-weblood.png` (28 calls / 60,772-65,108 tris, hero + 5 haunts + 19 props, RIP palette text, candle glow, shadows, fog, bloom, 0 errors) and `bench/results/2027-01-03-psx-bevy.png` (Bevy 0.19.1 twin, same camera/table/lights/tonemap/bloom) — visually matching night graveyard with correct palette colours. weblood `?perf` (120 frames after warm-up, CPU + gl.finish, 1280x720 DPR1, shadow pass + bloom included): **median 0.70 ms, p95 1.1 ms** per frame. Bevy: **15.60 ms** avg wall frame (frames 300-420, AutoNoVsync requested) — NOTE not yet like-for-like: Bevy number is wall-clock and may be vsync-capped (~64 Hz on macOS), weblood number is CPU submit + finish in Chrome/ANGLE; a proper paired protocol (Bevy CPU submit or GPU-timestamp, both at fixed 1280x720, R>=3, medians) is still needed. Remaining: paired perf protocol, rigged NPC parity, behaviour check (hero/haunt motion parity).
- 2027-01-03 PSX paired CPU perf (like-for-like first result): Bevy 0.19.1 twin CPU update (First->Last, frames 300-420, 1280x720) **median 1.486 ms, p95 2.560 ms**; wall avg 16.666 ms = 60 Hz vsync cap (so the earlier 15.60 ms was vsync, not real frame cost; AutoNoVsync is not honored on the macOS Metal surface). weblood (Chrome ANGLE/Metal WebGL2, ?perf, 120 frames after warm-up, CPU + gl.finish, shadow+bloom included) **median 0.70 ms, p95 1.10 ms** → weblood ~2.1x lower CPU frame cost (p95 ~2.3x). Caveats: Bevy figure excludes render-thread GPU submission; weblood includes gl.finish; both far under 60 Hz budget. Artifact: bench/results/2027-01-03-psx-perf.json. Remaining: rigged NPC parity, behaviour parity check (haunt orbit formulas JS vs Rust differ slightly), context-restore texture re-upload, legacy glTF flip audit.
- 2027-01-03 BEHAVIOUR PARITY: Bevy twin haunts now use the exact weblood JS motion formula (`a=t*w+ph; x=cx+cos(a)*r; z=cz+sin(a)*r; yaw=a+PI/2`; chaser `hero-0.35*(hero-c)` with hero at [0,0,1.5]) with the identical NPCS table (cx,cz,r,w,ph,chase,y,s). Trace check: Bevy at t=7.1097 → positions vs Node evaluation of the weblood formula: max |Δ| 0.0076 units (≈1 ms of orbit motion; stats prints t a hair after position was set), chaser exact 0.0000. Bevy also prints BEVY_TRACE (t) and BEVY_HAUNT lines at frame ~420 for future diffs. Remaining: rigged NPC parity (weblood single skin palette), context-restore texture re-upload, legacy glTF flip default audit.
- 2027-01-03 RIGGED NPC PARITY (user: "do both stop asking") — implemented BOTH options:
  - Option A-lite (shipped now): `tools/psx/bake_static_glb.py` bakes skinned/animated GLBs to static bind-pose GLBs (strips skins/animations/JOINTS_0/WEIGHTS_0; glTF stores bind-pose POSITION raw; geometry/UV/materials/textures unchanged) → `assets/psx/static/{blocky_09_zombie,blocky_05_wizard,blocky_06_pirate,monster_03_ghost,monster_10_skeleton}.glb`. Both engines now load the SAME static rigged-character GLBs for the 5 NPCs (weblood spawns them as props; Bevy loads the same files), so the NPC cast is identical in both builds: zombie, ghost, skeleton (chaser), wizard, pirate + live skinned hero.
  - Option B kept: `?npc=haunts` in weblood falls back to the non-skinned jack-o'-lantern/skull/pumpkin haunts (same fallback list retained in the code).
  - Bevy lighting re-tuned to the weblood night look: ambient brightness 26→8, moon 26→35 lux (was 260), candles 2600→1200 (earlier 262b299 values rendered bright pastel; now dark slate/moon/candle pools match).
  - Verified: weblood 38 calls / 90,320 tris / 0 errors, 27 meshes; Bevy ~16.1 ms wall (vsync) with all 5 characters + hero. A/B screenshots: `bench/results/2027-01-03-psx-weblood-rigged.png` vs `bench/results/2027-01-03-psx-bevy-rigged.png`.
  - STILL TO DO (true kernel multi-skin, "Option A"): per-entity bone palettes in the kernel (ABI 32) so GLBs with skin+animations render animated directly in weblood for multiple entities (currently only hero via wl_hero; NPCs are static bakes, no per-NPC animation). Remaining cleanups: context-restore texture re-upload, legacy glTF flip default audit.
- 2027-01-03 NATIVE DESKTOP GAME SHELL: `desktop/psx-night-haunt/main.swift` + `scripts/build-game-desktop.sh` builds `dist/desktop/PSXNightHaunt.app` (WKWebView shell starting/reusing the local server, 1280x720, loads examples/psx-night-haunt). Verified: smoke 268 frames/38 calls/92k tris/0 errors + live window screenshot (hero/pirate/skeleton/RIP stones, candle glow, HUD). Note: the Metal-native `native/build/weblood_native` host still runs the legacy tunnel demo only (no glTF images/materials/shadows/bloom) — full Metal PSX parity is still P3 work.

## User-added goal (2027-01-03): native desktop renderer with selectable Vulkan / OpenGL backends (no WebGL2 on desktop)
User directive: "Our engine should render not in WebGL2 it should be vulkan, opengl (depends on what the user wants). We need to support both. Add it to the goals."
- The WKWebView shells (`dist/desktop/PSXNightHaunt.app`, `CubeRush.app`) are a STOPGAP only — desktop builds must render through native graphics APIs.
- Required: the engine core/drawlist/extract stays in the Blood kernel (API-agnostic); the desktop host gets pluggable raster backends, user-selectable at launch (`--gfx metal|vulkan|opengl`, env/config, default per platform):
  - Metal (exists in `native/main.m` today — but only the tunnel demo: needs glTF images, material textures/PBR, shadows, bloom, skinned hero + static NPCs for PSX Night Haunt parity);
  - OpenGL (desktop GL via SDL2/SDL3/CGL; macOS core 4.1, Linux/Windows GL 4.x) — SDL2/SDL3/GLFW/OpenGL headers are already installed locally (/opt/homebrew);
  - Vulkan (Linux/Windows native; macOS via MoltenVK — NOT installed yet on this machine, must be installed: `brew install molten-vk vulkan-headers vulkan-loader` or Vulkan SDK; ask before pinning a SDK version).
- Must load the SAME assets/scene as Bevy: glTF (GLB) with embedded PNG textures (image decode on host), materials (albedo palette/texture, metallic/roughness), DirectionalLight + shadows, 4 point lights, fog, ACES tone mapping, bloom post pass, skinned hero (kernel palette), static-bake NPCs, identical gameplay/camera.
- Gates per backend: PSX Night Haunt screenshot A/B vs Bevy (same camera), 0 errors, CPU frame-time numbers comparable to the web numbers (weblood 0.70 ms / Bevy 1.49-1.68 ms), `blood check/test`, kernel size gate, hash/check-sums/replay unchanged for web paths.
- Sequence: (1) refactor native host into renderer-agnostic app (window/input/scene loading) + backend interface; (2) OpenGL backend first (tools present); (3) Metal backend to full PSX parity; (4) Vulkan via MoltenVK on macOS (+ native on Linux/Windows); (5) backend selection flag + docs + screenshots/bench per backend; (6) optional: use SDL3 GPU abstraction only if a hand-written Vulkan/GL path proves too slow — decision recorded here.

# weblood ABI v31 (ECS exports + change ticks + states + plugins + asset registry + world snapshot/restore; legacy state layout unchanged since v24)

The complete host ↔ kernel contract. Three sources must stay in sync:
`kernel/scene/caps.blood` (source of truth), `host/web/wl.js` (`ABI` object), this file.
Bump `wl_version()` on any change (v1 → v2: lights block, geo registry, mesh-grouped commands; v2 → v3: dense active list, static per-slot region, 4-float instance records; v3 → v4: glTF loader, wl_hero, geo region 1M floats, MAX_MESH 16; v4 → v5: vertex stride 8 (uv2), material texture slot, wl_spawn static props;
v5 → v6: per-mesh bounding radius (MESH_RADIUS), wl_render gains the geo slice,
glTF node hierarchy transforms; v6 → v7: kernel→host event ring in the state region; v7 → v8: skinning (64-byte
vertex: joints+weights), animation block in geo, bone palette in state, wl_step gains geo;
  v8 → v9: geo region doubled to 2 097 152 floats for the 256×256 terrain example
  (state layout, checksum and golden pins unchanged)).

Everything crossing the ABI is **f32** in flat linear memory. Numbers only — no strings,
no objects, no callbacks. The kernel has zero host imports.

## Exports (C ABI: slices cross as `(ptr, len)` i32 pairs)

| export | JS call | returns |
|---|---|---|
| `wl_version` | `wl_version()` | ABI version (31) |
| `wl_reset` | `wl_reset(statePtr, stateLen, seed)` | — |
| `wl_step` | `wl_step(statePtr, stateLen, inputPtr, inputLen, dt, geoPtr, geoLen)` | substeps run (also advances the animator) |
| `wl_render` | `wl_render(statePtr, stateLen, viewPtr, viewLen, dlPtr, dlLen, geoPtr, geoLen)` | instance count (geo slice supplies per-mesh cull radius) |
| `wl_geo_build` | `wl_geo_build(geoPtr, geoLen)` | mesh count (called once at init) |
| `wl_gltf_load` | `wl_gltf_load(jsonPtr, jsonLen, binPtr, binLen, geoPtr, geoLen)` | total mesh count (0 = parse failure) |
| `wl_hero` | `wl_hero(statePtr, stateLen, mesh, scale)` | 1 = player re-skinned, 0 = no player |
| `wl_spawn` | `wl_spawn(statePtr, stateLen, mesh, x, y, z, scale)` | handle (0 = pool full); static prop (kind PROP, not simulated) |

Host allocates all five regions once with `blood_alloc(bytes, 16)` after `__wasm_call_ctors()`.
`dt` is clamped to [0, 0.1] s; sub-steps are exactly 1/60 s, max 8 per call.

## Regions

### state — 295 712 f32

| offset | field |
|---|---|
| 0 | `DIST` (f32) |
| 1 | `SPEED` |
| 2 | `PLAYER_X` |
| 3 | `TARGET_LANE` (0..2) |
| 4 | `SPAWN_INDEX` |
| 5 | `ALIVE` (0/1) |
| 6 | `FRAME` (sim ticks) |
| 7 | `ACC` (dt accumulator, s) |
| 8 | `CAP` (obstacle budget, default 500) |
| 9 | `SEED` |
| 10 | `PREV_KEYS` (edge detection) |
| 11 | `ACTIVE` (obstacles alive) |
| 12 | `VISIBLE` (instances emitted) |
| 13 | `PLAYER_H` (handle) |
| 16 | entity alloc cursor |
| 17 | `DENSE_N` (live entity count; dense list length) |
| 18 | `DIRTY_MIN` (static dirty range start; ENT_CAP = empty) |
| 19 | `DIRTY_MAX` (static dirty range end, exclusive) |
| 20 | `EV_COUNT` (kernel→host event ring count; host clears after draining) |
| 21 | `ANIM_T` (animation clock, seconds, loops on the document duration) |
| 32 .. 163 872 | entity records: 8192 × stride 20 |
| 163 872 .. 172 064 | entity alive flags: 8192 × f32 (1.0 = alive) |
| 172 064 .. 180 256 | visible-slot scratch: 8192 × f32 (slot*8 + mesh, written by emit) |
| 180 256 .. 188 448 | dense active slot ids: 8192 × f32 |
| 188 448 .. 196 640 | dense slot→index map: 8192 × f32 |
| 196 640 .. 294 944 | static per-slot GPU data: 8192 × stride 12 |
| 294 944 .. 295 200 | event ring: 64 × stride 4 `[type, a, b, 0]` (type 1 = collision, a = player x, b = obstacle z) |
| 295 200 .. 295 712 | bone palette: 32 × mat4 column-major (world(joint) × inverseBind), written per step by wl.anim |

Entity record (stride 20): `0..2` pos xyz · `10` mesh_id (0 cube, 1 pyramid, 2 quad) ·
`11` kind (0 none, 1 obstacle, 2 player, 3 static prop) · `16..19` aux (obstacle: lane,
half, spawn_seq, –; player: target_lane, half, –, –; **`aux[3]` = cached max-axis scale,
the cull radius, maintained by `set_scale`**). Fields 3..9 and 12..15 are unused since v3.

Static record (stride 12, slot-indexed, at STATIC_BASE): `0..3` quat xyzw ·
`4..6` scale xyz (+7 pad) · `8..10` tint rgb (+11 pad). Spawn/despawn and any static
setter mark `[DIRTY_MIN, DIRTY_MAX)`; the host uploads only that band to a 3×8192
RGBA32F texture (3 texels per slot: quat | scale | tint) and clears the range.
Positions stay dynamic and cross every frame in the instance buffer.

### input — 16 f32

`0` key bitmask (LEFT=1, RIGHT=2, RESTART=4, ESC=8, UP=16, DOWN=32), `1` ptr x,
`2` ptr y, `3` wheel, `4` pad x, `5` pad y. Level-triggered: the host writes the held
mask each frame (keyboard + gamepad merged by the host); the kernel edge-detects presses itself.

### view — 96 f32

in: `0..2` eye, `3..5` target, `6..8` up, `9` fov_y rad, `10` aspect, `11` near, `12` far,
`13` time, `14` frame.

out (written by `wl_render`):
- `16..31` view-projection matrix, column-major — upload directly to the vertex shader.
- `32..75` light block, 11 vec4 (`LD0` = view[32]):
  `LD0` sun dir xyz · `LD1` sun colour rgb · `LD2.x` point-light count ·
  `LD3+2i` = (pos xyz, radius) · `LD4+2i` = (colour rgb, intensity), i = 0..3.

### draw-list — 131 600 f32

`0` command count, `1` instance count. Commands start at `16`, stride 8:
`[op, mesh_id, material_id, first_inst, inst_count, 0, 0, 0]` (op 0 = draw_instanced),
one per non-empty mesh bucket, ascending mesh id; material = mesh's material id.
Instances start at `528`, stride **4**: `x y z slot` (static pose/scale/tint come from the
static texture by slot — 16 bytes per instance instead of 64).
Instances are grouped by mesh bucket: command `c` owns instances
`[first_inst, first_inst + inst_count)`.

The stream is uploaded to one dynamic instance buffer; one `drawElementsInstanced` per
command (VAO per mesh; instance attributes re-pointed at the command's slice). The vertex
shader fetches the static record with `texelFetch(u_static, ivec2(0..2, slot), 0)`.

Emit iterates the dense active list (O(live)), not all ENT_CAP slots.
GPUs resolve visibility via the depth buffer; the kernel culls with a 6-plane frustum
(sphere test per entity) in a single pass before emitting.

### geo — 1 048 576 f32 (4 MB; filled by `wl_geo_build`, appended by `wl_gltf_load`)

`0` mesh count, `1` material count, `2` data-end cursor, `3` anim block base (`G_ANIM_BASE`), `4` anim duration (s), `5` skin joint count (`0` = no skins), `6` node count, `7` track count. The anim block (appended after mesh data) holds: 32 node records × 12 (`parent`, t3, q4, s3, joint index or −1), 32 inverse bind mat4, 16 tracks × 4 (`node`, path 0 T / 1 R / 2 S, key offset, key count), 128 key times, 128 × vec4 key values.
Mesh table at `8`, stride 8 (MAX_MESH 16):
`[vert_off, vert_count, idx_off, idx_count, material_id, radius, 0, 0]` (offsets in f32 units;
vertices are **pos3 + nrm3 + uv2 + joints4 + weights4 = 16 floats** (`VERT_STRIDE`); joints are bone indices (f32 ints), weights sum to 1 (all-zero = unskinned); indices are f32 integers
relative to the mesh; `material_id` is the authoritative material for the draw;
`radius` = bounding sphere around the mesh origin computed from its vertices — the
cull radius is `radius * entity max-axis scale`; `skin` = 1.0 for skinned meshes —
skinned draw commands carry it in command field `[5]`).
Material table at `136`, stride 8: `[albedo r, g, b, spec_power, spec_intensity, tex_slot, 0, 0]`.
`tex_slot` is 0 for no texture, or 1+n for the host texture array filled from glTF
`images[n]` (the host decodes PNG/JPEG; slot 0 is a 1x1 white fallback; the fragment
shader multiplies albedo by `texture(u_tex, v_uv)` on texture unit 1).
Data area starts at `200`. **Material id for a draw comes from the geo mesh registry**
(host reads header `material_id`), not from the draw command. Built-in meshes: 0 cube (24v/36i, matte), 1 pyramid (18 flat
verts/18i, shiny), 2 quad (4v/6i, matte).

## Verification

- `blood test` — 47 native tests incl. geo registry sanity (unit normals, index bounds,
  outward pyramid faces), dense list compaction, dirty-range marking, grouped emit,
  frustum culling, and the pinned 600-step state checksum `13260048706667335663`.
- `node bench/check-sums.mjs` — the wasm kernel reproduces the pinned hash (native == wasm).
- `window.__wl.golden()` in the example → pinned `bench/goldens.tsv`: webgl2 `0x57c67b4fd2a0fbf`,
  webgpu/native-metal `0x8d4054537d642325` (ABI v8 shader branch shifted Metal codegen by an ULP).
- `bench/examples.html` — official three.js r160 examples ported 1:1 (apples-to-apples
  CPU benchmarks; gate: weblood ≥ three.js on every example; protocol and results: bench/BENCHMARKS.md).
- (removed: `bench/compare.html` — legacy twin table) — steady-state CPU table + committed gate: weblood frame speedup
  ≥1.25× vs the three.js twin at every N (currently 4.7× / 2.7× / 1.9× at N=500/2000/8000;
  see docs/ARCHITECTURE.md).
- glTF (`wl_gltf_load`): native tests in `kernel/gltf/buffers.blood`; browser check in
  `examples/04-gltf-model/` (textured gem + spawned base quad; see docs/FEATURES.md).
- (removed: old synthetic `bench/scenarios.html`) — 13 scenarios (tunnel sim/emit/frame at
  multiple N, static props, glTF scenes), gate all twin scenarios ≥1.25×; archive in
  `bench/BENCHMARKS.md`.


## v17 — drawlist command cap lift (2026-12-31)

`MAX_CMD` 64 -> 4096 (one command per mesh bucket; a real game has 3000+ meshes — with MAX_CMD 64 the
kernel emitted 0 commands and the canvas was black). `D_INST = 16 + 4096*8 = 32784`,
`DRAWLIST_FLOATS = 32784 + 4096*4 = 49168`. Host ABI mirrors + native/main.m constants updated.
Pins: 55/55, checksum unchanged, native golden = web pin match=YES. Result on sunny-meadow:
info().render calls 0 -> 6152, triangles 0 -> 623036, ~287 frames rendered, 0 JS errors.

## v16 — game-challenge cap lift (2026-12-31)

Raised flat-table caps so a real three.js game (hundreds/thousands of per-object materials) fits:
- `MAX_MESH` 16 -> 4096, `MAX_MAT` 8 -> 4096: geo header layout becomes
  `G_MAT_TBL = 8 + MAX_MESH*8 = 32776`, `G_DATA = G_MAT_TBL + MAX_MAT*8 = 65544`.
- `GEO_FLOATS` 2097152 -> 8388608 (32 MB max arena; gl host default cap now
  `max(DEFAULT_GEO_FLOATS, G_DATA + 131072)` = 196616 floats so the bigger header + kernel anim
  block + builtins fit on load).
- Kernel drawlist bucket arrays sized 4096 (= `wl.scene.MAX_MESH`, kept in sync by a literal),
  `native/main.m` constants updated, `./scripts/check-pins.sh` 55/55 tests, checksum pin unchanged,
  native golden = web pin `match=YES`, GL golden `0xd6939835f4fba2af` unchanged.


## ABI v19 (2027-01-01) — capacity raise
ENT_CAP 4096 -> 16384, MAX_INST 4096 -> 16384, new VIS_MESH_BASE region (parallel visible mesh-id array; slot and mesh are no
longer bit-packed into one f32). ENT_FLAGS 327712, VIS_BASE 344096, VIS_MESH_BASE 360480, DENSE_SLOTS 376864, DENSE_POS 393248,
STATIC_BASE 409632, EVENTS_BASE 606240, PALETTE_BASE 606496, STATE_FLOATS 608032, DRAWLIST_FLOATS 98320, MAX_INST_FLOATS 65536.
Static GPU texture: 3 x ENT_CAP RGBA32F (height 16384 = GL max texture size on the target GPU).
Sim state checksum pin changed (layout): 2490059443981788680 / 0x228e77df14242608 (bench/sums.tsv). Goldens unchanged.


## ABI 25/26 — ECS exports (additive; P0.7 exports, ABI 26 change ticks)

The ECS is a **separate set of f32 regions** allocated by the host with `blood_alloc`; the legacy
state/view/geo/drawlist layouts and the sim checksum region are untouched (checksum and goldens
unchanged at ABI 25). Mirrors live in `host/web/wl.js` (`ABI.ECS_*`), `host/web/wl_wgpu.js`.

| export | signature | purpose |
|---|---|---|
| `wl_ecs_init(world, cap: f32, res, ev, q)` | slices + cap | init world (cap slots), resources, events (EVT_CAP=1024), commands (CMD_CAP=65536) |
| `wl_world_spawn_bundle(world, cap, prefab: f32) -> f32` | | spawn entity (handle = gen*cap+slot+1); `prefab >= 1` adds that 1-based prefab's components with manifest defaults |
| `wl_world_despawn(world, cap, e) -> u32` | | 1 on success (generation bumped, slot recycled) |
| `wl_world_add(w, cap, e, comp) -> u32` | | add component with manifest defaults |
| `wl_world_set(w, cap, e, comp, off, v) -> u32` / `wl_world_get(...) -> f32` | | field write/read |
| `wl_world_alive_count(w) -> u32` | | live entity count |
| `wl_app_init(a, cap)`, `wl_app_register_builtins(a, cap) -> u32`, `wl_app_set_enabled(a, cap, id, on) -> u32`, `wl_app_is_enabled(a, cap, id) -> u32`, `wl_app_enabled_count(a, cap) -> u32`, `wl_app_apply_state(a, cap, r) -> f32` | ABI 28/29 | App/plugin registry over a caller slice (`wl.ecs.app.floats(cap) = 8 + 2*cap`); builtin plugin `core` (id 1) owns the 4 kernel systems; `apply_state` writes `FLAG(2^23) | Σ 2^(id-1)` into `GameState.plugin_mask` and `wl_schedule_run` gates plugin-owned systems on it (mask 0 = all enabled) |
| `wl_world_snapshot(w, cap, out) -> u32`, `wl_world_restore(w, cap, src) -> u32` | ABI 31 | Whole-world snapshot/restore (P6.3): copies the world region (`wl.ecs.world.floats(cap)` f32: header, generations, alive flags, free list, columns, has-flags, ticks). Refuses short buffers and snapshots with a bad header magic; returns 1 on success |
| `wl_asset_init(a, cap)`, `wl_asset_register(a, cap, kind) -> f32`, `wl_asset_set_state(a, cap, h, st) -> u32`, `wl_asset_state(a, cap, h) -> f32`, `wl_asset_kind(a, cap, h) -> f32`, `wl_asset_is_live(a, cap, h) -> u32`, `wl_asset_release(a, cap, h) -> u32`, `wl_asset_live_count(a, cap) -> u32` | ABI 30 | AssetId registry (`wl.ecs.assets.floats(cap) = 8 + 3*cap`; handle = gen*cap+slot+1; states 0 FREE / 1 LOADING / 2 LIVE / 3 FAILED; release bumps generation so old handles are stale); host wrapper `assetInit(w, cap)` with `ASSET` constants |
| `wl_state_get(r) -> f32`, `wl_state_set(r, ev, to: f32) -> u32` | ABI 27 | read/change the GameState resource; `set` emits StateChanged (from→to) and returns 1 only when changed; `wl_schedule_run` skips systems whose manifest `run_if_state` != current state |
| `wl_world_tick(w, cap, e, comp) -> f32` | ABI 26 | frame number of the last add/set of `comp` on `e` (0 = never); `wl_schedule_run` bumps the frame each run; generated queries have `q_<Name>_changed_{first,next,count}(w, cap, sinceFrame)` |
| `wl_schedule_run(w, cap, res, ev, cmds, dt) -> u32` | | runs the generated schedule once + ages event rings |
| RenderExtract v1 (phase list, extract header VERSION 3): header `[ver, alive, records, opaque, transparent, overlay, 0, 0]`; records grouped opaque → transparent → overlay by Visibility.flags bits (bit0 visible, bit1 transparent, bit2 overlay) | ABI 31 (format rev) | uses `wl_extract` / `wl_extract_len` |
| `wl_extract(w, cap, out) -> u32`, `wl_extract_len() -> u32` | | RenderExtract **v1**: 8-float header `[version=2, alive_count, record_count, 0..]` followed by `record_count` records of `EXTRACT_STRIDE=12` floats `[mesh, material, x,y,z, qx,qy,qz,qw, sx,sy,sz]` for every live entity with Transform+MeshRef+Visibility, visible>0.5 and flags&1. Returns floats written. `wl_extract_len()` returns the record stride (12). |

Region sizes (floats, cap = 65536):
`world = 8 + 3*cap + cap*sum(comp_strides=64) + 2*cap*COMP_COUNT(13) = 6,094,856 f32 (~24.4 MB)` (VAL + HAS + TICK columns; 13 components incl. Touched, ABI 26); `resources = 8 + sum(res_strides=13)` (GameState stride 2: state + plugin_mask, ABI 29);
`res = 8 + 16`; `events = 8 + Σ(2 + 2*1024*stride)` (`EVT_CAP = 1024`); `commands = 8 + 65536*5`.
Component ids/strides/offsets: `kernel/ecs/gen/comp_ids.blood` (generated from `kernel/ecs/components.toml`).

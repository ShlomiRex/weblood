# weblood ABI v2

The complete host ↔ kernel contract. Three sources must stay in sync:
`kernel/scene/caps.blood` (source of truth), `host/web/wl.js` (`ABI` object), this file.
Bump `wl_version()` on any change (v1 → v2: lights block, geo registry, mesh-grouped commands).

Everything crossing the ABI is **f32** in flat linear memory. Numbers only — no strings,
no objects, no callbacks. The kernel has zero host imports.

## Exports (C ABI: slices cross as `(ptr, len)` i32 pairs)

| export | JS call | returns |
|---|---|---|
| `wl_version` | `wl_version()` | ABI version (2) |
| `wl_reset` | `wl_reset(statePtr, stateLen, seed)` | — |
| `wl_step` | `wl_step(statePtr, stateLen, inputPtr, inputLen, dt)` | substeps run |
| `wl_render` | `wl_render(statePtr, stateLen, viewPtr, viewLen, dlPtr, dlLen)` | instance count |
| `wl_geo_build` | `wl_geo_build(geoPtr, geoLen)` | mesh count (called once at init) |

Host allocates all five regions once with `blood_alloc(bytes, 16)` after `__wasm_call_ctors()`.
`dt` is clamped to [0, 0.1] s; sub-steps are exactly 1/60 s, max 8 per call.

## Regions

### state — 180 256 f32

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
| 32 .. 163 872 | entity records: 8192 × stride 20 |
| 163 872 .. 172 064 | entity alive flags: 8192 × f32 (1.0 = alive) |
| 172 064 .. 180 256 | visible-slot scratch: 8192 × f32 (slot*8 + mesh, written by emit) |

Entity record (stride 20): `0..2` pos xyz · `3..6` quat xyzw · `7..9` scale ·
`10` mesh_id (0 cube, 1 pyramid, 2 quad) · `11` kind (0 none, 1 obstacle, 2 player) ·
`12..15` tint rgba · `16..19` aux (obstacle: lane, half, spawn_seq, –; player: target_lane, half, –, –).

### input — 16 f32

`0` key bitmask (LEFT=1, RIGHT=2, RESTART=4, ESC=8, UP=16, DOWN=32), `1` ptr x,
`2` ptr y, `3` wheel, `4` pad x, `5` pad y. Level-triggered: the host writes the held
mask each frame; the kernel edge-detects presses itself.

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
Instances start at `528`, stride 16:
`x y z · qx qy qz qw · sx sy sz · r g b a · mesh_id · pad`.
Instances are grouped by mesh bucket: command `c` owns instances
`[first_inst, first_inst + inst_count)`.

The stream is uploaded to one dynamic instance buffer; one `drawElementsInstanced` per
command (VAO per mesh; instance attributes re-pointed at the command's slice).
GPUs resolve visibility via the depth buffer; the kernel culls with a 6-plane frustum
(sphere test per entity) in a single pass before emitting.

### geo — 16 384 f32 (static, filled once by `wl_geo_build`)

`0` mesh count, `1` material count. Mesh table at `8`, stride 8:
`[vert_off, vert_count, idx_off, idx_count, material_id, 0, 0, 0]` (offsets in f32 units;
vertices are pos3 + nrm3 = 6 floats; indices are f32 integers relative to the mesh).
Material table at `72`, stride 8: `[albedo r, g, b, spec_power, spec_intensity, 0, 0, 0]`.
Data area starts at `136`. Built-in meshes: 0 cube (24v/36i, matte), 1 pyramid (18 flat
verts/18i, shiny), 2 quad (4v/6i, matte).

## Verification

- `blood test` — 47 native tests incl. geo registry sanity (unit normals, index bounds,
  outward pyramid faces), grouped emit, frustum culling, and the pinned 600-step state
  checksum `7362266153932223797`.
- `node bench/check-sums.mjs` — the wasm kernel reproduces the pinned hash (native == wasm).
- `window.__wl.golden()` in the example → pinned `bench/goldens.tsv`: `0xa781995fd824a07c`.
- `bench/compare.html` — steady-state CPU table + committed regression gate
  (see docs/PHASE3-FINDINGS.md for the honest verdict).

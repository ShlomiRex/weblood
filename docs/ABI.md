# weblood ABI v1

The complete host ↔ kernel contract. Three sources must stay in sync:
`kernel/scene/caps.blood` (source of truth), `host/web/wl.js` (`ABI` object), this file.
Bump `wl_version()` on any change.

Everything crossing the ABI is **f32** in flat linear memory. Numbers only — no strings,
no objects, no callbacks. The kernel has zero host imports.

## Exports (C ABI: slices cross as `(ptr, len)` i32 pairs)

| export | JS call | returns |
|---|---|---|
| `wl_version` | `wl_version()` | ABI version (1) |
| `wl_reset` | `wl_reset(statePtr, stateLen, seed)` | — |
| `wl_step` | `wl_step(statePtr, stateLen, inputPtr, inputLen, dt)` | substeps run |
| `wl_render` | `wl_render(statePtr, stateLen, viewPtr, viewLen, dlPtr, dlLen)` | instance count |

Host allocates regions once with `blood_alloc(bytes, 16)` after `__wasm_call_ctors()`.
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
| 172 064 .. 180 256 | visibility scratch: 8192 f32 |

Entity record (stride 20): `0..2` pos xyz · `3..6` quat xyzw · `7..9` scale ·
`10` mesh_id · `11` kind (0 none, 1 obstacle, 2 player) · `12..15` tint rgba ·
`16..19` aux (obstacle: lane, half, spawn_seq, –; player: target_lane, half, –, –).

### input — 16 f32

`0` key bitmask (LEFT=1, RIGHT=2, RESTART=4, ESC=8, UP=16, DOWN=32), `1` ptr x,
`2` ptr y, `3` wheel, `4` pad x, `5` pad y. Level-triggered: the host writes the held
mask each frame; the kernel edge-detects presses itself.

### view — 32 f32 (16 in, 16 out)

in: `0..2` eye, `3..5` target, `6..8` up, `9` fov_y rad, `10` aspect, `11` near, `12` far,
`13` time, `14` frame.
out (written by `wl_render`): `16..31` view-projection matrix, column-major — upload
directly to the vertex shader uniform.

### draw-list — 131 600 f32

`0` command count, `1` instance count. Commands start at `16`, stride 8:
`[op, mesh_id, material_id, first_inst, inst_count, 0, 0, 0]` (op 0 = draw_instanced).
Instances start at `528`, stride 16:
`x y z · qx qy qz qw · sx sy sz · r g b a · mesh_id · pad`.

The stream is uploaded to one dynamic instance buffer; one `drawArraysInstanced` call.
GPUs resolve visibility via the depth buffer; the kernel culls with a 6-plane frustum
(sphere test per entity) before emitting.

## Verification

- `blood test` — 42 native tests incl. the pinned 600-step state checksum.
- `node bench/check-sums.mjs` — the wasm kernel reproduces every pinned hash in
  `bench/sums.tsv` (native and wasm produce the same 64-bit FNV-1a over the state bits).

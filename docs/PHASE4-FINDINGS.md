# Phase 4 findings — glTF 2.0 loader (ABI v4)

## What shipped

- **`kernel/gltf/json.blood`** — total helpers over `std.json`'s dynamic `Value` DOM
  (decode bytes → get/at/len/as_u64/as_f32; missing keys and bad numbers yield defaults).
- **`kernel/gltf/buffers.blood`** — `wl.gltf.load(json, bin, geo)`: reads accessors and
  bufferViews, copies POSITION/NORMAL (f32 VEC3) into the geo vertex stream (pos3+nrm3
  interleaved), indices (u16/u32 or implicit sequential) into the geo index stream, maps
  glTF PBR materials (`baseColorFactor` rgb → albedo, `roughnessFactor` →
  `spec_power = clamp(2/r⁴, 2, 256)`, `spec_intensity = 1 - r`) to engine material records,
  and appends mesh + material entries to the geo registry (built-in 3 meshes stay first).
  Returns the total mesh count; 0 on parse/structure failure.
- **Exports (ABI v4)**: `wl_gltf_load(json, bin, geo) -> u32`, `wl_hero(state, mesh, scale) -> u32`
  (demo hook: player entity mesh/scale/white tint). Export set: memory, ctors, alloc/free,
  trap ptr, wl_geo_build, wl_gltf_load, wl_render, wl_reset, wl_root, wl_version, wl_hero, wl_step.
- **Registry capacity**: `GEO_FLOATS` 16 384 → 1 048 576 (4 MB), `MAX_MESH` 8 → 16
  (material table at 136, data at 200; `G_DATA_END` cursor at geo[2]).
- **Host**: `WeBlood.loadGltf(jsonUrl, binUrl)` fetches both files, copies them into wasm
  memory via `blood_alloc`, calls `wl_gltf_load`, frees the temp buffers, refreshes views
  (arena may have grown memory) and re-runs `initGL` to rebuild VAOs incl. new meshes.
  Material id is now read from the geo mesh registry (was a hardcoded kernel mesh→material
  table — the reason the first glTF render came out beige).
- **Example** `examples/04-gltf-model/` — `model.gltf` + `model.bin` (generated: smooth
  octahedron "gem", 6v/24i, blue shiny material; "base" quad 4v/6i, matte), showcase page
  orbiting the gem, HUD shows meshes 5 (3 built-in + 2 glTF), gem 6v/24i, base 4v/6i.

## Verification

- `blood test` 49/49 (new: loader appends mesh+material with exact vertex/index/material
  assertions; rejects garbage and empty documents with 0).
- Example 04 in Chrome: `{builtin:3, total:5, gemInfo:{v:6,i:24}, baseInfo:{v:4,i:6}, heroOk:1, err:null}`;
  screenshot shows the blue smooth-shaded gem; cpu/frame 0.17 ms @ ~22 fps (rAF-limited).
- **ABI v4 keeps the golden hash** `0xa781995fd824a07c` and the 600-step checksum
  `13260048706667335663` — unchanged rendering for existing scenes.
- Kernel 160 KB, still **0 imports**, cold-path size growth from `std.json`'s DOM.

## Honest limits of this v1 loader

- One primitive per mesh (first only); triangle lists only (mode 4/absent); external buffer 0
  passed separately (no base64 `data:` URIs); POSITION required f32 VEC3; NORMAL optional
  (defaults +y); TEXCOORD/UV not read yet; no node transforms (mesh is used in local space);
  no min/max bounds stored in the mesh header (culling still uses entity scale).
- **Textures (plan 4.4) deferred**: needs UV attribute + sampler in the shader, and
  JS-side PNG/JPEG decode — next phase item.
- **Quantization (plan 4.3) measured, not implemented**: for the example model the binary is
  300 B (gem pos 72 + nrm 72 + idx 48; base pos 48 + nrm 48 + idx 12). Positions as u16
  normalized would cut pos/normal blocks 12 B → 6 B per vertex (the gem's 144 B → 72 B);
  meaningful only for large meshes and adds a scale/offset per mesh — deferred.
- **Kernel size budget raised 50 KB → 200 KB** with the justification recorded in
  `scripts/build-kernel.sh`: the std.json DOM is load-time only, the per-frame hot path is
  unchanged (frame timings and checksums identical). Follow-up: a hand-rolled JSON scanner
  tuned to glTF would drop the kernel back toward ~30 KB.
- The "base" mesh is loaded and validated but not drawn by example 04 — there is no
  runtime spawn-mesh export yet (only the player entity can be re-skinned via `wl_hero`).
  Follow-up: `wl_spawn(state, mesh, x, y, z, scale) -> handle` for showcase scenes.

## Test/compile traps worth remembering

- `@budget(max_heap_allocs: 0)` traps (`heap_budget_exceeded`) anywhere the JSON DOM
  allocates — cold loaders must drop the budget marker.
- `b"..."` byte literals cannot be returned from a helper as `[u8]` (view escapes) — inline
  the literal at the call site; generate binary fixtures with `struct.pack`, not by hand.
- Enums with payloads inside `match` need the type-qualified form (`.Number { value }` etc.)
  and `buf.len()` is a method, not a field.
- wasm `wl_reset` traps with a bounds error if the host's STATE_FLOATS is stale after a
  layout change — update `bench/hash.mjs` and `host/web/wl.js` constants in the same commit.

## Addendum — ABI v5 (textures, wl_spawn) and the scenario benchmark suite

Step-by-step completion of the Phase 4 follow-ups:

1. **`wl_spawn(state, mesh, x, y, z, scale) -> handle`** — static prop entity
   (`KIND_PROP = 3`, the sim skips it: no motion, no collision, not counted as an
   obstacle). Enables showcase scenes with any loaded glTF mesh.
2. **Textures + UV (4.4)** — vertex layout is now pos3 + nrm3 + **uv2** (stride 8).
   The glTF loader reads `TEXCOORD_0` and `baseColorTexture.index` (stored as
   texture slot = index+1 in the material record field 5). The host decodes glTF
   `images[]` (PNG/JPEG via `createImageBitmap`, flipped, mipmapped, texture unit 1),
   keeps a 1x1 white fallback at slot 0, and the fragment shader multiplies albedo
   by `texture(u_tex, v_uv)`. Example 04 now renders a UV-mapped, PNG-textured gem
   (generated `gem.png`, 450 B) over the base quad spawned with `wl_spawn`.
   Golden hash for the tunnel demo is unchanged (`0xa781995fd824a07c`) because the
   built-in meshes sample the white fallback.
3. **Scenario benchmark suite** — `bench/scenarios.html` + `bench/scenarios.js`, with
   archived baseline in `bench/RESULTS.md`: `tunnel_sim_8000`, `tunnel_emit_8000`,
   `tunnel_frame_500/2000/8000`, `static_256/1024`, `gltf_gem_64` (engine-only), plus
   group buttons and a JSON export textarea. Gate (tunnel frame ≥1.25×, static ≥1.0×)
   PASSES; re-run any time the engine is optimized.

Baseline (ABI v5): frame 4.92× / 2.07× / 1.74× (N=500/2000/8000), static 12.48× /
4.83×, sim 1.24×, emit 1.50×, gltf scene 0.0015 ms/frame (engine-only).

Still deferred, honestly: u16 position quantization (4.3), multi-primitive meshes,
node transforms, per-mesh bounds culling, hand-rolled JSON scanner (kernel is 169 KB
cold-path; hot path untouched).

## Test traps found in the v5 step

- `wl_spawn` props must use a distinct `KIND_PROP`, otherwise the sim moves/collides them.
- The emit-only benchmark must pre-fill both worlds (crash disabled) before measuring,
  or the scene is empty and reads 0 ms.
- After every ABI bump: `bench/hash.mjs` STATE_FLOATS, `host/web/wl.js` ABI consts and the
  golden hash all need to be re-checked in the same commit.

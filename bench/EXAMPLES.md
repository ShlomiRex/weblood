## Results — 2026-12-31, ABI v10.2 (exact-size geo growth), Chrome/Metal, 1024×640

| official example scenario | weblood ms | three.js ms | speedup | weblood RAM | three data |
|---|---|---|---|---|---|
| instancing_performance — 1 000 static | 0.0010 | 0.0018 | **1.83×** | 1.75 MB | 0.08 MB |
| instancing_performance — 4 000 static | 0.0003 | 0.0028 | **8.50×** | 1.75 MB | 0.26 MB |
| instancing_dynamic — 1 000 (JS update/frame) | 0.0718 | 0.1490 | **2.07×** | 1.75 MB | 0.08 MB |
| instancing_dynamic — 3 375 (JS update/frame) | 0.2417 | 0.5202 | **2.15×** | 1.75 MB | 0.22 MB |
| loader_gltf — DamagedHelmet | 0.0008 | 0.0033 | **4.00×** | **24.69 MB** | 106.93 MB |
| geometry_terrain — 256×256 | 0.0003 | 0.0030 | **9.00×** | 12.57 MB | 8.81 MB |
| geometries — 12 primitives, orbit cam + rotation | 0.0055 | 0.0288 | **5.24×** | 7.45 MB | 5.48 MB |
| geometry_extrude_shapes — 3 extruded shapes | 0.0005 | 0.0053 | **10.67×** | 2.69 MB | 0.43 MB |

ABI v10.2: default geo region 65 536 → 16 384 f32 (64 KiB), exact-size growth
(4 096-f32 granularity instead of power-of-two doubling). Measured floor: a
wasm instance with **zero allocations is 1.06 MB** (Blood runtime/heap init);
allocations show no padding (separate == packed == 1.94 MB at v10.1), so the
remaining fixed cost is the Blood runtime itself, not our regions
(state 0.59 + drawlist 0.07 + geo 0.06 + views ≈ 0.72 MB on top of 1.06).

weblood RAM trajectory: baseline 3.69 → 1.94 → 1.75 MB; terrain 25.0 → 17.3 →
13.3 → 12.57; helmet 113.6 → 110.4 → 24.69; geometries 9.1 → 7.45; extrude
4.1 → 2.69. RAM wins: helmet (24.69 vs 106.93, ~4.3× less — baseColor-only
decode). Still larger: baseline (1.75 vs 0.08), terrain (12.57 vs 8.81),
geometries (7.45 vs 5.48), extrude (2.69 vs 0.43) — remaining causes: 1.06 MB
Blood runtime floor, kernel geo copy transient (terrain ~3.7 MB), 2× index
width in geo (f32 vs u16).

## Results — 2026-12-31, ABI v9.2, Chrome/Metal, 1024×640

| official example scenario | weblood ms | three.js ms | speedup | weblood RAM | three data |
|---|---|---|---|---|---|
| instancing_performance — 1 000 static | 0.0007 | 0.0018 | **2.75×** | 3.69 MB | 0.08 MB |
| instancing_performance — 4 000 static | 0.0002 | 0.0017 | **10.0×** | 3.69 MB | 0.26 MB |
| instancing_dynamic — 1 000 (JS update/frame) | 0.0718 | 0.1515 | **2.11×** | 3.69 MB | 0.08 MB |
| instancing_dynamic — 3 375 (JS update/frame) | 0.2423 | 0.5178 | **2.14×** | 3.69 MB | 0.22 MB |
| loader_gltf — DamagedHelmet | 0.0010 | 0.0028 | **2.83×** | 113.57 MB | 106.93 MB |
| geometry_terrain — 256×256 | 0.0003 | 0.0017 | **5.00×** | 25.01 MB | 8.81 MB |
| geometries — 12 primitives, orbit cam + rotation | 0.0033 | 0.0152 | **4.55×** | 9.14 MB | 5.48 MB |
| geometry_extrude_shapes — 3 extruded shapes | 0.0005 | 0.0048 | **9.67×** | 4.13 MB | 0.43 MB |

**CPU gate (weblood ≥ three.js on every example): PASS** — 2.1×–10×.
**RAM gate: FAIL** — weblood currently uses MORE memory than three.js in every
scenario. Not hidden: see below.

Which wins come from caching vs per-frame work:
- *static* frames (instancing_performance, helmet, terrain, extrude) hit the
  kernel drawlist cache + host replay path (no emit/uniform/attribute work).
  three.js still runs its normal render each frame.
- *moving* frames do full work on both sides: instancing_dynamic (JS transforms
  every frame) and geometries (camera orbits every frame → view hash changes →
  fresh emit every frame) still win 2.1× and 4.5×.
- Note three.js here has no shadows/postprocessing (official examples as-is);
  our shader is simpler (single lit shader + baseColor + fog).

## RAM — honest analysis

`weblood RAM` = wasm linear memory + GL buffers/textures the host created.
`three data` = geometry attribute/index arrays + instance matrices + texture
estimate (w×h×4×1.33). For the same scene both engines hold the same GPU
textures (helmet 5×2048² ≈ 107 MB in both), but weblood additionally:

1. **Baseline wasm ~3.7 MB even for an empty scene** (state 1.18 MB + drawlist
   0.53 MB + geo region 1 MiB default + wasm runtime/heap slack).
2. **A second copy of geometry + indices in the kernel geo region** (GL VBO/EBO
   are built from it and the region is kept: helmet +~1.4 MB, terrain +~5.8 MB).
3. **64 B per vertex** (pos/nrm/uv + 4 joints + 4 weights) for unskinned meshes
   too — three uses 32 B (pos/nrm/uv) for the same data (terrain 4.2 MB vs 2.4 MB).
4. **Growth high-water**: the geo region can only grow (arena memory is never
   returned); the terrain scenario peaks at ~25 MB.

Concrete next memory steps (not done yet): release/compact geo vertex+index
bytes after the GL upload (or upload from a shared buffer), split skin data out
of the 32-byte unskinned vertex path, shrink fixed regions (drawlist/state
defaults) and make the geo region's growth reclaimable.

## Fixes found by this expansion

- **Kernel emit supported only 8 mesh buckets** while the geo registry holds 16
  → `wl_render` trapped ("unreachable") on `webgl_geometries` (12 meshes).
  Emit now uses 16 buckets (`MAX_MESH`), packed scratch `slot*16+mesh`.
  Checksum and goldens unchanged.
- Host `dispose()` added (delete VAOs/VBOs/EBOs/textures/program + free wasm
  regions) — the suite runs one fresh engine per scenario on a shared GL
  context; without dispose the tab ran out of contexts.
- `loadGltfData`: the kernel loader returns the *old* mesh count when the geo
  region is too small → treated as failure, grow ×2, retry, throw if impossible;
  plus a one-shot geo sizing estimate from the glTF counts.

## Deviations from the official examples (documented)

- GUI/Stats/controls removed on both sides → fixed cameras (geometries uses the
  example's own orbiting camera; extrude/terrain/helmet fixed).
- Materials are each engine's own (three: MeshNormalMaterial / MeshPhongMaterial
  + uv grid / MeshBasicMaterial + CanvasTexture / GLTF PBR + ACES / Lambert;
  weblood: single built-in lit shader + baseColor texture + fog). Pixel output
  differs; frame CPU + RAM are what is compared.
- weblood culls per frame on fresh emits; three draws all instances.
- weblood composes the dynamic example's root rotation into each instance
  quaternion; geometries' per-mesh rotation is written as a quaternion into the
  entity table (no matrix composition).
- Suzanne: identical positions/indices (normals default on our side).
  geometries/extrude/terrain: identical vertex data from the same BufferGeometry.
- loader_gltf: HDR environment skipped on both sides (lights stand in).
  Extrude mesh3 had two materials in three (groups) — single material here.
- Not ported (out of reach of the v1 kernel: no shadows/postprocessing/points/
  lines/custom shaders/skinning >32 joints/GLB container): webgl_buffergeometry
  (160k tris → too big for the JSON loader path), webgl_geometry_minecraft
  (98k verts, ~10 MB glTF JSON), animation examples with >32 joint skins.

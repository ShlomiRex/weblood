## Results — 2026-12-31, ABI v10.3 (`--wasm-stack-size 128 KiB`), Chrome/Metal, 1024×640

| official example scenario | weblood ms | three.js ms | CPU speedup | weblood RAM | three data | RAM vs three |
|---|---|---|---|---|---|
| instancing_performance — 1 000 static | 0.0007 | 0.0020 | **3.00×** | 0.88 MB | 0.08 MB  **11.0× more** |
| instancing_performance — 4 000 static | 0.0005 | 0.0020 | **4.00×** | 0.88 MB | 0.26 MB  **3.4× more** |
| instancing_dynamic — 1 000 (JS update/frame) | 0.0717 | 0.1488 | **2.08×** | 0.88 MB | 0.08 MB  **11.0× more** |
| instancing_dynamic — 3 375 (JS update/frame) | 0.2417 | 0.5220 | **2.16×** | 0.88 MB | 0.22 MB  **4.0× more** |
| loader_gltf — DamagedHelmet | 0.0008 | 0.0030 | **3.60×** | **23.81 MB** | 106.93 MB  **4.5× less** |
| geometry_terrain — 256×256 | 0.0003 | 0.0018 | **5.50×** | 11.70 MB | 8.81 MB  **1.3× more** |
| geometries — 12 primitives, orbit cam + rotation | 0.0052 | 0.0143 | **2.77×** | 6.57 MB | 5.48 MB  **1.2× more** |
| geometry_extrude_shapes — 3 extruded shapes | 0.0007 | 0.0052 | **7.75×** | 1.81 MB | 0.43 MB  **4.2× more** |

ABI v10.3: kernel links with `--wasm-stack-size 131072` — Blood's default wasm
shadow stack is **1 MiB**, which was the 1.06 MB "empty instance" floor. Our
kernel is shallow (iterative loader/loops), 128 KiB is ample; an empty kernel
instance now measures 0.188 MB (was 1.06 MB). Baseline weblood RAM 1.75 → 0.88
MB; every scenario drops ~1 MB (helmet 24.69 → 23.81, terrain 12.57 → 11.70,
geometries 7.45 → 6.57, extrude 2.69 → 1.81). Checksum, goldens, 55 tests,
replay check unchanged; skinned example verified after the change.

RAM trajectory (weblood): baseline 3.69 → 1.94 → 1.75 → **0.88 MB**; terrain
25.0 → 17.3 → 13.3 → 12.57 → **11.70**; helmet 113.6 → 110.4 → 24.69 → **23.81**;
geometries 9.1 → 7.45 → **6.57**; extrude 4.1 → 2.69 → **1.81**. RAM wins:
helmet (23.81 vs 106.93, ~4.5× less). Remaining gap: terrain 11.70 vs 8.81,
geometries 6.57 vs 5.48 (kernel geo transient, f32 indices in geo), baseline
0.88 vs 0.08 (wasm runtime ~0.19 MB + our regions 0.72 MB vs three's scene-only
footprint; JS heap for three's scene objects is not counted).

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

# Official three.js example benchmarks (apples-to-apples)

Suite: `bench/examples.html` + `bench/examples.js` (serve the repo, open the page,
"Run all scenarios"). It replaced the synthetic suite (`bench/scenarios.*`,
`bench/compare.*` — removed).

Each scenario recreates one **official three.js example (r160)** on BOTH sides:
- **three.js side** — the example's own setup/animate code (r160 `three.module.js`,
  same assets), GUI/Stats/controls stripped, fixed camera.
- **weblood side** — the same scene on the Blood kernel. Geometry the example
  generates in JS (Suzanne JSON, terrain PlaneGeometry) is encoded at run time
  from that exact `BufferGeometry` into glTF bytes; same instance transforms.
  Render-info probes verify both sides really draw (1 call, matching triangle
  counts: 967k / 3.87M / 15 452 / 130 050).

Protocol: 400 warm-up, best of 3 × 600 tight synchronous frame calls, CPU ms per
frame (no yields inside a run — yields let Chrome flush the GPU).

## Results — 2026-12-31, ABI v9.1 (v9 + drawlist cache), Chrome/Metal, 1024×640

| scenario (official example) | weblood ms | three.js ms | speedup |
|---|---|---|---|
| instancing_performance — 1 000 instances (static) | 0.0003 | 0.0017 | **5.00×** |
| instancing_performance — 4 000 instances (static) | 0.0010 | 0.0043 | **4.33×** |
| instancing_dynamic — 1 000 instances (JS matrix update / frame) | 0.0747 | 0.1533 | **2.05×** |
| loader_gltf — DamagedHelmet (render only) | 0.0008 | 0.0035 | **4.20×** |
| geometry_terrain — 256×256 terrain (render only) | 0.0005 | 0.0023 | **4.67×** |

Gate (weblood ≥ three.js on every official example): **PASS** (before this
round: FAIL — 0.05× / 0.03× / 1.15× / 0.39× / 3.57×).

## What changed in the engine (ABI v9.1)

1. **Static-scene drawlist cache (kernel).** `wl.scene` keeps `H_SCENE_GEN`
   (bumped by every spawn/despawn/transform/tint/mesh write) and `wl_render`
   hashes the view inputs (VP + lights). If neither changed, `wl_render` skips
   the cull + emit and returns the cached instance count with `H_DLIST_FRESH = 0`.
   Skinned documents force a fresh emit path on the host (palette changes
   without touching entities).
2. **Host cached-replay path.** Fresh frame: program, uniforms, static-texture
   dirty band, instance upload, then one **per-command VAO** (vertex + element
   buffer + instance slice baked in) per draw. Cached frame: `clear` +
   `bindVertexArray` + `drawElementsInstanced` per command, material uniform
   only when it changes — no emit, no uniform upload, no attribute rebinds.
   Any host GL mutation (initGL, loadGltf, addTexture, setMaterialTex)
   invalidates both caches.
3. **Bone palette upload only for skinned documents** (was 512 floats every
   frame even when unused).
4. **Adaptive geo region (memory).** The kernel geometry region starts at
   1 MiB (262 144 f32) instead of a fixed 8 MiB; `loadGltfData` detects the
   loader's silent no-op on capacity (it returns the existing mesh count) and
   grows ×2 up to 2 MiB chars… (2 097 152 f32) copying the registry. Small games
   no longer reserve 8 MiB.
   **Bug caught by this change:** the kernel loader returns the old mesh count
   when the region is too small, so an earlier adaptive build silently loaded
   *nothing* for the helmet and terrain (the suite drew Suzanne for both and
   reported fake wins). `total <= meshCount_before` is now treated as failure →
   grow → retry, and a real failure throws. The numbers above are with all six
   meshes verified loaded (24/18/4 builtin + 505 + 14 556 + 65 536 verts).
5. Pins: checksum re-pinned `1203806613869929992` (0x10b4c7bcbdfba608) because
   `H_SCENE_GEN` is bumped by sim transforms; goldens unchanged (webgl2
   `0x57c67b4fd2a0fbf`, webgpu/metal `0x8d4054537d642325`); 55/55 tests.

## Memory (measured in the suite)

`weblood RAM` = whole wasm linear memory + GL buffers/textures created by the
host; `three.js data` = geometry attribute/index arrays + instance matrices +
texture estimate (image w×h×4×1.33). Per-scene, with one engine instance holding
all three example asset sets loaded during the run:

| scenario | three.js data | notes |
|---|---|---|
| instancing_performance 1k / 4k | 0.1 / 0.3 MB | Suzanne 505 v + instance matrices |
| instancing_dynamic 1k | 0.1 MB | same, matrices re-uploaded |
| loader_gltf helmet | 106.9 MB | 5 × 2048² textures dominate **both** engines |
| geometry_terrain 256 | 8.8 MB | 65 536 v + 390 150 idx + 1024² texture |

Honest reading: the kernel's fixed state is ~1.7 MB (state 295 712 f32 +
drawlist 131 600 f32) plus the adaptive geo region (1 MiB default), and GL
buffers/textures mirror three's for shared assets. For the heavy examples our
footprint is **not smaller** yet: we hold the same GPU textures plus a second
copy of geometry/indices in the kernel geo region (helmet ≈ 1.4 MB extra,
terrain ≈ 5.8 MB extra). Next memory step if we want to win there: release
the geo vertex/index bytes after the GL upload (or share the uploaded buffer)
and split the 32-byte skin slots out of unskinned vertices (64 B/vertex now vs
32 B in three).

## Deviations from the official examples (documented)

- GUI/Stats/controls removed on both sides → fixed cameras.
- Materials are each engine's own (three: MeshNormalMaterial / MeshBasicMaterial
  + CanvasTexture / GLTF PBR + ACES; weblood: single built-in lit shader +
  baseColor texture + fog). Pixel output differs; frame CPU is compared.
- weblood culls per frame on fresh emits (visible 860/1000, 3446/4000);
  three draws all instances.
- weblood composes the dynamic example's root rotation into each instance
  quaternion (three rotates a parent node for free).
- Suzanne: identical positions/indices (three computes normals; weblood loader
  default normals). Terrain: identical vertex/index/UV data.
- loader_gltf: HDR environment skipped on both sides (lights stand in).

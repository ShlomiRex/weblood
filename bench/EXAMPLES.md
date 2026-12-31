# Official three.js example benchmarks (apples-to-apples)

Suite: `bench/examples.html` + `bench/examples.js` (serve the repo, open the page,
"Run all scenarios"). It replaces the old synthetic suite (tunnel/static/glTF-gem
twin, `bench/scenarios.*` and `bench/compare.*` — removed).

Every scenario recreates one **official three.js example (r160)** on BOTH sides:

- **three.js side** — the example's own setup/animate code (r160 `three.module.js`
  from unpkg, same assets), with GUI/Stats/controls stripped and a fixed camera.
- **weblood side** — the same scene on the Blood kernel. Geometry the example
  generates in JS (Suzanne `BufferGeometryLoader` JSON, terrain `PlaneGeometry`)
  is encoded at run time from that very `BufferGeometry` into glTF bytes and fed
  to the kernel loader, so both engines consume identical vertex data; the same
  instance transforms are used on both sides.

Protocol: 400 warm-up frames, best of 3 × 600 **tight synchronous** frame calls,
CPU ms per frame (no rAF; no yields inside a run — yielding lets Chrome flush the
GPU and folds GPU backpressure into the CPU number, see "protocol note").

## Results — 2026-12-31, ABI v9, Chrome/Metal, 1024×640

| scenario (official example) | weblood ms | three.js ms | speedup |
|---|---|---|---|
| instancing_performance — 1 000 instances (static) | 0.0345 | 0.0018 | **0.05×** |
| instancing_performance — 4 000 instances (static) | 0.0530 | 0.0017 | **0.03×** |
| instancing_dynamic — 1 000 instances (JS matrix update / frame) | 0.1355 | 0.1560 | **1.15×** |
| loader_gltf — DamagedHelmet (render only) | 0.0077–0.0100 | 0.0030–0.0033 | **0.33–0.39×** |
| geometry_terrain — 256×256 terrain (render only) | 0.0012–0.0017 | 0.0042–0.0047 | **2.80–3.57×** |

Gate (weblood ≥ three.js on every official example): **FAIL** — three.js wins the
static-instancing and single-mesh glTF examples on CPU frame cost. What the
numbers mean:

1. **instancing_performance (three.js wins, 20–30×):** the official example sets
   the instance matrices once; three.js then does *zero* per-frame CPU work (the
   instance buffer stays GPU-resident, `renderer.render` ~1.7 µs). weblood's
   kernel re-culls and re-emits every entity every frame by design (0.035 ms at
   1 000; 3 446/4 000 visible after frustum cull). This is the price of the
   kernel-side per-frame cull/emit model on a scene that never changes — the
   fix if we want it is a "static bake" / persistent-drawlist fast path.
2. **loader_gltf (three.js wins, ~0.35×):** one textured mesh; our per-frame host
   overhead (~8–10 µs) dominates: uniform uploads (including the 512-float bone
   palette every frame), instance `bufferSubData`, per-command attribute
   re-binding vs three's cached state (~3 µs). Optimization targets: skip bone
   upload when no skinned draws, cache attribute pointers.
3. **instancing_dynamic (weblood 1.15×):** the example's cost is its JS loop
   (1 000 × Euler→matrix). weblood writes the quaternion straight into the entity
   table (`setPos/setQuat`), no Object3D/matrix composition — slightly faster.
4. **geometry_terrain (weblood 2.8–3.6×):** one big static mesh, render only —
   our draw submission is cheaper than three's per-object state work.

## Deviations from the official examples (documented, CPU cost only is compared)

- GUI/Stats/OrbitControls/FirstPersonControls removed on both sides → fixed
  cameras (the example's autoRotate / camera fly-through is not part of either
  frame).
- Materials are the engines' own: three uses the example's
  `MeshNormalMaterial` / `MeshBasicMaterial + CanvasTexture` / GLTFLoader PBR
  with ACES; weblood uses its single built-in lit shader + baseColor texture +
  fog. Pixel output differs; frame CPU is what is compared.
- weblood's `instancing_performance` culls per frame (visible 860/1 000,
  3 446/4 000); three draws all instances.
- weblood's `instancing_dynamic` composes the example's root rotation
  (`mesh.rotation.x/y`) into each instance quaternion (three rotates a parent
  node for free).
- Suzanne: identical positions/indices; three computes vertex normals,
  weblood's loader defaults normals (CPU parity unaffected).
- Terrain: identical vertex/index/UV data (same `PlaneGeometry` after height
  displacement, converted to glTF); texture is the same generated canvas.
- `loader_gltf`: HDR environment (RGBELoader) skipped on the three side too —
  lights stand in for it; weblood loads the same DamagedHelmet glTF + textures.

## Protocol note (why tight loops)

An earlier draft of this harness yielded to the event loop between 100-frame
chunks. With yields, Chrome presents the frame and the GPU work of weblood's lit
shader on ~3.9 M triangles (4 000 × 967) showed up as ~2.4 ms/frame of submit
stalls, while three's `MeshNormalMaterial` (same triangle count) did not — the
"CPU" number was measuring GPU-bound backpressure, not engine CPU. In tight
runs weblood's kernel emit is ~0.11 ms and the full `render()` ~0.09–0.15 ms at
4 000 instances. The harness now times tight, and yields only between runs.

## Harness additions made for this suite (ABI v9)

- `GEO_FLOATS` 1 048 576 → 2 097 152 (8 MiB): the 256×256 terrain
  (65 536 verts × 16 floats + 390 150 indices) needs ~1.44 M floats.
  `wl_version()` = 9. State layout, checksum `9025040131850049032` and golden
  pins unchanged.
- Host: `loadGltfData(jsonBytes, binBytes)` (in-memory glTF, no image decode),
  and per-entity transform writes `setPos / setQuat / setScale / setMesh /
  setTint` (dirty-marked for the static GPU texture band).

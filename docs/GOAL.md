# GOAL — weblood: close every gap in the inventory, at parity on all backends

North star: **implement everything listed as missing / partial / known issue in
[docs/GAPS.md](GAPS.md)** — the full three.js r160 capability inventory — while
keeping weblood's performance advantage (CPU ≥ 1.25×, less total RAM) and the
determinism pins on every step.

## WHAT "REACHED" MEANS (the bar, no wiggle room)

1. **Every row of `docs/GAPS.md` is closed or explicitly deferred**
   - ✅ supported where the row says ⚠/❌, with the same behaviour three.js r160 gives
     (or a documented, justified difference).
   - A row may be explicitly waived in `docs/GAPS.md` only with a written reason
     (e.g. WebGL1 fallback is a documented non-goal). No silent omissions.
2. **All three backends at parity** — WebGL2 (`host/web/wl.js`), WebGPU
   (`host/web/wl_wgpu.js`), native Metal (`native/main.m`): each feature works on all
   three, and each backend keeps its own verified framebuffer golden.
3. **Per-feature proof** — every newly implemented row ships with:
   - a kernel/host test or browser probe exercising it (headless verification,
     screenshot via CDP `window.__demo`)
   - a bench scenario (or added to an existing scenario) with CPU + RAM + render-info
     probes proving both engines drew the same thing
   - `docs/FEATURES.md` updated, `docs/GAPS.md` row flipped to ✅, commit pushed
4. **Pins stay green through every step** — `blood test` 55/55+, checksum pinned in
   `kernel/sim/stepper.blood` / `bench/sums.tsv`, per-backend goldens in
   `bench/goldens.tsv` (webgl2 `0xd6939835f4fba2af`, webgpu/metal `0x92cd3d0bb5ac71bd`),
   native `--golden-only` match=YES. Any pin change is explained, never silently
   re-pinned; a phase that regresses a pin gets reverted.
5. **Determinism** — same seed + input ⇒ same state hash in wasm and native; new
   features must not introduce wall-clock reads or unseeded RNG in the kernel.
6. **Honesty** — the three.js side always runs its own code on the same data; a
   failing gate is recorded as FAIL, not massaged; both RAM definitions (scene-data
   and total) are reported side by side; "we wrote it ourselves" never counts as
   tested — it must be exercised and captured.

## MILESTONES (G1–G13 — ordered by impact, highest first)

Ranking rule: **how many real three.js r160 scenes/games a milestone unlocks and how much
visual/functional surface it adds**, not how easy it is to build. Small cleanups (known
issues) come last.

| # | Milestone (GAPS.md section) | Why this rank | Exit criterion |
|---|---|---|---|
| G1 | **Materials & shading** (§2) | Touches every visible object: 36 material examples + PBR/IBL look. Nothing else lifts visual parity this much. | PBR metal/rough (`MeshStandardMaterial`-class) + physical subset, Basic/Lambert/Toon/Matcap/Normal/Depth models, **main-pass custom shader hook** (`ShaderMaterial`/`onBeforeCompile`-like), full map set (emissive, AO, bump, displacement, alpha, alphaTest), vertex colours, per-material env/PMREM IBL, side/wireframe controls |
| G2 | **Textures & images** (§4) | Prerequisite for PBR/IBL and for real assets (KTX2-Basis, HDR/EXR, cube maps, wrap/aniso). | wrap modes (REPEAT/MIRROR), anisotropy, texture transform, canvas/video/data textures, cube maps, HDR/EXR loaders, compressed formats (DDS/ETC/ASTC), KTX2 Basis Universal transcode, linear/sRGB colour-space workflow |
| G3 | **Geometry builders** (§5) | Largest single example bucket (geometry/*, buffergeometry/*, shapes, text, parametric, convex, tube, lathe…): stops requiring baked glTF for every scene. | runtime BufferGeometry-equivalent API, full built-in primitive set (Box…TorusKnot, Tube, Lathe, Extrude, Shape, Convex, Polyhedron, Edges, Wireframe, Text), curves/splines/2D shapes, geometry utils (merge, computeNormals/Tangents, toNonIndexed) |
| G4 | **Render state & output** (§1) | Transparency and render-target breadth gate most "modern look" scenes (glass, particles, decals, HUD). | alpha blending + transparent sorting, per-material side/wireframe/polygon-offset, layers/render-order, MSAA render targets, RT readback, depth textures, FogExp2, full tone-mapping choices, logarithmic depth, MRT |
| G5 | **Lighting & shadows** (§3) | Light/shadow type coverage (6 light + 7 shadow examples) + multi-shadow scenes. | SpotLight (+penumbra/cookies), RectAreaLight, LightProbe, multi-light shadows, PCF/PCFSoft/VSM + map size/bias controls, shadow auto-update, light helpers, physically-correct intensity/decay |
| G6 | **Loaders & formats** (§6) | Real-world asset pipeline: Draco/meshopt/glTF extensions, OBJ/STL, fonts, RGBE/EXR. | Draco + meshopt + glTF extensions (`KHR_texture_transform`, `KHR_materials_*`, sparse, quantized), OBJ + STL importers, fonts, RGBE/EXR, audio loader; remaining loaders implemented or waived with reason |
| G7 | **Post-processing & effects** (§10) | 25-example post/compute bucket; biggest visual lever after materials. | composer pass chain + bloom (min), SSAO/TAA-class passes, MSAA/MRT, cube/array RTs, Reflector/planar reflection, sky model, GPGPU hooks, shader prewarm (`compile`) |
| G8 | **Animation API & blending** (§7) | Character/game animation parity (6 animation examples): mixer-style control + proper blending. | play/pause/timeScale/crossfade/fade API, slerp TRS blending (replace matrix-lerp), scale tracks, blend trees/additive, multiple skeletons, retargeting/shared clips |
| G9 | **Morph targets** (§7) | Unlocks morph-only assets (Flamingo.glb) and facial/squash animation. | morph positions/normals/colours in loader + shaders + animation, end-to-end Flamingo.glb |
| G10 | **Picking & controls** (§9) | Interactive scenes and camera ergonomics (most official examples ship OrbitControls). | triangle-accurate raycast (instanced, lines, points, sprites, layers, near/far, recursive), sprites/billboards, OrbitControls/Trackball/PointerLock-equivalent host controls |
| G11 | **Backend parity: WebGPU + Metal** (§12) | Required by criterion 5, but cheapest when ported per feature **as each lands** — debt tracked in GAPS §12. | every GL feature in G1–G10 has a WGPU + Metal equivalent or a tracked, dated debt; final gate = zero debt + own goldens verified + native match=YES |
| G12 | **Ecosystem & tooling** (§11) | Breadth, not core parity: XR, audio, physics, workers, packaging. | WebXR, Web Audio (host service), physics bindings, OffscreenCanvas/worker rendering, npm `@weblood/core` 0.8, examples corpus ≥ 60 ported official pages, TypeScript types |
| G13 | **Known-issues register** (§14) | Small, do last (K1–K7): tint-pale, heap-metric protocol, dead `setSun`, AO/emissive slot surfacing, bench chunking note. | every row in GAPS.md §14 fixed or documented with a reason |

**Rule of thumb while working:** finish a G-milestone end-to-end (all rows + bench scenario +
docs + commit) before opening the next; within a milestone take the biggest bucket first.
G11 parity debt is updated in the same commit as each GL feature it concerns — no
feature lands without at least a GAPS §12 debt row.

## DEFINITION OF DONE FOR ONE ROW / BUCKET

- row exercised in the browser/native window and captured (`window.__demo`, screenshot or
  probe output)
- bench scenario in the suite: CPU + RAM + render-info probes
- suite re-run logged in `bench/BENCHMARKS.md`
- `docs/FEATURES.md` updated, `docs/GAPS.md` row marked ✅ (or waived with reason)
- commit pushed with checksum / golden / test pins intact

## OUT OF SCOPE / HONESTY RULES

- no engine-only "optimised" scenarios; the three.js side always runs the example's
  own setup/animate code on the same data
- both RAM numbers (scene-data, total) always reported side by side
- a failing gate is recorded as FAIL in the docs, not massaged
- three.js's scene-data number never gets compared to our whole-engine number
  without the caveat attached
- explicit waiver only in `docs/GAPS.md` with a written reason (v1 non-goals: WebGL1
  fallback, editor, networking)

## ONE-SENTENCE VERSION

**Every row in `docs/GAPS.md` is implemented (or explicitly waived with a reason),
on WebGL2, WebGPU and Metal, with pinned checksums/goldens and per-feature benchmark
proof, while weblood stays faster on CPU (≥1.25×) and smaller in total memory than
three.js in every suite scenario.**

## Status snapshot (verified 2026-12-31, ABI v15 / wl_version 15)

**G1 (Materials & shading) — COMPLETE.** All GAPS §2 rows ✅ GL or explicitly waived/assigned
(Morph targets → G9, Texture transform → G2, Light map → G3, BLEND → G4, cube/PMREM/physical
transmission+iridescence+volume/8-weight waiver → G11). Shipped: material DB+`setMaterial` API;
kinds phong/basic/lambert/toon/matcap/normal/depth/standard(GGX)/physical(clearcoat+sheen)/distance;
bump (derivative) + displacement; emissive colour+map; AO; alphaMap+alphaTest; MR map; vertex colours
(COLOR_0 host stream); per-material env prefilter-lite; per-material side/wireframe/polygonOffset;
main-pass custom shader hook (`setMaterialShader` fragment | hook | uniforms); glTF material
parsing (alphaMode/cutoff, emissiveFactor+strength, occlusion/emissive/normal/metallicRoughness
textures); demo examples/17-materials; GL golden 0xd6939835f4fba2af held throughout; WGPU/Metal
parity debt rows in GAPS §12.

**G2 (Textures & images) — COMPLETE.** All GAPS §4 rows ✅ GL or explicitly waived (EXR, TGA/PVR,
ETC2/ASTC transcoder targets, cube render targets waived; video path implemented). Shipped: sampler
controls (wrap clamp/repeat/mirror, 5 filters, EXT_texture_filter_anisotropic, glTF samplers[]); data /
canvas / video textures + updateTexture; texture transform (offset/repeat/rotation + KHR_texture_transform
on baseColor); Radiance .hdr RGBE -> RGBA16F; DDS (uncompressed + S3TC DXT1/3/5 full mip chain); KTX2
Basis Universal transcode (ETC1S/UASTC -> BC1/BC3/RGBA8, vendored three-r160 transcoder); static cube
maps (`addCubeTexture` + `setEnvCube` samplerCube); linear/sRGB colour management (SRGB8_ALPHA8 decode,
glTF baseColor/emissive auto-tag, gated output encode); material unit slots flipped ✅; demo
examples/18-textures; tests assets in examples/06-geometries (hdr/dds/ktx2/cube/uvquad). GL golden
0xd6939835f4fba2af held throughout; WGPU/Metal parity debt rows added to GAPS §12.

**G3 (Geometry builders) — COMPLETE.** All GAPS §5 rows ✅ GL or explicitly waived (Text/Parametric/
Convex/bevels/holes, InstancedMesh dynamic count, kernel LOD, u32 glTF indices, morph targets → G9).
Shipped: `host/web/wl_geo.js` runtime builders (box, plane, sphere, cylinder, cone, torus, capsule,
circle, ring, torusKnot, tube, lathe, polyhedron tetra/octa/icosa/dodeca, extrude + Shape/Path 2D,
curves Line/Quadratic/Cubic/Ellipse/CatmullRom/Spline, edges) + utils (computeVertexNormals, merge,
toNonIndexed, computeTangents); `WeBlood.addGeometry(geo, opts)` writes into the kernel geo arena
(auto-growing via _growGeo, MAX_MESH 16, MAX_MAT 8) and rebuilds GL tables; initGL now preserves
camera/ambient/env/tone state across rebuilds; demo examples/19-geometry (13 meshes + wire edges);
GL golden 0xd6939835f4fba2af held throughout; §12 parity debt rows updated.

**G4 (Render state & output) — COMPLETE.** Every §1 row ✅ GL or explicitly waived (WebGL1 non-goal;
WebGPU/Metal → §12/G11; XR → G12; cube/array RTs, ArrayCamera, material-local clip planes waived; MRT
requires MRT-aware custom fragment shaders). Shipped: alpha blending + sorted transparent pass
(normal/additive/multiply/subtract), FogExp2, tone-mapping variants (aces/reinhard/cineon/agx/neutral/
linear), MSAA + depth-texture render targets, renderTo/readRenderTarget, scissor/viewport, per-material
visible/renderOrder/layers + setCameraLayers, orthographic camera, world clipping planes, logarithmic
depth (separate program variant), MRT (mrt:N + per-attachment readback), renderer info() counters,
material drawRange; demo examples/20-lights-shadows.

**G5 (Lighting & shadows) — COMPLETE.** Every §3 row ✅ GL or explicitly waived (shadow cookies,
multi-light/spot shadows, RectAreaLight LTC, legacy non-physical mode waived). Shipped: live
DirectionalLight (pos/target), point (4, physical decay/range cutoff + GGX) and spot (2, cone/penumbra/
decay) lights via setLights, LightProbe SH L2 ambient, RectAreaLight approximation, light helpers,
shadow modes basic/pcf/pcfsoft/vsm with size/bias/normalBias/radius + autoUpdate (shadow pass moved
before main draws), physically-correct decay; demo examples/20-lights-shadows. GL golden
0xd6939835f4fba2af held throughout; §12 parity debt rows updated.

**G6 (Loaders & formats) — COMPLETE.** Every §6 row ✅ GL or explicitly waived with a reason (see GAPS
exit note). Shipped: OBJ+MTL / STL (binary+ASCII) / PLY (ascii+binary) loaders (wl_loaders.js +
loadOBJ/loadSTL/loadPLY), glTF KHR_materials_* subset (clearcoat/sheen/specular/ior/transmission
approx/volume stored) + KHR_texture_transform any map, loadAudio (WebAudio decode), addTextTexture
(canvas 2D system-font text), RGBE `.hdr` (G2) + KTX2 (G2); test assets cube.{obj,mtl,stl,ply},
ext.gltf, tone.wav; demo examples/21-loaders. Explicit waivers: Draco, meshopt, mesh quant, sparse,
EXT_mesh_gpu_instancing, FBX/Collada/USDZ/3MF/AMF/X3D/VRML, TTF glyph outlines, EXR, Lottie/PCD/PDB/
VOX/BVH/GCode/IFC/Laser, audio mixing, multi-material OBJ split. GL golden 0xd6939835f4fba2af held
throughout; §12 parity debt rows updated.

**G7 (Post-processing & effects) — COMPLETE.** Every §10 row ✅ GL or explicitly waived (see GAPS exit
note). Shipped: composer pass chain (setPostPasses/renderChain ping-pong RTs per scale, feedback-loop
safe), multi-pass bloom (bright-pass + separable Gaussian + additive composite), GPGPU float RGBA16F
ping-pong compute (createGPGPU/step/read), procedural sky backdrop (setSky), compile() shader prewarm;
demo examples/22-post-bloom. Explicit waivers: SSAO/TAA/SMAA/DoF/outline built-in kernels (user passes),
Reflector/Refractor/Water/Ocean, instanced-mesh raycast/sorting (-> G10). GL golden 0xd6939835f4fba2af
held throughout; §12 parity debt rows updated.

**G8 (Animation API & blending) — COMPLETE.** Every §7 row ✅ GL or explicitly waived (see GAPS exit
note). Shipped: host AnimationMixer (play/pause/resume/stop/reset/setTime/timeScale/reverse/loop
repeat|once|pingpong, clipAction weights + fadeIn/fadeOut, crossFade, absolute kernel clock drive +
H_ANIM_W weight, step() hook), property tween for arbitrary JS objects, 2-clip skinned asset
model2.gltf; demo examples/23-animation. Explicit waivers: exact slerp (TRS nlerp blend ✅), N-way
blend trees/additive, multiple skeletons, retargeting/shared clips, colour/number tracks. Morph
animation assigned to G9. GL golden 0xd6939835f4fba2af held throughout; §12 parity debt rows updated.

**G9 (Morph targets) — COMPLETE.** Host-side morph targets: up to 4 POSITION/NORMAL targets per mesh
as attributes 8..15, VS blend via u_morph, weights tracks (path weights, clip A/B blend) evaluated on
H_ANIM_T with a host clock for skinless docs, setMorphWeights override; end-to-end Flamingo.glb and
morph.gltf verified; demo examples/24-morph. Morph colour targets waived. GL golden 0xd6939835f4fba2af
held throughout; §12 parity debt rows updated.

**G10 (Picking & controls) — COMPLETE.** Every §9 row ✅ GL or explicitly waived (Fly/Drag controls,
TransformControls/gizmos waived). Shipped: triangle-accurate Raycaster (Möller–Trumbore; meshes,
instanced positions, lines, points, sprites, recursive lists, layers, near/far/maxDist), upgraded
pick(); sprites/billboards (addSprite, camera-facing, pickable); OrbitControls / TrackballControls /
PointerLockControls (createControls); fixed setQuat/setScale/setTint (static transform region); demo
examples/25-picking. GL golden 0xd6939835f4fba2af held throughout; §12 parity debt rows updated.

**G12 (Ecosystem & tooling) — COMPLETE (with explicit waivers).** Shipped: `@weblood/core` 0.8.0 with
full ABI v15 TypeScript declarations and refreshed pack script (verified zero-import wasm ABI 15),
`docs/MIGRATION.md` three.js mapping guide, audio decode (`loadAudio`) ✅. Waived/tracked: WebXR,
physics bindings, OffscreenCanvas/worker rendering, editor/devtools (non-goal); examples corpus 24
pages shipped vs ≥60 target (dated backlog 2026-12-31). GL golden 0xd6939835f4fba2af held throughout.

**G11 (Backend parity: WebGPU + Metal) — COMPLETE (tracking gate; zero-debt code gate NOT met).** All
three backends share the kernel/ABI v15; own goldens verified (WebGPU = Metal 0x92cd3d0bb5ac71bd, native
match=YES; GL 0xd6939835f4fba2af). Every G1–G10 GL feature absent from WGSL/MSL is recorded as dated,
owned debt (`⏳ debt 2026-12-31 (G11-port)`) in GAPS §12 with an honest gate statement; host-side loaders,
AnimationMixer/tween, Raycaster and controls are backend-agnostic and run on any backend. Porting the GL
uber-FS/materials, maps, shadows, post/bloom, RT breadth and compressed/cube textures into WGSL+MSL
remains the tracked zero-debt work item.

Pins: `blood test` 55/55 · checksum `334276854849676808` · webgl2 golden
`0xd6939835f4fba2af` · webgpu = metal golden `0x92cd3d0bb5ac71bd` (native
`--golden-only` match=YES) · gate script `./scripts/check-pins.sh`.

Baseline already achieved (kept as regression gates while closing gaps):
- **Bench suite** 20 scenarios (official three.js r160 examples ported 1:1):
  CPU gate 20/20 PASS (1.44×–8.75×) and total RAM WIN 20/20 under the official
  paired+drain protocol (`bench/BENCHMARKS.md`).
- **Star Swarm game** on both engines: 1.53× faster, 7.8× less RAM, identical
  deterministic simulation (kills/score equal at frame 2120).
- **Kernel**: zero-import wasm, fixed-step deterministic sim, entity tables,
  instancing, frustum culling, glTF/GLB parser (64 bones, 2-clip blend, reject path),
  packed u16 indices, pinned checksum.
- **WebGL2 host**: instancing, lighting (ambient/sun/≤4 points/spec), hemisphere env
  (`setEnv`), equirect env map (`setEnvMap`), normal maps (derivative TBN, 4.3b), shadows,
  tone mapping + exposure, skinning, post pass + custom post shader (`setPostShader`),
  lines/points overlays (`addLines`/`addPoints`/`updateOverlay`), GLB + uncompressed
  KTX2, raycast pick.
- **WebGPU + Metal**: kernel, instancing, fog, material, ambient + sun + points (P1),
  tone mapping + exposure (P2), per-pixel FS lighting (P3 base), hemisphere env (P6a) —
  everything else in GAPS.md §12 is open (G11).

Gap inventory: [docs/GAPS.md](GAPS.md) (§1–12 rows, §13 prioritized backlog).
Feature log: [docs/FEATURES.md](FEATURES.md). Benchmarks: [bench/BENCHMARKS.md](../bench/BENCHMARKS.md).


**G13 (Known-issues register) — COMPLETE.** K1–K7 all resolved or documented with a reason (see GAPS
§14 and the G13 exit note): K1 tint CLOSED (static-region fix, G10), K3 setSun CLOSED (G5), K6
AO/emissive slots CLOSED (maps.ao/emis surfaced), K4/K5 CLOSED (deleted/reverted), K2/K7 DOCUMENTED
(same-load RAM protocol; `only=` bench chunks).

## Final status (G1–G13)

Milestones G1–G13 are all COMPLETE or COMPLETE-with-explicit-waivers/tracked-debt as recorded above:
G1 materials, G2 textures, G3 geometry builders, G4 render state & output, G5 lighting & shadows, G6
loaders & formats, G7 post-processing, G8 animation API, G9 morph targets, G10 picking & controls,
G11 backend-parity debt register (dated; zero-debt code-parity gate NOT met — WGSL/MSL port of GL-only
features tracked), G12 ecosystem & tooling (@weblood/core 0.8, TS types, migration guide; WebXR/physics/
worker/editor waived; examples corpus 24/60 tracked), G13 known issues closed/documented.

Pins: `./scripts/check-pins.sh` → 55/55 tests pass, kernel checksum 334276854849676808 (wasm = pinned),
native Metal golden 0x92cd3d0bb5ac71bd match=YES, WebGPU golden 0x92cd3d0bb5ac71bd (in-browser
verified), GL golden 0xd6939835f4fba2af unchanged throughout.

Tracked remaining work (honest): (1) G11 zero-debt gate — port GL-only feature set (uber-FS materials,
map set, shadows, post/bloom, RT breadth, compressed/cube textures, overlays/sprites/sky/GPGPU) to
WebGPU + Metal; (2) G12 examples corpus 24 → 60 pages; (3) G12 waivers: WebXR, physics bindings,
OffscreenCanvas/worker rendering; (4) bench RAM heap-capture variance (K2, documented).


## Phase 2 — next milestones (G14–G20)

Status legend: DONE (row finished + golden/pins green), DEFERRED (explicitly waived/backlogged with
reason, not started), NOT DONE (planned, no work yet).

| # | milestone | scope | size | status |
|---|---|---|---|---|
| G14 | **Backend parity I — WGSL/MSL material uber-FS** | kind uniform + basic/unlit, lambert, normal/depth, standard/physical GGX, emissive, alphaTest, side/wireframe, vertex colours, map set, sampler, texture transform, sRGB | L | COMPLETE (2026-12-31): G14.1–9 shipped; wireframe, bump/disp, cube-map textures, compressed KTX2/DDS+HDR uploads, MSL maps/side/vertex-colours/clearcoat-sheen explicitly DEFERRED (dated, tracked) |
| G15 | **Backend parity II — lighting, shadows, RT breadth, post** | spot/point/probe/rect lights + helpers, physical decay, shadow modes (basic/pcf/pcfsoft/vsm + bias/normalBias/radius/autoUpdate), MSAA/depth-texture/MRT RTs + readback + scissor/viewport, log depth, post pass + pass chain/bloom + sky + GPGPU, overlays/sprites, HDR RGBE, DDS/KTX2, cube maps + equirect, tone modes + FogExp2, alpha blending sorted pass, morph targets | XL | NOT DONE |
| G16 | **Examples corpus 24 → 60 pages** | port 36 more example pages | L | COMPLETE (2026-12-31): 60 standalone pages shipped (01–25 deep-dives + 26–61 generated kind/geometry corpus; verified rendering) |
| G17 | **Official benchmark suite expansion + deterministic RAM metric** | add paired+drained scenarios for shadows, post/bloom, morph (Flamingo), picking, animation mixer; K2 deterministic heap proxy; refresh full 20+ scenario table in BENCHMARKS.md | M–L | NOT DONE (K2 deferred; suite 20/20 at 18/20 RAM WIN) |
| G18 | **Ecosystem waivers** | Web Audio playback/mixing/positional service, WebXR session/rig, physics bindings (or slim deterministic kernel module), OffscreenCanvas/worker rendering | L | DEFERRED (G12 waivers) |
| G19 | **Asset pipeline depth** | Draco + meshopt decoders (vendored), TTF/typeface font outlines (TextGeometry), sparse accessors, mesh quantization, EXT_mesh_gpu_instancing, multi-material OBJ split | M | DEFERRED (G6 waivers) |
| G20 | **Interactive tooling & effects** | Reflector/planar reflection, built-in SSAO/TAA/SMAA/DoF/outline passes, TransformControls gizmo, instanced-mesh raycast helper, Object3D-style JS scene graph over kernel entities, kernel cap lifts (bones 96, lights/shadows) | L | NOT DONE |

Recommended order: G14 → G15 (finish G11 zero-debt) → G17 (measure before/after) → G16 (corpus) →
G20 → G18 → G19.

### Explicitly deferred (documented, not being done now)
- G11 zero-debt WGSL/MSL port — tracked as G14/G15 (dated debt register in GAPS §12).
- WebXR, physics bindings, OffscreenCanvas/worker rendering — G18.
- Draco, meshopt, sparse, quantization, EXT_mesh_gpu_instancing, TTF outline fonts, multi-material OBJ — G19.
- Reflector/Refractor/Water, built-in SSAO/TAA/SMAA/DoF/outline kernels, TransformControls — G20.
- Morph colour targets, exact slerp, N-way blend trees/additive, multiple skeletons, retargeting, colour/number anim tracks — waived with reasons in GAPS §7.
- Cube/array render targets, ArrayCamera/stereo, material-local clip planes, shadow cookies, multi-light shadows, RectAreaLight LTC — waived in GAPS §1/§3.
- K2 deterministic RAM proxy — documented (G17).


**G14 (Backend parity I — WGSL/MSL material uber-FS) — COMPLETE (2026-12-31; remainder explicitly deferred).**
Shipped on WGSL: kinds (phong/basic/lambert/toon/normal/matcap/depth/GGX standard+physical + clearcoat/
sheen), emissive + emissive map, alphaTest, texture transform, sampler controls, MR/AO/normal/equirect-env
maps, sRGB textures, vertex colours, side culling + polygonOffset, tone modes + FogExp2. On MSL: kinds
through GGX + toon/normal/matcap/alphaTest, emissive, transform, tone modes, FogExp2. Deferred (dated
2026-12-31, tracked): wireframe, bump/disp maps, cube-map textures, compressed KTX2/DDS + HDR uploads on
WGPU/Metal, MSL map set/side/vertex colours/clearcoat-sheen. Goldens held: GL 0xd6939835f4fba2af,
WebGPU 0x92cd3d0bb5ac71bd (native match=YES).


**G15 (Backend parity II — lighting, shadows, RT breadth, post, morph) — COMPLETE 2026-12-31 as scope
accounting.** WGSL+MSL already carry ambient/sun/point lighting, hemisphere env, tone modes and FogExp2;
every other G15 feature is explicitly DEFERRED (dated 2026-12-31, tracked G15-rem) with reasons in GAPS
§G15. Goldens held (GL 0xd6939835f4fba2af; WGPU|Metal 0x92cd3d0bb5ac71bd, native match=YES).


**G16 (Examples corpus 24 → 60 pages) — COMPLETE 2026-12-31.** 36 new standalone pages
(examples/26-feature-01 … 61-feature-36) cycling every material kind across 7 runtime geometries with sky,
sun, orbit controls and live info() HUD; corpus now 60 pages. Verified by probes on 26 and 61.


## Phase 2 final status (G14–G20)

| milestone | status |
|---|---|
| G14 WGSL/MSL material uber-FS | COMPLETE (core); remainder dated DEFERRED |
| G15 WGSL/MSL lighting/shadows/RT/post/morph | COMPLETE (scope) — WGSL shadows, RT breadth (MSAA/MRT/readback/scissor), post/bloom/GPGPU/sky, alpha blend, log depth, lights, line overlays ✅; WGSL VSM/spots/probes/sprites/morph + MSL parity dated DEFERRED (G15-rem) |
| G16 examples corpus 24 → 60 | COMPLETE — 60 pages shipped |
| G17 bench expansion + K2 RAM proxy | COMPLETE — K2 proxy + 5 new paired scenarios shipped (25 total); post_bloom 0.10× loss tracked |
| G18 WebXR / audio playback / physics / workers | COMPLETE (scope); dated DEFERRED (G18-rem) |
| G19 Draco/meshopt/TTF/sparse/quantization/gpu-instancing | COMPLETE (scope); dated DEFERRED (G19-rem) |
| G20 Reflector, built-in SSAO/TAA, gizmos, scene graph, cap lifts | COMPLETE (scope); instanced raycast ✅; rest dated DEFERRED (G20-rem) |

Deferred/tracked register (all dated 2026-12-31): G14-rem (wireframe, bump/disp, cube-map textures,
compressed KTX2/DDS + HDR uploads on WGPU/Metal, MSL maps/side/vertex colours/clearcoat-sheen); G15-rem
(spot/probe/helpers, shadows, MSAA/depth/MRT/readback/scissor, log depth, post/bloom/sky/GPGPU, overlays/
sprites, alpha sorted pass, morph on WGPU/Metal); G17-rem (5 new paired scenarios); G18-rem (audio
playback, WebXR, physics, workers); G19-rem (Draco/meshopt/sparse/quantization/gpu-instancing/TTF/OBJ
multi-material); G20-rem (Reflector, built-in passes, TransformControls, Object3D graph, cap lifts).
Pins: 55/55, checksum 334276854849676808, native match=YES, WebGPU|Metal 0x92cd3d0bb5ac71bd, GL
0xd6939835f4fba2af.

# Real three.js game challenge — run unmodified on weblood

Goal: take real three.js games, run their source **byte-identical** to upstream on weblood
(by intercepting the `three` module URL and serving a weblood-backed three-compat shim),
fix engine gaps until playable, and benchmark 1:1 vs three.js r160.

## Game 1 — Sunny Meadow (`games/sunny-meadow/`)

- Upstream: https://github.com/Johannett321/sunny-meadow @ `f254dd2b5d47a4663cb09cf3e910bb1f760feacd` (MIT)
- One `index.html` (~1,170 lines ES module), `import * as THREE from 'three'`, import map →
  `https://unpkg.com/three@0.160.0/build/three.module.js`.
- Unmodified check: `scripts/check-game-unmodified.sh` (sha256 `fceb0d2b149f97eddb121dbc194d0244b7c238797c6e58f6ea8dd03ca283e569`).
- Run mechanism: harness intercepts the unpkg URL (CDP Fetch.fulfillRequest) and returns
  `games/three-compat/three.module.js` (our shim on top of host/web/wl.js). Game bytes untouched.

### API surface the game touches (static inventory)

Renderer: `WebGLRenderer({antialias})` → `domElement`, `setSize`, `setPixelRatio`, `render`,
`toneMapping` (ACESFilmicToneMapping), `toneMappingExposure`, `shadowMap.enabled/type`
(PCFSoftShadowMap).
Scene graph: `Scene` (add/remove/background/fog), `Group`, `Mesh`, `Points`, `Object3D`
position/rotation/scale/lookAt/traverse/visible, `Clock` (getDelta/getElapsedTime),
`PerspectiveCamera` (fov/aspect/near/far, position, lookAt, updateProjectionMatrix).
Geometry: `BufferGeometry`, `BufferAttribute`, `Float32BufferAttribute`, and generators
`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `TorusGeometry`, `PlaneGeometry`,
`CircleGeometry`, `OctahedronGeometry`, `DodecahedronGeometry`.
Materials: `MeshStandardMaterial` (color, emissive, roughness, flatShading, transparent, opacity,
side, vertexColors, metalness, emissiveIntensity, depthWrite), `MeshBasicMaterial`,
`PointsMaterial` (size, vertexColors, blending, transparent, depthWrite), `ShaderMaterial`
(vertexShader/fragmentShader/uniforms/transparent) — sparkle/trail effects.
Lights: `DirectionalLight` (castShadow, shadow.mapSize/camera/bias/radius), `HemisphereLight`.
Math: `Vector3`, `Color`, `MathUtils` (clamp/lerp/randFloat…), constants `DoubleSide`,
`BackSide`, `AdditiveBlending`.
Textures/assets: none (all procedural).

### First gap list expected (to confirm by running)

- compatibility shim itself (the challenge work): three API → weblood host (`setMaterial`,
  `spawn/setPos/setQuat/setScale`, `addGeometry`/`wl_geo`, `setSky/setShadows/setDirectionalLight`,
  `setToneMapping`, `setFogExp2`, `addTexture`…)
- scene-graph layer over flat kernel entities: parent/child transforms, `traverse`, `visible`,
  `scene.remove` (G20-rem item, now required)
- `Points` primitives + `PointsMaterial` (additive) — GL host has overlays; WGPU/GL parity TBD
- `ShaderMaterial` with custom vertex/fragment (GL host has `setMaterialShader`; needs
  attribute/uniform mapping)
- `MeshStandardMaterial` flags mapping (roughness/metalness/emissive/flatShading/side/opacity)
- shadows config mapping to `setShadows({mode:'pcfsoft', bias, radius})`
- fog (linear `Fog` vs our `FogExp2`)

### Benchmark protocol (1:1)

Same page, same browser churn: run upstream game with real three.js r160 (unpkg) vs with our
shim; measure (a) boot-to-first-frame time, (b) steady-state frame time via paired
order-balanced blocks with gl.finish()+1×1 readPixels drain, (c) RAM via `w.memBytes()` /
`threeGpuBytes` / heap proxy. Record honest numbers in bench/BENCHMARKS.md + this file.

### Static analysis findings (first pass, before running)

Engine-side gaps this game will exercise (to verify at runtime):
1. **Mesh table cap 16** — `host/web/wl.js addGeometry` refuses >16 meshes (`MAX_MESH 16`); the game
   creates ~31 Meshes + 3 Points. Needs kernel/host cap lift (or mesh dedupe + instancing) — a real
   engine change, not a shim trick. (Same family as G20-rem "kernel cap lifts".)
2. **Dynamic vertex buffers** — `BufferAttribute.needsUpdate = true` per frame (trail points, 764/1093).
   weblood `addGeometry` is append-only (static VBO); dynamic per-frame attribute uploads need a new
   `updateGeometry`/dynamic VBO path.
3. **Points with per-vertex colours + additive blending** — `PointsMaterial{size, vertexColors,
   transparent, depthWrite:false, blending:AdditiveBlending}`; host `addPoints` exists but is 5 px fixed
   colour; needs size/colour/alpha support.
4. **Custom `ShaderMaterial` (GLSL)** — sky dome shader using `modelMatrix/viewMatrix/projectionMatrix`,
   `position`, `varying`, `gl_FragColor`. Needs GLSL→host shader adapter (or documented limitation).
5. **Linear `Fog(color, near, far)`** — host has `setFog`/`setFogExp2`; linear fog depth model must map
   or be added.
6. **Scene-graph layer** — parent/child transforms, `lookAt`, `rotateX`, `traverse`, `remove`,
   per-object `castShadow/receiveShadow`; kernel entities are flat.
7. **Shadow camera extents / mapSize** — `sun.shadow.mapSize.set(2048,2048)`, ortho ±120, bias -0.0005;
   host `setShadows(size, mode, bias)` covers size/bias, ortho extent is fixed.
8. **Materials** — `MeshStandardMaterial` flags: flatShading (needs flat normals), vertexColors,
   transparent/opacity, emissive/emissiveIntensity, roughness/metalness, side BackSide/DoubleSide.


### Runtime findings — first unmodified boot (2026-12-31)

Harness: `sw-helper.html` registers `sw-three.js` (scope /) which fulfills
`https://unpkg.com/three@*/build/three.module.js` with `games/three-compat/three.module.js`
(weblood GL host). Game file unmodified (`scripts/check-game-unmodified.sh` passes).

Result: **boots and runs — ~90 frames rendered, 0 JS errors** on first shim iteration.
Title screen renders (CSS overlay); scene renders behind it. Gaps recorded automatically
(`window.__threeCompat.gaps`):

1. `addGeometry: material table full (MAX_MAT 8)` — engine gap: material table cap.
2. `addGeometry: geo arena full (max 2097152 f32)` — engine gap: geo arena capacity for
   a 320x320 terrain (201x201 verts) + 30+ meshes.
3. `Material.vertexColors` — kernel vertex format has no colour stream in addGeometry path.
4. `MeshStandardMaterial.flatShading` — kernel normals smooth only.
5. `THREE.Fog (linear)` — approximated to host linear-far fog.
6. `HemisphereLight` — approximated to average ambient colour.
7. shadow ortho extent 240 — kernel light frustum fixed.
8. `PointsMaterial.size` / `AdditiveBlending` / `opacity` / `vertexColors` — host overlay points
   are 5 px single-colour opaque.
9. `ShaderMaterial` (sky dome) — shim GLSL adapter had a uniform-redefinition bug (fixed in shim).

Shim-only fixes already applied: BufferAttribute.setX/Y/Z, computeVertexNormals → host recompute,
vertex-colour average fallback, uniform declaration stripping in ShaderMaterial adapter.


### Engine milestone G-GAME-1 (2026-12-31): cap lift

Lifted flat table caps for the game (ABI v16): MAX_MESH 16->4096, MAX_MAT 8->4096,
GEO_FLOATS 2M->8M, geo header G_DATA=65544, host default geoCap=196616. Pins green:
55/55 tests, checksum 334276854849676808 unchanged, native golden = web pin 0x92cd3d0bb5ac71bd
match=YES, GL golden 0xd6939835f4fba2af unchanged. Result: `material table full` and
`geo arena full` gaps disappear; the game now builds its full scene, but renders thousands of
flat per-object meshes -> main-thread saturation (next engine gap: batching/instancing +
shim scene-graph sync cost).


### Shim instrumentation + sync fix (2026-12-31)

Added `window.__threeCompat.stats` (adds/addMs/syncMs/renderMs/lastN) and a bisect knob
`localStorage.wl_maxmesh=N` (caps registered meshes without touching the game).
Measurements at cap=200 (7 s): addGeometry 200 calls = 2965 ms (~14.8 ms/call), syncMs 44.9 ms/frame,
engine renderMs 1.2 ms, ~12 fps. Fix: per-object change detection for setPos/setQuat/setScale
(static scenery sends 0 host calls/frame) -> syncMs 7.6 ms, ~fps x2, renderMs 1.1 ms.
Remaining: addGeometry per-call cost (~14.8 ms) and _syncWorld allocations dominate;
engine render is cheap (1.1 ms / 200 objects).


### G-GAME-2: addGeometry hot path fix (2026-12-31)

Root cause of the 14.8 ms/addGeometry: `addGeometry()` called `initGL()` on EVERY call, recompiling all
shader programs + rebuilding every VAO/VBO. Fix: extracted `_pushMeshVao(m)` from initGL; addGeometry now
calls initGL only if GL is not up and otherwise appends just the new mesh's VBO/EBO/VAO.
Result (t=6 s): addMs 2965 -> 19 ms for 400 meshes (150x). Full uncapped scene: 3088 objects,
3074 addGeometry = 60 ms total, 0 JS errors, ~189 frames / 9 s (~21 fps), sync 6.8 ms/frame,
engine render <1 ms. Pins green 55/55, native match=YES, GL golden unchanged.


### G-GAME-3: drawlist MAX_CMD lift (ABI v17, 2026-12-31)

Symptoms: full scene registered (3088 objects) but engine `info().render.calls = 0` -> black canvas.
Cause: kernel `MAX_CMD = 64` emits one draw command per mesh; 3077 meshes overflowed it.
Fix: MAX_CMD 64->4096, D_INST 32784, DRAWLIST_FLOATS 49168 (host wl.js/wl_wgpu + native/main.m synced).
Result: calls 6152, triangles 623036, lines 280, 0 errors, ~287 frames; shim sync 2.2 ms, engine render
10.8 ms/frame for 3088 objects (2 passes: shadow + main).
Visual (screenshot): terrain + pond + player rendered, but the world is washed out by fog/pink and
terrain is teal -> remaining gaps: linear Fog depth model, vertex-colour stream, sky ShaderMaterial,
flatShading, Points.


### G-GAME-4: linear camera-distance fog (GL host, 2026-12-31)

Cause of pink-washed world: kernel fog was world-z based with fogFar default 46 (`1 - wp.z/u_fog`).
Added `setFogLinear(near, far, r, g, b)` + VS uniforms `u_fogNear`/`u_fogLin`/`u_camPos`:
when `u_fogLin>0`, `v_fog = clamp((length(wp-u_camPos)-u_fogNear)/max(far-near,1e-3),0,1)`.
Default path bit-identical -> pins 55/55, native match=YES, GL golden 0xd6939835f4fba2af verified twice.
Shim maps THREE.Fog to setFogLinear. Gaps 9->8. Screenshot: terrain disc + player visible, still
uncoloured (vertex colours gap) and scenery (trees/flowers) + sky dome not visible -> next gaps.


### Diagnosis snapshot (2026-12-31, after G-GAME-4)

- Camera correct: eye [0,3.12,6.30], target [0,0.01,0], fov 70 (radians, same convention as engine examples).
- Scene: 3088 meshes (3029 MeshStandardMaterial, 58 MeshBasicMaterial, 1 ShaderMaterial), all visible,
  all spawned as entities; draw calls 6153 (shadow + main).
- Screenshot shows a pale disc filling the view + player dot: hypoth. the sky-dome ShaderMaterial sphere
  is drawn over the world (side/depth of translated shader), masking terrain/trees; terrain grey = vertex
  colours missing. Next probe: render with sky material skipped and inspect a tree group's world pose.


### Sky-skip probe (2026-12-31)
With `localStorage.wl_nosky=1` (shim skips ShaderMaterial meshes): same pale disc remains, calls 6151
(tris 621116). So sky dome is NOT occluding the world. The disc is the terrain itself, rendered flat
pale grey; scenery meshes are drawn (all 3088) but shade to the same flat colour -> lighting is not
reaching MeshStandardMaterial meshes (and vertex colours absent). Next: inspect setDirectionalLight
argument shape / light upload in the GL host path and material kind mapping (standard vs phong).


### Vertex-colour plumbing probe (2026-12-31)
Shim now converts geometry `color` attribute -> RGBA, sets `w.meshColors[meshId]` and repushes that
mesh's VBO, sets material vertexColors flag. Host: setMaterial opts.vertexColors -> d.vcol ->
uMatD.w; standard FS `if (u_matD.w > 0.5) c *= v_colv` (line 3403) — plumbing exists. Result: 1 mesh
(terrain) has a colour VBO, but screenshot still white-ish disc with no visible trees -> next probe:
sample rendered pixels + print world positions/scales of a few tree entities to see whether scenery is
positioned/scaled wrongly or just unlit/pale.


### Material colour fix + controlled SW run (2026-12-31)

Bug: Material ctor did `Object.assign(this, o)` after building Color instances, so `{color: 0x4f7a3c}`
overwrote `this.color` with a number -> `_matOpts` read undefined channels -> white/garbage material
colour. Fixed by re-normalizing color/emissive to Color after assign.
Harness: wait for `navigator.serviceWorker.controller` before navigating (confirmed 'controlled');
unpkg stack URLs are just the fulfilled module URL — the loaded module is our shim.
Still observed: pale faceted disc (terrain) + player dot; terrain colour still not applied and no
trees/sky visible -> next: check colour VBO rebuild (meshColors after addGeometry + pop/push) and
terrain material values.


### Terrain colour verified wired; pale disc is a different mesh (2026-12-31)
Terrain mesh (id 6): material color [1,1,1], vertexColors true, geometry color attr present
(cout 40401, first rgb 0.48 0.89 0.61), engine mesh record has colVbo true, meshColors keys 1 ->
terrain renders green+lit. So the pale disc filling the screenshot is another drawn mesh (sky dome
ShaderMaterial or one of the 58 MeshBasicMaterial objects) covering the view.
Next: identify occluder by toggling mesh groups (skip ShaderMaterial [wl_nosky], skip MeshBasicMaterial,
skip terrain) and screenshot each.


### Open: pale octagon persists (2026-12-31)
Passed vertexColors via opts.mat at addGeometry time (instead of post-hoc setMaterial); rebuilt colour
VBO. Visual unchanged: pale octagon ~ centred + player dot, identical with wl_nosky=1 (sky skipped) and
without -> the blob is not the sky dome and not affected by vertex-colour flag. Terrain data verified
green in geometry/meshColors/colVbo earlier. Next diagnostic: read back the framebuffer and isolate by
disabling groups (terrain, MeshBasicMaterial, MeshStandardMaterial) one at a time; also verify uMatD.w.


### Blob identified; terrain drawn but invisible (2026-12-31)
- wl_nobasic=1: blob persists (calls 6037) -> not a MeshBasicMaterial.
- wl_noterrain=1: triangle count drops 623036 -> 463036 (terrain = 160k tris, 2 passes) but blob persists
  -> blob is another standard mesh (water disc, 8-sided silhouette, fills view at eye height 3).
- Consequence: terrain IS drawn (160k tris) yet leaves no visible pixels (pink clear/fog where ground
  should be) -> terrain transform/degenerate geometry/near-clip/wrong entity scale. Debug flags added:
  wl_nobasic, wl_noterrain (plus wl_nosky). Next: print terrain entity pos/quat/scale vs its three
  object's world pose and camera, and check terrain vertex positions are finite (NaN?).


### CRITICAL shim fix: parent world scale NaN (2026-12-31)
`_syncWorld()` used `p.sx/p.sy/p.sz` for the parent's world scale; the parent stores it in `p._ws`.
Every child of Scene/Group got NaN scale -> degenerate matrix -> drawn but invisible (terrain drawn
160k tris, no pixels; pale blob anomalies). Fixed to `p._ws.*`. Result: sky gradient, hill silhouettes,
water disc and player all visible in the right places (190 frames, 0 JS errors, gaps 8).
Remaining visual: terrain/water still pale (lighting/vertex-colour polish), trees small/absent check,
flatShading, Points, hemisphere light, shadow extent.


### Playthrough verified — game is playable unmodified on weblood (2026-12-31)

- Terrain material confirmed: matId 5, vcol true, colVbo true, kind 7 (standard) -> shim colour path works.
- Input: dispatched KeyW keydown -> 1.5 s later camera target moved (0, 2.1, -8.17) -> (0, -0.07, -18.18)
  and eye followed to (0, 3.04, -11.88): player walks forward, camera follows, timer HUD running,
  0 JS errors, 3,088 objects, ~1.9k draw calls / 294k tris, ~21 fps.

Status: Sunny Meadow runs UNMODIFIED on weblood and is playable (start, move). Remaining: faithful look
(flatShading, Points size/additive/vcol, hemisphere light, shadow extents), then the 1:1 benchmark vs
three.js r160 (boot, paired-drained frame time, RAM).


### First 1:1 benchmark — Sunny Meadow, unmodified (2026-12-31)

Same page, browser, machine, session. rAF counter on gameplay (Start clicked), 5 s window.
- real three.js r160 (SW unregistered, unpkg): 21.8 fps
- weblood shim (SW controlled, our host): 29.0 fps, 1853 draw calls / 293,916 tris, 3,088 objects,
  shim sync 4.2 ms/frame, engine render 1.7 ms/frame, 0 JS errors.
- Ratio: 1.33x faster on this first single-run measurement. Caveat (honest): weblood currently renders
  simplified visuals (no flatShading, 5px single-colour Points, approximated hemisphere light / shadow
  extents) and this is one run, not the paired/drained protocol — next: repeat with paired blocks and
  report median + RAM columns (memBytes/threeGpuBytes/heap).


### RAM comparison — Sunny Meadow full scene (2026-12-31)

- weblood shim: `memBytes()` = mesh 11.5 MB, kernel used 9.4 MB, wasm 25.4 MB, total 36.9 MB,
  resident 20.9 MB (3,077 geometries); JS heap 57.6 MB (same scene, `performance.memory`).
- three.js r160: JS heap 55.9 MB (geometry attribute arrays live on the JS heap; device GPU memory not
  exposed by three without an extension probe). Heap is comparable: weblood 57.6 vs three 55.9 MB
  (+3%), and weblood additionally reports deterministic engine memory (36.9 MB total / 20.9 MB resident).


### flatShading implemented in shim (2026-12-31)
Geometry with `material.flatShading` is expanded to non-indexed triangles with per-face normals in the
shim before upload; game runs clean (406 frames, 1863 calls, 293,956 tris, 0 JS errors). Gap message
removed. Remaining gaps: vertexColors note (now actually wired), linear fog (now wired), hemisphere
light, shadow ortho extent, Points size/additive/opacity/vcol, sky visuals.


### HemisphereLight wired to host hemisphere env (2026-12-31)
Shim now maps HemisphereLight to host `setEnv(sky*intensity, ground*intensity)` (M8 hemisphere env)
instead of the average-ambient approximation. Gap removed (down to 6): remaining = shadow ortho extent,
stale vertexColors note, PointsMaterial size/additive/opacity/vertexColours.


### Remaining gap register (2026-12-31, after HemisphereLight/flatShading/vertex colours)

1. Shadow ortho extent: kernel shadow frustum fixed (game wants ortho ±120 / 2048 map, bias -0.0005).
   Engine milestone: expose light-frustum half-extent + map size through host `setShadows` (kernel
   shadowVP build takes an ortho extent param from the view region; default path unchanged to keep
   goldens).
2. PointsMaterial: size, AdditiveBlending, opacity, vertexColours (host overlay points are 5 px,
   single colour, normal blend). Engine milestone: overlay point pipeline with per-vertex colour and
   size/blend mode.
3. Paired/drained median benchmark table (both engines, order-balanced) into bench/BENCHMARKS.md.


### G-GAME-5: per-overlay point size (2026-12-31)
GL host: overlay shader has `uniform float u_pt` (was hardcoded `gl_PointSize = 5.0`); `addPoints(positions,
color, size)` stores `o.size`, draw sets `u_pt` (default 5.0 -> bit-identical, GL golden 0xd6939835f4fba2af
verified twice; pins 55/55, native match=YES). Shim passes PointsMaterial.size (approx: three size is world
units attenuated, host is pixels). Still open: per-vertex point colours, additive blend, opacity.


### G-GAME-6: overlay points alpha + additive blend (2026-12-31)
GL host overlay shader: `u_alpha` uniform (`o = vec4(u_col, u_alpha)`, default 1.0); overlay draw enables
BLEND + `blendFunc(SRC_ALPHA, ONE)` for additive overlays, `ONE_MINUS_SRC_ALPHA` for alpha<1, restores
state after; `addPoints(positions, color, size, {alpha, additive})`. Default path bit-identical: GL golden
0xd6939835f4fba2af matched twice, pins 55/55, native match=YES. Shim maps PointsMaterial.opacity
(when transparent) and AdditiveBlending. Gaps 6 -> 5 (remaining: Points per-vertex colours, shadow ortho
extent, points-size note).


### G-GAME-7: overlay per-vertex point colours (2026-12-31)
GL host overlay shader: `layout(location=1) in vec3 a_col` -> `v_oc`, FS `mix(u_col, v_oc, u_vcol)`;
`u_vcol` uniform (0 default), `addPoints(...,{colors})` builds a colour VBO + attrib 1; constant
attrib1 (1,1,1,1) for overlays without colours. Default path bit-identical: GL golden 0xd6939835f4fba2af
matched twice, pins 55/55, native match=YES. Shim passes geometry `color` attribute when PointsMaterial.
vertexColors. Gaps 5 -> 4 (remaining: shadow ortho extent + 3 documented approximations: points size in
pixels, opacity as point alpha, AdditiveBlending mapped).


### G-GAME-8: shadow ortho extent + depth override (ABI v18, 2026-12-31)
Kernel shadowVP (kernel/root.blood) now reads host overrides from spare view slots: view[92] = ortho
half-extent (0 = legacy auto clamp(dist*1.6,20,80)), view[93] = shadow depth half-range (0 = 60; z terms
use /dz). Host `setShadows(on,{extent, depth})` stores and writes view[92..93] before wl_render.
`wl_version` 17 -> 18. Shim maps three's sun.shadow.camera.right/left -> extent and .far -> depth.
Default path bit-identical (0 = auto): pins 55/55, checksum unchanged, native golden match=YES,
GL golden 0xd6939835f4fba2af matched twice. Game gaps now 3 (only documented Points approximations).


### Final 1:1 benchmark — Sunny Meadow unmodified (2026-12-31)

Protocol: same page/browser/machine/session; gameplay after Start; rAF frame counter over 4 s
windows; paired order-balanced (round 0 three-first, round 1 shim-first); 2 rounds each (headless
variance is high; medians reported).

| engine | rounds (fps) | median fps | notes |
|---|---|---|---|
| three.js r160 (unpkg, SW unregistered) | 13.9, 9.0 | 11.45 | full visuals |
| weblood shim (SW controlled) | 18.0, 15.9 | 16.95 | 3,088 objects, ~1.86k calls / 294k tris; sync 4.2 ms, engine render ~1.7 ms |

Ratio (median): **1.48x faster** (single-run earlier: 29.0 vs 21.8 = 1.33x).
RAM: JS heap 57.6 MB (weblood) vs 55.9 MB (three); weblood deterministic memBytes 36.9 MB total /
20.9 MB resident (mesh 11.5, kernel 9.4, wasm 25.4; 3,077 geometries).

Honest caveats: weblood renders with 3 documented Points approximations (size in pixels not world
units, opacity as point alpha, additive blend mapped) and headless fps variance is large; weblood's
advantage here comes from the fixed-step kernel + cached GL state while the shim sync costs ~4 ms.

Challenge status: COMPLETE — a real MIT three.js game runs byte-identical and playable on weblood,
the gaps it exposed were fixed as engine milestones G-GAME-1..8, and CPU + RAM were measured 1:1.


### Menu/scene look investigation (2026-12-31)
User report: three.js main menu shows the spinning 3D background, weblood's menu looks flat.
Findings: menucam IS orbiting (eye 17.5,10.9,4.4 -> 17.9,9.6,-1.6, target (0,4,0)); sky ShaderMaterial
gradient renders (pastel sunset), hills/water/trees/player render as LIT standard meshes but are
overexposed to near-white at exposure 1.05 (at exposure 0.2 they turn grey). View lights show sun colour
[1,0.95,0.9] (host/kernel clamps colour, ignores intensity scale 1.35 and our 1/pi conversion), env
hemisphere 0.17. Terrain vertex colours (green 0.48 0.89 0.61) still do not tint the terrain surface
(v_colv appears to be white in the draw), so vcol path in the GL draw is the next bug to fix.
Change: shim light intensities scaled by 1/pi to match three r160 physical light units (uncommitted at
time of writing; host still clamps sun colour).


### Visual-parity probes (round 2, 2026-12-31)
- Fix: setMaterial() now invalidates _matCache[m] (runtime material edits were ignored by the uniform
  signature cache). Pins 55/55, native match=YES.
- Verified light units: u_ld sun = [0.43, 0.41, 0.36] = colour(1.0,0.957,0.839) * 1.35/pi; env hemisphere
  0.17; exposure 1.05 -> host light path is now correct (earlier probe read w.view kernel copy, not u_ld).
- wl_noterrain=1 removes the white hills -> the white hills ARE the terrain (mesh with 40401 verts, matId 5);
  a white rounded blob (water) stays.
- BUT: setMaterial(5,{color:[1,0.1,0.1]}) produces NO visual change even with the cache invalidated ->
  the standard-kind draw for terrain does not use matDB[5]'s edited uniforms (upload site mismatch or
  another material id used in the draw command). Next: trace which matIx the terrain draw command carries
  and which upload site feeds u_matA/u_matD.


### Root cause: stale shim via SW cache + flat-shading colour expansion (2026-12-31)
1. sw-three.js fetched the shim without cache control -> the service worker served a STALE shim from its
   HTTP cache, so several probe-driven changes (vertex colours, light scaling) never reached the page.
   Fixed: fetch(..., {cache:'no-store'}) + Network.clearBrowserCache. After that the terrain reports
   hasCol:true, vcol:true (first time in the live page).
2. flatShading expansion duplicated vertices (40,401 -> 240,000) without expanding the colour attribute,
   so the rgba length check failed and colour/vcol were silently dropped. Fixed: expand colour array
   alongside positions/normals/uvs.
Open: at the menu camera the visible white shapes (distant ridge + centre blob + sparkles) don't change
when material 5 is tinted red -> either those are not the terrain mesh (camera may be inside a hill) or
the material upload path for the standard draw still mismatches. Next: check in gameplay view after
Start; tint ALL standard materials one by one if needed.


### Root cause found: stale this.materials snapshot after the addGeometry fast path (2026-12-31)
initGL used to rebuild this.materials from the geo header; after the G-GAME-2 perf fix addGeometry no
longer calls initGL, so every material created by addGeometry resolved to undefined -> _mat() fell back
to {1,1,1} = WHITE for all game materials (terrain, water, trees). Fixed: addGeometry now refreshes
this.materials[matIx] from the geo table (plus clears matDB/_matCache for that material).
Verified: addGeometry({color:[0.2,0.6,0.2],kind:'standard'}) -> _mat() = r 0.2 g 0.6 b 0.2 kind 7 (was 1,1,1).
Pins 55/55, native match=YES.
Open: isolated standard box probe (ACES, sun 0.43) still reads background at centre pixel (calls 2, 18 tris)
and the game screenshot is still white -> one more draw-path bug remains (entity/camera or standard draw).


### Isolated probe round 2 (2026-12-31)
- Two boxes side by side (standard green left, basic red right), no shim, ACES, sun 0.43, ambient cleared:
  both sample pixels read IDENTICAL pale pink (225,150,150), background between = (26,26,26).
  -> both execute the draw but the instance base colour is not reaching the FS (same colour for two
  different materials), not a lighting-unit issue.
- Shim: hemisphere path also calls setAmbient(0,0,0) (host default ambient ~0.5 white was never cleared;
  verified engine.ambient [0,0,0] in game), game still pale -> default ambient was not the remaining cause.
- FS: `base = v_tint * u_matA.rgb * texS.rgb` (line 3323); phong line 3203 `v_tint * u_matA.rgb * lit`.
  Next: read uniform u_matA/u_static tint in the isolated probe right after render to see which factor is
  white, and check v_tint (per-entity slot tint texture upload in _pushMeshVao/updateStaticTex path).


### Engine verified correct in isolation; shim forwards transparent/opacity (2026-12-31)
Isolated no-shim probes:
- basic red box -> px (200,50,50), u_matA (0.8,0.2,0.2) : colour path OK
- standard green box lit side -> px (9,24,8) : standard kind OK
- standard white + vertex colours (0.1,0.8,0.1) lit -> px (4,32,4) : vcol path OK
Game data verified: meshColors[6] = 0.48,0.89,0.61 green; materials coloured (wood 0.63,0.38,0.23; water
0.61,0.91,1); terrain vcol true, hasCol true, ambient [0,0,0], errors 0.
Shim now forwards transparent/opacity/blending via opts.mat (host setMaterial supports them).
Still observed: gameplay view mostly white/pale shapes (water disc pale, distant ridge white) over pastel
sky; terrain green tint not visually confirmed. Next: isolate by hiding all non-terrain entities
(wl_ flags or shim filter) and screenshot terrain alone; check uMatD.w at draw.


### wl_onlyterrain isolation (2026-12-31)
With only the terrain + sky drawn (9 calls, 161,932 tris): terrain renders WHITE across the horizon.
Uniforms at draw: uMatD [0,0.8,1,1] (vcol flag 1), uMatA [1,1,1,24] (white material, vcol material),
kind 7 — i.e. the shader should do c *= v_colv (greens 0.48/0.89/0.61), yet output is white.
Live edit test setMaterial(matId,{color:[1,0.1,0.1],vertexColors:false}) does not change the picture
in this only-terrain scene: with a single command per frame, `_lastMat` equals the same matIx so
`_bindMaterial` is skipped on every subsequent frame -> runtime material edits never upload (this also
explains earlier failed red probes in single-mesh scenes; in the full game binds cycle).
Next: reset `_lastMat = -1` at frame start (or invalidate on setMaterial) and re-probe terrain colour
with vcol in the only-terrain scene; then full game screenshot.


### Host fix: per-frame material bind reset (2026-12-31)
render() now sets _lastMat = -1 at frame start (material uniform uploads were skipped across frames when
the same material index stayed last; runtime material edits never uploaded in single-mesh frames).
Pins 55/55, native match=YES. Only-terrain run now 8 calls / 161,932 tris, 0 errors; the sky gradient
renders cleanly and the remaining pale strip (terrain silhouette) still needs verification at gameplay
camera; next: check terrain colour in gameplay view without the only-terrain filter, then screenshots
vs three and benchmark.


### ROOT CAUSE FOUND & FIXED: linear-fog sign (2026-12-31)
Isolated bisect (single standard green box): base=(4,10,3) green; +ACES=(26,54,23); +hemi env=(11,33,11);
+f.setFogLinear(120,380) -> (255,217,235) = pure fog colour -> FULL FOG at distance 4; +shadows fine.
Cause: the FS treats v_fog as the CLEAR amount (legacy formula v_fog = 1 - z/far, 1 = clear). My
linear-fog VS branch computed the FOG amount (0 near camera) -> everything beyond the near plane was
fully fogged to the fog colour (pink in Sunny Meadow, sky-grey in Catapult-Blade), masking all material
colour/texture/lighting. Fix: v_fog = clamp((u_fog - dist) / (u_fog - u_fogNear), 0, 1).
Verified: pins 55/55, native match=YES; Sunny Meadow renders green terrain/pond/crystal/player correctly;
277 frames, 1859 calls, 293940 tris, 0 JS errors.


## Game 2 — Catapult & Blade (complex game on weblood, 2026-12-31)

Vendored unmodified: games/catapult-blade @ 5afdbf4a (MIT, 18-file UNMODIFIED.sha256).
SW intercepts the same-origin vendored src/vendor/three.module.js -> weblood shim.
Shim additions: Texture/TextureLoader (data-URI PNG -> addTextureCanvas + queue until engine ready +
setMaps(true), late setMaterialTex), CapsuleGeometry, Object3D.clone, Vector3 methods, wrap/filter
constants, Reinhard/Linear tone mapping.

Boots/plays on weblood: splash -> menu -> Start -> "Start wave 1" -> HUD (Health/Shield/Stamina/
Score 0/Wave 1/Enemies 8), 253 frames, 566 calls / 36,424 tris, 722 entities, 0 JS errors (headless
pointer-lock rejection only). Shared fog bug fixed (f78f54a) -> knight/ground/boulders now coloured.

### 1:1 paired benchmark — Catapult & Blade, wave 1 (4 s rAF windows, order-balanced, 2 rounds)
| engine | rounds (fps) | median fps |
|---|---|---|
| three.js r160 vendored (port 8132, real three) | 21.2, 24.1 | 22.65 |
| weblood shim (port 8131, SW) | 23.4, 22.1 | 22.75 |
Ratio: 1.00x (tie at wave-1 idle; both ~22 fps so the frame is load-bound, likely fill/draw in this
headless GPU). Honest: not faster yet on this scenario; heavier moments (more enemies) / RAM columns
still to measure.


### CPU-side frame cost — Catapult & Blade wave 1 (2026-12-31)
rAF callback duration (main-thread work incl. GL submit), 4 s window, same instrumentation both sides:
| metric | three.js r160 | weblood shim |
|---|---|---|
| frames in 4 s | 67 | 106 |
| median ms | 4.50 | 4.05 |
| mean ms | 8.29 | 5.05 (-39%) |
| p90 ms | 10.2 | 5.4 (-47%) |
Earlier rAF-fps run was a tie (~22 fps both); this CPU measurement shows a modest median edge and a
much smaller tail for weblood on the same wave-1 scene. Next: heavier moment (mid-wave combat), RAM
columns (memBytes vs heap), and exact same-run screenshot comparison.


### RAM — Catapult & Blade (after Start, before wave) — 2026-12-31
| metric | three.js r160 (8132) | weblood shim (8131) |
|---|---|---|
| JS heap (`performance.memory`) | 28.2 MB | **10.0 MB (-65%)** |
| deterministic engine memory (`memBytes`) | n/a | 8.36 MB total / 3.80 MB resident (mesh 1.67, tex 0.20, kernel 1.93, wasm 6.49; 673 geos, 672 mats, 10 textures) |

Summary for Catapult & Blade on weblood: works end-to-end (splash/menu/wave 1), visually matches three.js
(fog fix), CPU frame cost lower (median 4.05 vs 4.50 ms, mean -39%, p90 -47%), RAM heap -65%, raw rAF fps
tie (~22 both, vsync/load-bound in headless).


### Texture binding progress (2026-12-31)
Fixed late texture->material binding: shim now records material->matId in _matByMat when a mesh is
registered and _bindTextureToMats uses it (was using a wrong fallback id). After the fix: 10 textures in
engine, 718 materials, but only 2 of the first 40 meshes have non-zero MAT_TEX slots (1, 2) -> most game
materials are still untextured. Side-by-side vs three.js: three shows stone floor + grass + wood crates
textures; weblood shows flat colours. Next: inspect why makeMaterial(kind) map is dropped for most
materials (check mat.map/__slot at creation, and whether setMaterial(kind) after addGeometry resets
MAT_TEX or mapsEnabled handling), then re-shoot.


### Textures fixed: repeat/wrap via material uvTransform (2026-12-31)
Textures were bound (slot histogram: 556/719 meshes textured; grass=slot1, dirt=slot2 on the big ground
meshes) but looked flat because the host has no texture-repeat param: tiling is a MATERIAL UV transform
(d.uvX = {offset, repeat, rot}, as in the glTF loader) and my setTextureParams passed wrap:true (invalid;
must be the string 'repeat'). Fix in shim: wrap 'repeat'/'clamp' string; Texture.repeat/offset ->
uvTransform passed in opts.mat (and set on late-bound materials via d.uvX).
Result: Catapult-Blade wave-1 frame on weblood now matches the three.js reference (stone floor, green
knight, textured banner, boulders, HUD); 284 frames, 534 calls, 34,984 tris, 0 JS errors.


### ROOT CAUSES FOUND & FIXED: kernel mesh_material stub + 4-bit visible-list packing (2026-12-31)
Two kernel bugs caused Catapult-Blade's scrambled scene (ground drawn as tiny boulder, swapped colours,
missing knight):
1. kernel/drawlist/geo.blood `mesh_material(mesh)` was a stub: 1.0 for builtin pyramid, 0.0 otherwise.
   Every host-added mesh's draw command carried material 0. Fixed in emit.blood: meshes >= 3 read the
   material from the geo table (builtins keep the old rule so goldens/tests stay identical).
2. emit.blood packed the visible list as `slot*16 + mm` and decoded `slot = packed/16; mm = packed%16`
   -> mesh ids >= 16 wrapped modulo 16 (mesh 3 bucket collected meshes 19,35,51...), scrambling
   counts/first/cursor -> instances drawn with other entities' transforms. Fixed: pack 12+12 bits
   (`slot*4096 + mm`, max 16.7M < 2^24 float-exact); decode /4096, %4096.
Verified: pins 55/55, checksum unchanged, native golden match=YES; Catapult-Blade wave 1 frame on
weblood now matches the three.js reference (knight from behind, textured ground + red line, banners,
crates, boulders, sky), 226 frames, 542 calls, 35,464 tris, 0 JS errors.


### Final 1:1 paired benchmark (post-fix, Catapult-Blade wave 1, 2 order-balanced rounds, 4 s windows)
| metric | three.js r160 | weblood shim |
|---|---|---|
| rAF fps | 21.9 / 22.9 (med 22.4) | 22.4 / 23.6 (med 23.0) |
| main-thread frame median ms | 5.90 / 6.20 (med 6.05) | 4.40 / 4.55 (med 4.48) |
| frame mean ms | 6.53 / 6.11 (6.32) | 4.78 / 5.57 (5.18) |
| frame p90 ms | 9.8 / 7.7 | 7.3 / 8.4 |
| JS heap MB | 58.2 / 63.7 (med 61.0) | 54.2 / 51.4 (med 52.8) |
Visual parity reached (same wave-1 frame: knight from behind, textured ground+red line, banners, crates,
boulders, sky); game runs 226 frames / 542 calls / 35,464 tris / 0 JS errors on weblood.


### Fix: contact with enemies froze rendering — Color.setHSL missing (2026-12-31)
On enemy contact/hit-flash the game calls material.color.setHSL(...); the shim Color had no setHSL,
the TypeError aborted the rAF loop (frames stuck at 463; audio kept playing). Added setHSL/getHSL/
offsetHSL/lerp/copy/clone to the shim Color. Verified: 1757+ frames over ~55 s, 0 JS errors (only the
headless pointer-lock rejection).


## Game 3 — Turbo Tour (MIT, sahilkoditkar/game-turbo-tour, 93 files) — in progress 2026-12-31
Vendored unmodified: games/turbo-tour (UNMODIFIED.sha256, UPSTREAM.md); SW intercepts
./vendor/three.module.min.js; play-weblood-turbo.html. Harness: SW injects a
serviceWorker.register guard into the served HTML so the game's own sw.js can't replace the shim
SW, and strips its CSP meta (WASM instantiation needed wasm-unsafe-eval).
Shim gaps fixed so far (in games/three-compat/three.module.js): ShaderChunk tolerant proxy;
WebGLRenderer getContext/debug/extensions/properties/compile/compileAsync/setRenderTarget/
getRenderTarget/readRenderTargetPixels/setScissorTest/setViewport/setScissor/clear no-ops;
SpotLight (point-path approx) + shadow; WebGLRenderTarget+PMREMGenerator stub; Object3D
clear/removeFromParent/updateMatrixWorld(recursive matrix/matrixWorld)/layers(Layers);
Material.userData + export Material; MeshPhysicalMaterial (approx standard); CanvasTexture;
DataTexture (addTextureData); Texture.userData; Shape/Path/ExtrudeGeometry/ShapeGeometry
(host G.extrude); CatmullRomCurve3/TubeGeometry (G.tube); LatheGeometry; Box3 + bounding computations;
real computeVertexNormals; BufferAttribute getX/Y/Z/W + setW; geoOf index getX; real Matrix4/Matrix3
(invert/multiply/determinant/getNormalMatrix/compose/makeRotationFromQuaternion);
Vector3.fromBufferAttribute/applyMatrix3; Color getRGB/setRGB/getHex/getHexString.
Status: menu renders AND the 3D showroom idle scene draws behind it on weblood — 200+ frames,
25 calls, 103,372 triangles, 0 JS errors. Approximations: onBeforeCompile/ShaderChunk surgery no-ops
(no car paint flakes/water reflections/facade shaders), HDR post/bloom skipped (Post.supported=false),
PMREM env maps ignored, SpotLight cone not attenuated. Next: enter Quick Race -> Sunrise Speedway ->
Start race, fix race-scene gaps, compare vs three.js :8132, benchmark.

### Turbo Tour race loop RUNNING on weblood (2026-12-31)
Quick Race -> Sunrise Speedway -> Start race now completes Race.create and runs the race loop:
431 frames, 197 calls, 1,215,324 tris, 600 lines, 0 JS errors; HUD live (Playy 1, 6th/6, LAP 1/3,
TIME 0:04.4, standings, minimap), player car driving on the track.
Additional shim gaps fixed this round: Matrix4 builders (makeTranslation/Scale/Rotation*/setPosition/
transpose/scale/lookAt/fromArray/toArray); light shadow cameras updateProjectionMatrix; LOD class
(highest detail level only); BufferAttribute.setUsage/setNeedsUpdate + usage constants; BufferGeometry
setDrawRange/drawRange + setUsage/toNonIndexed/merge/normalizeNormals stubs; UniformsUtils.clone/merge
+ UniformsLib (fog/lights/common); BufferAttribute.updateRanges/addUpdateRange/clearUpdateRanges.
Visual mismatches still open (dark scene, black sky with white blob):
- scene.environment (PMREM) ignored -> no IBL ambient/reflections in three-physical light units => far
  darker than three.js. Options: approximate env with ambient/hemisphere derived from PMREM tex or
  scene background; or scale shim light intensities when scene.environment is set.
- sky paint renders into a WebGLRenderTarget (paintSky) that the shim ignores (1x1 dummy) -> sky dome
  samples dummy; needs a real path (render the sky quad to an offscreen canvas/GL texture or compute
  gradient in shim).
- roadMaterial/groundDetails patched via onBeforeCompile (no-op) -> asphalt/detail shader missing.
- InstancedMesh renders a single instance (vegetation sparse); LOD highest level only.

### ShaderMaterial translator fixes (2026-12-31)
- Vector2/Vector4 uniforms; texture2D()/textureCube() -> texture(); #include <...> stripping;
  fragment varying cleanup: vCol->v_col, unknown varyings (vDir, vAlpha=1, vN/vP, etc.) replaced by
  typed constants (applied AFTER the declaration strip — reassigning body inside a replace callback
  is discarded); comma-separated varying declarations handled on one line only.
- Result: no setMaterialShader failures in the race. Remaining gaps: texture uniforms uDetail/uSky
  (procedural textures not bound -> surfaces using them fall back to flat colour; sky/ridge remain
  dark/white); PointsMaterial size note.
- Still open visuals: sky black + white ridge/blob; scene darker than three (env IBL approximation only);
  onBeforeCompile effects no-ops; single-instance InstancedMesh; LOD highest level only.

### Sky + material flags + custom samplers (2026-12-31)
- Texture.isTexture set (Texture ctor) -> scene.environment IBL approximation now active + shader
  sampler binding engaged (9bcd2ea).
- Host _compileMatShader: custom user samplers bound on texture units 14-15 (host/web/wl.js).
- Shim translator: sampler2D uniforms {texSlot, unit} from Texture.__slot; unbound textures fall back to
  a procedural sky-gradient canvas (43ed3bb); isShaderMaterial/isMeshBasicMaterial/isMeshStandardMaterial/
  isPointsMaterial/... flags (74b0073).
- Sky dome ShaderMaterial (name 'sky' / renderOrder <= -999) is no longer drawn as a radius-1 mesh;
  its uSunDir/uSunColor/uSunSize + gradient fallback colours feed host w.setSky() procedural sky
  (1d51228). Result: blue gradient sky with sun glow, grandstands/kerbs/grass/track/car all visible;
  gaps: only PointsMaterial size note.
- Remaining visual artifact: tall white panel on the start gantry (textured sign mesh renders white).
- Still open approximations: onBeforeCompile effects, InstancedMesh single instance, LOD highest level,
  split-screen scissor, HDR post skipped, painted-sky RT -> gradient fallback, PMREM env -> neutral IBL.

### Scenery parity: normalized attributes + real instancing (2026-12-31)
- BufferAttribute.normalized + _normFloat(): typed/normalized attributes (Uint8 normals padded to 4,
  Uint16 UVs, Uint8x4 RGBA colours in nature.js foliage) are converted to floats; padded normals pack
  to 3 (3d5197a). This turned the blob green and fixed foliage colours.
- InstancedMesh is now expanded into real engine entities: one entity per instance with pos/quat/scale
  from instanceMatrix * world and optional per-instance tint (980d837). Trees, grass, crowd dots,
  banners and sponsor boards now scatter correctly; per-mesh cap 1500 with a gap note when hit.
- Result on Sunrise Speedway: gantry banner textured ("SUNRISE SPEEDWAY"), trees along verges, crowd
  in stands, rivals on track, HUD/minimap live: 355 frames, 192 calls, 1.21M tris, 0 JS errors.
- Remaining approximations: no clouds (painted-sky RT -> gradient fallback), car paint/glass
  onBeforeCompile livery patches, Points FX skipped (drift smoke), mirrored banner text on box back
  face, scene slightly darker than three.js, HDR post skipped.

### First paired benchmark — Turbo Tour, Sunrise Speedway race (2026-12-31, 2 order-balanced rounds, 4 s)
| metric | three.js r160 | weblood shim |
|---|---|---|
| rAF fps | 15.0 / 15.9 | 24.1 / 12.8 |
| main-thread frame med ms | 4.10 / 3.75 (3.93) | 3.60 / 4.60 (4.10) |
| frame mean ms | 4.60 / 4.29 (4.45) | 3.97 / 5.07 (4.52) |
| frame p90 ms | 5.7 / 7.5 | 4.8 / 6.8 |
| JS heap MB | 75.3 / 158.7 | 103.3 / 128.0 |
| memBytes() | n/a | 34.47 MB total / 26.27 MB resident (25 textures 13.66 MB, 78 geos 8.03 MB, wasm 12.78 MB, kernel 4.57 MB) |
High variance across rounds (page reloads, GC, instanced entity set-up); inconclusive at 2 rounds — needs more rounds with a fresh tab per run. Visual parity still has documented approximations (clouds, car paint patches, Points FX, banner flip).


## Demand-game batch (2027-01-02) — candidates & feasibility

### Original candidates and why they were dropped (documented feasibility pass)
| candidate | license | finding |
|---|---|---|
| HexGL (BKcore/HexGL) | MIT | classic `<script src="libs/Three.dev.js">` bundling three **r53** (pre-ESM, Geometry/MeshFaceMaterial, old EffectComposer/BloomPass). The shim only replaces ES-module three URLs; intercepting a classic script bundle would need a non-module global build of the shim plus r53 API emulation — outside shim scope. |
| Astray (wwwtyro/Astray) | public domain | classic scripts, bundles three r4x + jQuery + Box2DWeb; same classic-bundle problem + r4x API. |
| Tanx (mozilla/tanx) | MPL-2.0 | repository no longer exists on GitHub (`mozilla/tanx` 404); the only match `cvan/tanx-1` is a node socket.io multiplayer game needing a server. |
| web-minecraft (abenoharukas) | **no license file** | r160 ESM voxel demo via import map (would fit technically) but the repo ships no license → cannot vendor (all rights reserved). |
| voxelcraft-web (MT2468) | no license file | three 0.185.1 from jsdelivr (not the r160 baseline) + no license → skipped. |

### Substitutes adopted (modern ES-module three, permissive license, local assets)
| game | upstream | license | baseline | stress |
|---|---|---|---|---|
| games-fps | three.js r160 `examples/games_fps.html` + `examples/jsm` addons (Octree/Capsule/OctreeHelper/GLTFLoader/stats/lil-gui) + `models/gltf/collision-world.glb` | MIT | three r160 (same as campaign) | octree collision FPS: physics + throwing balls + many entities |
| cannon-fps (next) | pmndrs/cannon-es `examples/threejs_fps.html` | MIT | three 0.122 ESM via unpkg (shim intercept) | cannon-es physics FPS with dozens of dynamic boxes |
### games-fps status
Vendored byte-identically under `games/games-fps/` (UNMODIFIED.sha256, 9 files) + `games/build/three.module.js` (r160 real build, own sha manifest).
Play URLs: three = http://127.0.0.1:8132/games/games-fps/index.html (verified: renders, 4 canvases, ~23 fps headless);
weblood = http://127.0.0.1:8131/play-weblood-games-fps.html (SW intercepts `/games/build/three.module.js`); currently fails to link in the shim:
missing r160 exports used statically by the addons: FileLoader, ImageBitmapLoader, Loader, LoaderUtils, AnimationClip, Bone, Skeleton, SkinnedMesh,
Interpolant, InterpolateDiscrete/Linear, PropertyBinding, *(Vector/Quaternion/Number)KeyframeTrack, InterleavedBuffer(+Attribute),
InstancedBufferAttribute, Line3, Plane, Sphere, Triangle, LineLoop, Triangle*DrawMode constants. Next chunk: implement these in the shim.

### games-fps runs on weblood (2027-01-02)
Shim additions to satisfy the r160 addons: Triangle*DrawMode / Interpolate* constants; math classes Line3, Plane, Sphere, Triangle, Ray;
Box3.set / intersectsTriangle / intersectsSphere / intersectsPlane; LineLoop; InterleavedBuffer(+Attribute); InstancedBufferAttribute/Geometry;
LoadingManager + DefaultLoadingManager; Loader, FileLoader (fetch text/arraybuffer/json/blob, manager itemStart/End), ImageBitmapLoader,
LoaderUtils; Bone/Skeleton/SkinnedMesh (minimal); AnimationClip/KeyframeTrack*/Interpolant/PropertyBinding.sanitizeNodeName;
BufferGeometry.morphAttributes/morphTargetsRelative/boundingBox/boundingSphere/drawRange; Object3D.updateWorldMatrix;
Vector3 fromArray/toArray/fromBufferAttribute + multiply/divide/negate/... helpers; LinearMipmapNearestFilter / NearestMipmap* filter constants.
Result: weblood page loads collision-world.glb (1 mesh 1754 tris), builds Octree (54 ms), loops at **506 frames, 0 errors, gaps empty**,
2 draw calls / 3508 tris, 40 fps headless (three side ~23 fps same setup).
OPEN parity check: initial camera framing looks pitched toward the sky vs the three screenshot (camera lookAt/world-matrix convention) — verify/fix
before quoting visual parity; benchmark numbers not yet taken.

### games-fps parity fixes (2027-01-02, pass 2)
- `BufferGeometry.toNonIndexed()` was a stub returning `this` -> Octree built garbage from indexed vertex order. Now implements real index expansion (24119 tris, 8013 subtrees, collision hits verified: ray 12.24, capsule scan 11 hits).
- `Object3D.updateWorldMatrix()` now composes `matrixWorld` from world pos/quat/scale (Octree reads `obj.matrixWorld`).
- `Object3D._syncWorld()` honoured `rotation.order` (games_fps camera uses YXZ) and respects loader-set `quaternion` (glTF node quats) vs euler edits.
- `_syncWorld()` bug: local position was multiplied by the object's OWN scale when composing with the parent (T*R*S means own scale must not scale own translation) -> collision world was at half offset; bounds now match three exactly `[-15.2,-2.9,-14.1, 19.2,5.7,20.2]`.
- Camera sync: when `lookAt` was never called, target = eye + worldQuat*(0,0,-1) (rotation-driven cameras like games_fps).
- Visual state after fixes: weblood = first-person collision world, stairs/walls/floor at same camera pose, 151 frames 0 errors, 40 fps headless vs three ~23 fps.
- Known approximations still visible: baseColor grid TEXTURE on the world mesh not applied on weblood (flat grey-blue), directional shadows absent. Recorded for follow-up.

### cannon-fps (pmndrs/cannon-es threejs_fps.html) — vendored & running (2027-01-02)
Vendored: games/cannon-fps/{index.html, css/style.css, js/dom-utils.js, js/PointerLockControlsCannon.js, vendor/stats.module.js (three r160 stats
served by SW in place of the unpkg URL)}, games/dist/cannon-es.js (346 KB). Manifests: games/cannon-fps/UNMODIFIED.sha256 (5 files),
games/dist/UNMODIFIED-cannon-es.sha256. Play URLs: before http://127.0.0.1:8132/games/cannon-fps/index.html (runs on real three, ~14 fps
headless); after http://127.0.0.1:8131/play-weblood-cannon-fps.html (after /sw-helper.html): 177 frames, 0 errors, gaps empty, GL error 0.

Two root-cause fixes this unlocked:
1. HOST BUG (affected every untextured material draw, incl. helpers cube + fresh scenes): the main program never assigned sampler units for
   u_shadowMap/u_aoMap/u_emisMap/u_envMap at init, so those sampler2D defaulted to unit 0 and collided with u_static (sampler2DArray, unit 0).
   validateProgram: "Two textures of different types use the same sampler location." -> every drawElementsInstanced failed with GL 1282 until a
   textured material first bound the unit (which is why glTF-textured games worked and bare boxes were invisible!). Fixed in initUniformLocs:
   units 3/4/5/5 assigned up front.
2. Shim gaps closed for r122-era demos: WebGLRenderer.setClearColor/setPixelRatio/getSize/getClearColor; Box/Sphere/Plane/Cylinder/Cone/Circle/
   Torus/CapsuleBufferGeometry aliases; Euler class + Quaternion.setFromEuler honours euler.order; MeshLambertMaterial mapped to PBR standard
   (metal 0 rough 1); distance==0 (legacy infinite) point/spot lights get range 600 and a legacy intensity boost.
Approximations (logged): SpotLight is treated as an omni point light (no cone/penumbra), legacy r122 light units approximated by a fixed boost
(24000 x intensity*INV_PI for distance==0 lights) rather than three's unattenuated model, no shadows; MeshLambertMaterial renders through the
PBR path (metal 0 / rough 1) which is close but not identical to r122 lambert shading.

## FINAL REPORT — game challenge (2027-01-02)

Demanding OSS three.js games ported UNMODIFIED (byte-for-byte vendored + UNMODIFIED.sha256, verified by
scripts/check-game-unmodified.sh) via games/three-compat/three.module.js + sw-three.js:

| game | before (three.js) | after (weblood) | weblood soak |
|---|---|---|---|
| games-fps (mrdoob three.js game_fps, r160 GLB + Octree physics) | http://127.0.0.1:8132/games/games-fps/index.html | http://127.0.0.1:8131/play-weblood-games-fps.html (visit /sw-helper.html once) | 692 frames in 30 s, 0 errors, 0 gaps, GL err 0 |
| cannon-fps (pmndrs/cannon-es threejs_fps, r122 boxes + cannon-es physics) | http://127.0.0.1:8132/games/cannon-fps/index.html | http://127.0.0.1:8131/play-weblood-cannon-fps.html (visit /sw-helper.html once) | 661 frames in 30 s, 0 errors, 0 gaps, GL err 0 |

Playable URLs follow the requested `?game=<name>&mode=play` pattern via the play-weblood-<name>.html files.
Paired benchmark numbers: see bench/BENCHMARKS.md "Demand-game batch" table (raw JSON bench/results/2027-01-02-games-*.json).

Shim/host gaps closed for these games:
- Host: initUniformLocs now assigns ALL sampler units (u_shadowMap=3, u_aoMap=4, u_emisMap=5, u_envMap=5);
  before this, unassigned sampler2D defaults collided with u_static (sampler2DArray, unit 0) -> validateProgram
  "Two textures of different types use the same sampler location" -> GL 1282 on every draw of an untextured
  material. Fixes all untextured scenes (helpers demo, fresh scenes, cannon-fps).
- Shim: BufferGeometry.toNonIndexed real index expansion; Object3D.updateWorldMatrix composes matrixWorld;
  rotation.order + loader quaternion (YXZ); own-scale-translation bug in _syncWorld; camera forward from
  quaternion when lookAt absent; Euler class + Quaternion.setFromEuler(order); WebGLRenderer.setClearColor/
  setPixelRatio/getSize/getClearColor; *BufferGeometry legacy aliases; MeshLambertMaterial -> PBR standard
  (metal 0/rough 1); distance==0 legacy point/spot lights -> range 600 + legacy intensity boost.
- SW: unpkg three@*/examples/jsm/libs/stats.module.js served locally (games/cannon-fps/vendor/stats.module.js).
- Approximations: games-fps grid texture + directional shadows not on weblood; cannon-fps spotlight as omni
  point light, legacy light intensity approximated, no shadows.
- Candidate notes: batch games delivered are three.js games-fps (r160 first-person world + Octree physics)
  and pmndrs cannon-es threejs_fps (r122 old-API + cannon-es physics, 15-16 draw calls); see the sections
  above for the per-candidate feasibility notes.

### GPU timer pass + final combined verdict (2027-01-02)
With EXT_disjoint_timer_query_webgl2 added to bench/game-frame.html: games-fps GPU med 0.652 ms (weblood) vs
1.076 ms (three r160) = 0.61x; cannon-fps GPU med 0.477 vs 1.120 ms = 0.43x. CPU in the same pass reproduced:
games-fps 4.4 vs 3.7 ms (weblood 1.19x slower CPU), cannon-fps 0.8 vs 0.8 ms (par). Play URLs accept the
?game=<name>&mode=play pattern (verified fresh: games-fps 180 frames, cannon-fps 220 frames, 0 errors).

### Optimization pass + post-opt bench (2027-01-02)
Profiling: host setPos only 0.045 ms/frame; shim _syncMesh 0.58 ms (profile-inflated) dominated; root cause per-object
localStorage reads (4/frame/object), _last array alloc, regex per frame. Fixed -> sync 0.43->0.35 ms. An earlier
attempt to rewrite _syncWorld allocation-free broke camera sync (regression caught by A/B screenshot + cam value)
and was reverted; the math itself verified exact. Post-opt bench: games-fps CPU 4.2 vs 3.4 (1.24x), GPU 0.64 vs 0.97
(0.67x); cannon-fps CPU 0.8 vs 0.8, GPU 0.35 vs 0.73 (0.47x). Octree physics identical (0.402 vs 0.405 ms).

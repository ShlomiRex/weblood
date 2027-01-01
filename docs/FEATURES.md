# WEBlood — implemented features

Status: ABI **v15** (wl_version 15). Pins: blood test 55/55 · checksum `334276854849676808` ·
GL golden `0xd6939835f4fba2af` · WGPU/Metal golden `0x92cd3d0bb5ac71bd` (native `--golden-only` match=YES).
Missing/partial vs three.js r160: see [GAPS.md](GAPS.md). Goal & criteria: [GOAL.md](GOAL.md).

Contents (chronological feature log below): kernel & ABI · glTF loader · normal maps (4.3b) ·
animation >32 joints + blending + reject path (4.4b) · raycast + lines/points (M7) · post shader hook,
env lighting, KTX2 (M8) · WebGPU/Metal parity stages (M12) · Star Swarm game.


Each sub-phase: implement, then re-run the official-example suite (CPU + RAM check).

## 4.1 Render targets + post-processing — DONE
- Host: `addRenderTarget(w, h)` (RGBA8 colour texture + DEPTH_COMPONENT16
  renderbuffer, FBO completeness checked), `renderPost(rt, mode)` — renders the
  scene into the target (same kernel drawlist path, aspect switched to the RT),
  then blits it to the canvas through a fullscreen-triangle post pass:
  0 blit, 1 grayscale, 2 vignette, 3 invert, 4 box blur. The post pass
  invalidates the drawlist cache so the next scene frame re-establishes program
  state (the cached-replay path is untouched when no RT is used).
- Example: `examples/10-postprocessing/` (ported geometries scene, keys 0–4).
- Kernel untouched: no ABI change, checksum/goldens/tests unchanged.
- Perf check after 4.1: suite identical — CPU 1.97×–10× vs three.js,
  RAM 0.88 / 23.75 / 10.95 / 6.51 / 1.75 MB (no regression; the post pass only
  costs when used, ~1 extra draw + 1 texture sample per pixel).

## 4.2 Shadow maps — DONE
- Kernel: `wl_render` now stages a sun light-space ortho VP in the free view
  slots (view[76..91], column-major; basis from the sun dir, half-extent =
  clamp(camera distance * 1.6, 20, 80), centred on the camera target).
- Host: `setShadows(on, size=1024)` creates a DEPTH_COMPONENT24 texture + depth-
  only FBO, a depth program (reuses the per-command VAOs — same vertex/instance
  bindings, static texture for quat/scale), and the main pass samples the map
  with 2x2 PCF on the sun term (`u_shadowVp/u_shadowMap/u_shadowOn/u_shadowTexel`,
  bias 0.004, ambient kept at 50%). Shadow pass runs after the main draws in the
  fresh path (1-frame lag for the map); cached-replay frames skip it (static
  scene → shadow map stays valid). Off by default → default-path pixels, checksum,
  golden `0xd6939835f4fba2af` unchanged.
- Example: `examples/11-shadows/` — ported instancing scene + ground quad, sun
  shadow map 1024², key S toggles shadows, orbit camera.
- Perf check after 4.2: suite unchanged (shadows off by default): CPU 2.0×–7.5×,
  RAM 0.88 / 23.75 / 10.95 / 6.51 / 1.75 MB. With shadows on: +1 depth pass over
  the same commands (1024² depth, one extra draw per mesh command).

## 4.3 PBR-ish materials
- Normal / metalRough / AO / emissive maps + tone mapping; decode all maps
  again for docs that use them (RAM grows then, offset by 4.1/4.2 wins).

## 4.4 Animation for character games — 4.4a GLB DONE; 4.4b caps raised (blending/error path next)
- 4.4a: host `loadGlb(url)` parses the binary glTF 2.0 container (magic
  0x46546C67, JSON + BIN chunks), decodes bufferView-embedded images, and feeds
  the existing `loadGltfData` path (BIN must be passed as a Uint8Array — it
  reads `.length`; an ArrayBuffer gave NaN and trapped the wasm allocator).
  Example `examples/13-glb/` loads `examples/06-geometries/model.glb`
  (packed JSON+BIN from the baked assets). Suite unchanged (est: anim/skin
  docs get +16384 f32 geo slack; non-animated docs unchanged).
- 4.4b-part1 (ABI v13) DONE: MAX_BONES 32→64 (palette 512→1024 f32, STATE_FLOATS
  148256→148768), ANIM_MAX_NODES 32→64, ANIM_MAX_TRACKS 16→48, ANIM_MAX_KEYS
  128→512 (ANIM_FLOATS 1600→4544), GLSL `u_bones[64]`, native palette upload
  4096 B. Checksum re-pinned 9040862241124165128 → 14048567845041923592
  (native == wasm ✓ — the earlier v12 divergence was specific to the ENT_CAP /
  pool change, not state-size growth in general). GL golden unchanged
  0xd6939835f4fba2af, native golden match=YES 0x57c67b4fd2a0fbf, replay OK,
  55/55, suite unchanged (CPU 2.0×–9.33×, RAM 0.88/23.75/10.95/6.51/1.75 MB).
- 4.4b-part2 DONE: loader-reject error path in `loadGltfData` — the retry loop
  now records a wasm trap (`trap`) and wraps `_growGeo` in try/catch; if the doc
  still can't load it frees its buffers and throws
  `Error('glTF rejected by kernel loader (...)', code='EWL_REJECTED')`
  instead of letting the grow retry trap escape.  Suite unchanged (host-only).
  Finding: with ABI v13 caps, r160 Flamingo.glb loads WITHOUT trapping — but
  as static: `geo[4..7]` = dur 0, skin joints 0, nodes 1, tracks 0 (anim block
  base exists, empty).  So the remaining 4.4b work is the kernel loader's
  skin/animation path for docs like Flamingo (skins[] + animation channels not
  being consumed) and animation blending — not a caps problem.
- 4.4b-part3 DONE (kernel): `load_skin_anim` still hardcoded 32 nodes in three
  places (parent table size, children guard, channel target guard) despite
  ANIM_MAX_NODES = 64 — raised to ANIM_MAX_NODES (`parent: [u64; 64]`).
  55/55, checksum unchanged 14048567845041923592, replay OK, native golden
  match=YES, GL golden 0xd6939835f4fba2af, suite unchanged (CPU 2.15×–9.67×,
  RAM 0.88/23.75/10.95/6.51/1.75 MB).
- Finding: r160 Flamingo.glb is NOT skinned — its JSON has 0 skins, 1 node,
  attributes POSITION/COLOR_0/TEXCOORD_0, 1 animation with 1 channel targeting
  weights = **morph targets**. The loader is correct to load it static; morph
  targets are a missing feature bucket (recorded under M8/M10 in GOAL.md).
- 4.4b-part4 DONE (ABI v14): 2-clip animation blending. The geo anim block now
  holds clip A at `ab` and clip B at `ab + ANIM_FLOATS` (ANIM_HDR = 4544: 8-float
  per-clip header [tracks, dur]; clip B absent marker = -1 tracks; ANIM_FLOATS
  4552). The loader parses `animations[0]` → A and `animations[1]` → B (clip B
  shares the base node table; IBM stays in A). The animator reads the track
  count from the per-clip header and blends the two clips' world matrices by
  `state[H_ANIM_W]` (0..1, state header slot 26, default 0 = clip A only —
  single-clip golden/checksum unaffected). Animator unit test updated to write
  the per-clip header. 55/55, checksum 14048567845041923592, replay OK, native
  golden match=YES, GL golden 0xd6939835f4fba2af, skinned example 05 deforms
  (j1 palette moved), suite unchanged (CPU 2.18×–7.5×, RAM 0.88/23.75/10.95/
  6.51/1.75 MB).
- 4.4b-remaining: 2-clip demo asset + point-weight/normalize blend (matrix lerp
  now; matrix blend is approximate for large angle differences — replace with
  TRS slerp when a real 2-clip character asset lands).
  NOTE: r160 Flamingo.glb (skinned, multi-clip) is rejected by the current
  kernel loader and the failure surfaces as the grow-retry trapping in
  `_growGeo` — fix that error path (distinguish 'doc rejected' from 'region too
  small') before/with 4.4b. Growing STATE_FLOATS (>32-joint palette) must be
  checked for the native-vs-wasm checksum divergence seen at v12.

## 4.5 Misc
- Lines / points / sprites, raycast picking.


### 4.4b-5 (ABI v15) — anim caps 96/96/96/2048, shader stays u_bones[64]
Caps raised for character docs (Xbot.glb: 70 nodes / 67 joints / 7 clips /
201 channels / 56 keys). Kernel caps OK; `u_bones[96]` in the GLSL triggered a
wasm-unreachable trap in later scenarios (reproduced then bisected out: with
`u_bones[64]` + clamped 64-bone palette upload the suite is 10/10 no trap).
Xbot: skin 67 joints, nodes 70, tracks 36, dur 1.83 s — animates correctly (the
earlier 'tracks 0' was a bench probe reading a missing host ABI constant).
Open: skinned/anim fresh-path perf (CPU 0.27x vs three on Xbot) — cache the
emit when only bones change, upload only used bones, and prune the animator's
per-frame work (70 nodes x 36 tracks x 2 clips).


### 4.4b-6 — animator rewrite (single-pass sampling)
`wl.anim.evaluate` rewritten: base TRS -> `sample_clip` samples each track ONCE
per clip into local TRS arrays -> TRS blend (nlerp quats, lerp T/S) -> world
matrices by parent chain -> IBM -> palette. Removes the O(nodes x tracks) linear
scan and per-chain-node track lookups. Xbot: weblood 0.1475 -> 0.0955 ms/frame
(-35%), still FAIL 0.46x vs three 0.0438 ms. Skinned example 05 verified;
55/55; checksum 334276854849676808; replay OK; native golden match=YES; kernel
62.2 KB. Remaining animator cost: per-joint chain matrix building
(T*R*S mat4 muls per ancestor per joint, ~50 joints x 3-4 ancestors) — next:
cache local matrices per node once, and reuse culled joints only.


### 4.4b-7 — animator: per-node local matrices + memoised world matrices
`evaluate` now builds each node's local T*R*S matrix once (into a stack array)
and computes world matrices by parent chain with a done-memo, instead of
rebuilding chain matrices per joint. Xbot: 0.0955 -> 0.0762 ms/frame (0.59x vs
three 0.045 ms; spread 0.99/0.11 = tight). Remaining cost is per-access bounds
checks over the stack arrays plus the two-clip sampling; next ideas: skip stack
zero-inits, pack TRS into one array, early-out clip B when wb == 0 (already),
reduce per-node bounds-checked indexing by processing slices in order.
Kernel 62.8 KB (gate 64 KB). 55/55, checksum 334276854849676808, native golden
match=YES, skinned example verified.


### 4.5b (M7b) — line + point primitives (host overlay path)
`addLines(positions, color)` / `addPoints(positions, color)` create a VAO+VBO with
world-space xyz triplets; `_drawOverlays()` (called at the end of `render()`,
both fresh and replay paths) draws them with a small unlit program (u_vp +
u_col, gl_PointSize 5) using gl.LINES / gl.POINTS, depth-tested against the
scene; restores the main program and forces material rebind (`_lastMat = -1`).
Demo: `examples/15-lines-points/` (20x20 grid lines, RGB axes, 600-point spiral,
rotating cube). GL golden unchanged. Limitation (documented): overlays are a
host-side list — not part of the kernel drawlist (no culling/instancing of line
meshes); kernel line-mesh support stays on the M7 backlog.


### 4.8a (M8, partial) — custom shader hook: setPostShader(fragSrc)
`setPostShader(fragSrc)` stores a user-supplied GLSL ES 3.00 fragment shader
(interface: in vec2 v_uv, out vec4 o, uniform sampler2D u_tex, uniform vec2
u_res) and drops the cached post program so `renderPost()` recompiles with it;
`setPostShader(null)` restores the built-in post shader. Default path (no
custom source) is byte-identical — no golden impact. Example 16-custom-post
exists (sepia/scanlines/vignette demo) but its visual result is UNVERIFIED:
the page renders dark (the lit builtin cube reads ~35 sum vs 29 clear in
direct render, i.e. the scene itself is much dimmer there than in example 15;
unresolved — suspects: setSun interaction or ambient handling in this page).
Hook compile/link/draw verified error-free via renderPost (pixels read back).
Remaining M8: main-pass material shader hook, env/IBL, KTX2, Draco, morphs.


### 4.8a follow-up — renderPost feedback-loop fix (host)
renderPost left rt.tex bound on texture unit 0 after the blit; the next scene
pass (into the same FBO) with an untextured material sampled rt.tex while it was
attached -> drawElementsInstanced raised GL_INVALID_OPERATION (1282) and the
scene silently vanished. Fixed: unbind TEXTURE_2D on unit 0 after the blit
(wl.js renderPost). Verified: GL error cleared, example 02 golden unchanged
0xd6939835f4fba2af. Still open: example 16 cube still not visible in the rt
pass (no GL error, rt readback = clear colour 29, default-framebuffer render of
the same frame draws fine with bright max 765) — next step: probe default vs rt
render of the identical frame (aspect/viewport/clear differences).


### 4.8a follow-up 2 — explicit viewport in render(); example 16 still blank
render() now sets gl.viewport explicitly: rt dimensions when renderPost set
this._rtTarget, otherwise canvas dimensions (renderPost no longer needs its own
viewport call before render; it still sets canvas viewport for the blit).
Golden 02 unchanged 0xd6939835f4fba2af. Example 16 STILL renders only the post
tint over clear: drawElementsInstanced is called (2 commands, main program
bound, u_vp uploads correctly, GL error 0) yet the rt readback stays at clear
colour 29 even at ambient 6. Default-framebuffer render in the same page was
observed bright once (fine 8px grid, max 765 at ambient 6) but not reproducibly.
Next: bisect with a minimal page (cube + addRenderTarget + renderPost only, no
orbit/no post shader) and compare against example 15 (plain render works).


### 4.8a follow-up 3 — minimal repro results (open bug: render after renderPost is blank)
Minimal page (builtin cube, 320x200, camera [0,0,9]):
- plain render x3: 81 bright pixels each (works)
- renderPost(rt,0) default FS: 81 bright on CANVAS and rt holds the cube — works
  on the first call; identical result with a custom FS (identity pass-through).
- AFTER any renderPost: every later render() — fresh or replay, to canvas or in
  renderPost — yields blank (clear colour 29), while drawElementsInstanced is
  still issued (2 cmds, main program bound), GL error 0, viewport [0,0,320,200],
  depth test on, depth range [0,1], colour/depth masks true, aspect 1.6,
  u_vp holds the right matrix. So the GL state looks correct and draws execute
  yet nothing rasterises. Suspect one of: VAO/texture bindings invalidated by
  the post pass (rt.tex was bound on unit 0; unbind added), or a uniform-cache
  interaction (`_uc` skips re-upload after aspect/value drift), or the shadow/
  overlay/program path. Next: diff gl state before/after renderPost (dump
  getParameter set + bound VAO/program/active texture), then bisect which
  renderPost step poisons it (comment out blit vs rt pass vs _invalidateDlist).
Applied while debugging: useProgram(this.prog)+_lastMat=-1 at end of renderPost
(kept; harmless). Golden 02 unchanged 0xd6939835f4fba2af. Example 16 remains WIP.


### 4.8a RESOLVED — root cause: unit 0 static-texture clobbering
The main VS samples the static entity texture (`u_static`: quat/scale/tint) on
texture unit 0 and the material texture on unit 1; units were assumed stable
across passes. renderPost bound rt.tex on TEXTURE0 (post sampler) and
addRenderTarget left rt.tex on TEXTURE2; the post-blit unbind left unit 0
empty, so the next scene draw sampled an unbound u_static -> tint 0 -> invisible
(even though draws, uniforms, VAO, viewport, program, GL error all looked
correct — the unit-0 texture content was the only difference, found by diffing
TEXTURE_BINDING_2D per unit before/after renderPost).
Fix: render-target texture uses dedicated unit 7 everywhere (addRenderTarget
creates on TEXTURE7 then unbinds + back to unit 0; renderPost blit binds rt.tex
on TEXTURE7, sampler uniform = 7, unbinds after blit and returns activeTexture
to 0; remove the unit-0 unbind; keep feedback-loop safety).
Verified: minimal repro plain/post1/post2/plainAfterPost all 81 bright pixels;
example 16-custom-post shows the cube through the user sepia/scanline/vignette
shader (screenshot); example 02 GL golden unchanged 0xd6939835f4fba2af.
M8 custom shader hook is now complete (post stage). Remaining M8: main-pass
material shader hook, env/IBL, KTX2, Draco, morph targets.


### 4.8b (M8, partial) — hemisphere environment lighting: setEnv(top, bottom)
Host `setEnv([r,g,b], [r,g,b])` enables a hemisphere ambient term
`u_envOn * mix(u_envBot, u_envTop, wn.y * 0.5 + 0.5)` added to the ambient in
both the VS lighting and the 4.3b per-pixel FS lighting; uniform-gated so the
default path (u_envOn = 0) is unchanged — GL golden 0xd6939835f4fba2af intact.
Uniform cache extended (envOn + both colors compared; cache-field update
behaves correctly on repeated setEnv). Probe: builtin cube at ambient 0.05,
plain render max pixel sum 369 -> setEnv([0.2,0.45,1],[0.9,0.5,0.2]) 707 ->
setEnv([1,0.2,0.2],[0.1,0.1,0.1]) 582 with the hue following the new colors,
GL error 0. Remaining M8: main-pass material shader hook, env map/IBL texture
sampling, KTX2, Draco, morph targets.


### 4.8c (M8, partial) — equirect environment map: setEnvMap(slot, intensity)
`setEnvMap(slot, intensity)` points texture unit 5 at an addTexture() slot and
adds `u_envMapOn * texture(u_envMap, envUV).rgb` to the ambient in both the VS
and 4.3b FS lighting, where envUV = equirect mapping of the world normal
(atan(z,x)/2pi+0.5, acos(clamp(y,-1,1))/pi). u_envMapOn defaults 0 (off) and
sampling an unbound texture yields black, so the default path is unchanged —
GL golden 0xd6939835f4fba2af. Uniform cache extended (envMapOn + slot).
Probe: cube at ambient 0.05, max pixel sum: off 369 -> setEnvMap(slot,1) 739
-> intensity 2 765 -> off 369 (exactly reversible), GL error 0.
Remaining M8: main-pass material shader hook, KTX2, Draco, morph targets.


### 4.8d (M8, partial) — KTX2 texture loading: addTextureKTX2(url)
Parses the KTX2 container (identifier check, vkFormat at 12, w/h at 20/24,
levelCount at 40, level-0 byteOffset u64 at 80) and uploads level 0 as
RGBA8 (vkFormat 37) or SRGB8_ALPHA8 (43) with mipmap generation; returns a
texture slot like addTexture() and accounts glMem.tex. Limitation (documented):
uncompressed RGBA8 only — no Basis Universal / UASTC transcode yet; supercompressed
or other vkFormats throw a clear error.
Test asset examples/06-geometries/ktx2_test.ktx2 (64x64 RGBA8 gradient, 16 488 B,
generated with struct.pack). Probe: addTextureKTX2 -> slot 1, glMem.tex +0.02 MB,
used as env map brightness 369 -> 653 with the texture's orange/teal tint,
GL error 0; example 02 golden 0xd6939835f4fba2af unchanged.
Remaining M8: main-pass material shader hook, Draco, morph targets, Basis transcode.


### M12 P1 (partial) — WebGPU + Metal ambient light
Both backends gained the ambient uniform (WGSL Globals.amb vec4, Metal Globals
float4 amb; 240->256 B globals; lit = amb + sun*N.L + point terms).
WebGPU golden verified at pin 0x57c67b4fd2a0fbf and reversible with
setAmbient(0.3,0.3,0.3) -> 0xd7b14341e1d2b7a8; native --golden-only match=YES
(0x57c67b4fd2a0fbf). See docs/GAPS.md §12.


### M12 P2 — WebGPU + Metal tone mapping + exposure
ACES approx + gamma 2.2 + exposure (matches the WebGL FS formula), off by
default; WGSL Globals.tone (272 B globals, group 0 visible to FRAGMENT, host
setToneMapping) and Metal Globals.tone (272 B, FS takes Globals at buffer 0).
WebGPU: off=pin 0x57c67b4fd2a0fbf, tone on exposure 1 -> 0xea088c8916398d98,
exposure 2 -> 0x30374cd1770d6813, off -> pin. Native --golden-only match=YES.


### M12 P3 base — per-pixel fragment lighting in WGSL + Metal
VS now only transforms (wpos/wn/tint/fog); FS computes ambient + sun + point
lights + sun spec from interpolated world pos/normal (same formula as the
WebGL 4.3b FS base path). WGSL: VOut extended; G read from FS (bgl0), M read
from FS (bgl1 binding 0 -> VERTEX|FRAGMENT; black render until fixed,
0x9c735bed0a722325). Metal: FS takes Globals@buffer(0) + MatU@buffer(1).
Re-pinned: webgpu = metal = 0x92cd3d0bb5ac71bd (bit-identical across backends);
native --golden-only match=YES; webgl2 pin unchanged 0xd6939835f4fba2af.
bench/wgpu.js pin updated. Normal-map sampling (derivative TBN) in FS still
open for both backends.


### M12 P6a — WebGPU + Metal hemisphere env lighting
Globals env/envBot (304 B globals); FS adds env.w * mix(envBot, env, wn.y*0.5+0.5)
to lit; WGSL setEnv(top,bottom); verified pin off -> 0x59b63771605e5b13 on ->
pin off; native --golden-only match=YES.


### Star Swarm game (games/star-swarm)
A non-trivial game (autopilot arena shooter: 200 dynamic-instance enemies chasing a
figure-8 strafing ship, 48 laser streaks via line overlays with per-frame
updateOverlay, 800 star points, collision + respawn + scoring, fixed 1/60 step)
implemented on both engines sharing core.js. Deterministic parity verified
(kills/score identical at frame 2120). Paired+drain: weblood 0.0150 ms vs three
0.0230 ms -> 1.53x; RAM 0.88 vs 6.85 MB. Files: games/star-swarm/{core,blood,
three-adapter}.js, index.html (playable ?engine=), bench.html (comparison).


## M12 — WebGPU + Metal parity stages (implemented; matrix in GAPS.md §12)

- **P1 ambient** — `Globals.amb` (WGSL) / `float4 amb` (Metal); `lit = amb + sun·N·L + points`.
  WGPU golden pin `0x57c67b4fd2a0fbf` at the time; native `--golden-only` match=YES.
- **P2 tone mapping + exposure** — ACES approx + gamma 2.2, off by default (`Globals.tone`: x on, y exposure);
  WGSL group-0 and group-1 bindings raised to `VERTEX|FRAGMENT` for FS access.
- **P3 base per-pixel FS lighting** — VS passes wpos/wn/uv/tint/fog; FS computes ambient+sun+points+spec.
  Re-pinned both backends to **`0x92cd3d0bb5ac71bd`** (bit-identical WGPU == Metal).
- **P6a hemisphere env** — `Globals env/envBot` (304 B globals); `setEnv(top,bottom)`; env off keeps the pin.
- Open stages: equirect env map (§12 `setEnvMap`), normal-map sampling in FS, emissive map, shadows,
  post/overlays/KTX2 in backends, skinning parity or waiver. Backlog: GAPS.md §13.


## G1 — Materials & shading (in progress, GL host)

- **Material DB + API** (`host/web/wl.js`): per-material record (`_mat(m)`, `material(m)`,
  `setMaterial(m, opts)`) with kind, colour, specPow/specInt, metalness, roughness,
  emissive+intensity, alphaTest, side, wireframe, polygonOffset, envIntensity,
  matcapIntensity, map slots (ao/emis/nrm/bump/alpha/matcap) + `mapsEnabled` gating.
  Defaults preserve the legacy Phong path bit-exactly (GL golden `0xd6939835f4fba2af` held).
- **Material models** (one uber-FS, `u_kind`): 0 phong (legacy), 1 basic (unlit),
  2 lambert (diffuse-only), 3 toon (4-step ramp + hard spec), 4 matcap (N.xy lookup),
  5 normal (N*0.5+0.5), 6 depth (gl_FragCoord.z), 7 standard (GGX metal/rough + env/ambient
  approx, view from u_camPos), 8 physical (aliases standard for now).
- **Per-material render state**: side (front/back/double via cull state), wireframe (LINES
  draw of the index buffer), polygonOffset, cached to avoid redundant GL calls.
- **Emissive colour** for all kinds (`emissive` + `emissiveIntensity`), emissive-map slot,
  **alphaTest** (+alphaMap slot) discard; new sampler units 8/9/10 (bump/alpha/matcap).
- Verified: golden pin unchanged; kinds probe shows distinct shading (phong/lambert/basic/
  toon/matcap/normal/depth/standard/physical), emissive 617->743->617 reversible,
  wireframe/front-side change pixels, GL error 0.
- Pending in G1: bump map math, displacement, vertex colours (COLOR_0 loader), per-material
  env/PMREM IBL, main-pass custom shader hook, glTF alphaMode/occlusion/emissive texture
  parsing, demo + bench scenario. WGPU/Metal parity debt recorded in GAPS §12.

- **G1 chunk 2 — bump + displacement**: FS `bumpNormal()` derivative bump (Mikkelsen: dFdx/dFdy height + screen-space normal, no tangents; `maps.bump` + `bumpScale`, applied in kind 0 via the FS lighting path and in all material kinds); VS displacement (`u_dispMap` unit 11, textureLod height × `dispScale` along world normal, default off — golden-safe). Probe: golden pin held; dispScale 6 deforms cube (pixels 81 -> 1123); bump forces FS lighting path as designed (617 -> 643). GAPS §2 bump/displacement rows ✅, §12 debt row updated.

- **G1 chunk 3 — per-material env/IBL approximation**: `maps.env` slot (unit 12) sampled equirect with roughness-based `textureLod` (LOD = rough*5, prefilter-lite) in the Standard/Physical kinds, added to scene env; governed by envIntensity. Probe: metallic cube no-env 0 -> rough 0.15 env 570 -> rough 0.9 env 175 -> off 0; golden pin held; GAPS §2 env row + §12 debt updated.

- **G1 chunk 4 — glTF material parsing**: loader now reads `alphaMode` (`MASK`+`alphaCutoff` -> alphaTest; `BLEND` recorded, blending deferred to G4), `emissiveFactor` (+ `KHR_materials_emissive_strength`), and syncs loaded material records (ao/emis/nrm map slots, metal/rough factors). Verified on a patched model.gltf (alphaTest 0.2, MASK, emis [1,0.25,0] x2, metal 1, rough 0.55); golden held. Note: the doc-materials/textures block only runs when `loadGltfData` is called with a truthy `jsonUrl` (real `loadGltf` path).

- **G1 chunk 5 — main-pass custom shader hook**: `setMaterialShader(m, { fragment | hook, uniforms })` compiles a per-material fragment program with the built-in VS (contract: varyings v_col/v_uv/v_wp/v_wn/v_tint/v_fog/v_shadow; core uniforms auto-uploaded from material record + view state; samplers on the fixed units; user uniforms float/vec2-4/mat3-4). `hook(fsSrc)` = onBeforeCompile-style patch of the built-in FS; `null` restores built-in. `_bindMaterial` now switches program per material and centralises texture/render-state binding. Verified: checker FS + u_sw 1.0 vs 0.2 (rgb [26,51,204] -> [5,10,41]), hook constant-red [255,0,0], restored exact base; golden pin held.

- **G1 chunk 6 — vertex colours (host-side COLOR_0)**: kernel vertex layout untouched (32 B); `loadGltfData` extracts COLOR_0 accessors (VEC3/VEC4, f32/u8/u16 normalized) from the bin, stores per-mesh colour arrays, builds a colour VBO at attribute location 7 (VS `a_col` -> `v_colv` varying), FS multiplies `c *= v_colv` under `u_matD.w`; loaded material auto-gets `vcol=true`, `setMaterial(m,{vertexColors})` toggles. Test asset examples/06-geometries/colortest.{gltf,bin} (RGB triangle). Probe: red/green/blue gradient pixels present (258/289/288), vertexColors:false -> none, back -> restored; golden pin held.

- **G1 chunk 7 — Physical subset + MR maps + distance + demo**: kind 8 `physical` clearcoat (secondary GGX lobe, F0 0.04) + clearcoatRoughness + sheen (fresnel-ish); `maps.mr` metallicRoughness map (G=roughness, B=metalness, unit 13) with loader `metallicRoughnessTexture` parsing; kind 9 `distance`; `setMaterial` opts clearcoat/clearcoatRoughness/sheen. Demo `examples/17-materials/` cycles 17 material configurations on a cube (all kinds, maps, env, wireframe/side/polygonOffset, custom hook). Verify: golden P; probes: clearcoat 144 vs std 150, mrMap 90 vs stdMetal 90 (base), distance 126. **G1 COMPLETE (materials & shading).**


## G2 — Textures & images

- **G2 chunk 1 — sampler controls**: `addTexture(url,{wrap,filter,aniso})`, `setTextureParams(slot,opts)` (clamp/repeat/mirror — per-axis via array; nearest/linear/nearestMipmap/linearMipmap/trilinear; EXT_texture_filter_anisotropic clamped to device max), `texInfo[]` per-slot record; glTF `samplers[]` parsed for image textures (wrapS/wrapT/minFilter, glTF default REPEAT + LINEAR_MIPMAP_LINEAR). Probe: REPEAT/NEAREST/aniso 4 applied, setTextureParams mirror/clamp + trilinear applied, golden held. GAPS §4 wrap/mipmap/anisotropy rows ✅, §12 debt row.
- **G2 chunk 2 — data/canvas/video textures**: `addTextureData(w,h,rgba,opts)` (8x8 red/blue checker rendered on cube), `addTextureCanvas(el,opts)` (green canvas 289 px), `addTextureVideo(el,opts)` + `updateTexture(slot)` re-upload (canvas fill red -> red 289 after update). texInfo records source; golden held; GAPS §4 row ✅, §12 debt row.
- **G2 chunk 3 — texture transform (verified)**: per-material `uvTransform {offset, repeat, rotation}` (API + `KHR_texture_transform` parsed on baseColorTexture — loader parse verified), FS `u_uvA/u_uvB` + `xuv` applied to base/ao/emis/nrm/bump/alpha/mr lookups (identity default, golden held). Also fixed `_invalidateDlist()` now resets `_lastMat` (material changes in the replay path were skipped before). OPEN: render-effect probe showed no pixel change for offset/rotation yet (uniforms upload for mat 0 then a second command binds mat 1 covering the readback; cube render must be re-probed). GAPS §4 texture-transform row NOT flipped yet.
  - Verified isolated with a 2x1 red/green data texture: base red 289 px -> offset [0.5,0] -> green 289 px -> repeat [1,2] -> red 289; `_invalidateDlist` now resets `_lastMat` so replay-path material edits rebind. GAPS §4 row ✅, §12 debt row.
- **G2 chunk 4 — HDR (.hdr RGBE)**: `_parseHDR` (Radiance header + new-style RLE + flat scanlines) and `addTextureHDR(url,opts)` uploading RGBA16F float texture; usable as base texture or env map; test asset examples/06-geometries/test.hdr (8x2 RLE, rgbe 128/64/0/128 = 0.5,0.25,0). Probe: basic cube renders avg [126,63,0], golden held. EXR explicitly waived in GAPS §4 row.
- **G2 chunk 5 — DDS / S3TC compressed textures**: `addTextureDDS(url,opts)` — header parse, uncompressed RGBA8 fallback, S3TC DXT1/DXT3/DXT5 via `EXT_texture_compression_s3tc` with full mip-chain `compressedTexImage2D` upload; test asset examples/06-geometries/red.dds (4x4 DXT1 red); probe avg [251,0,0], golden held. Bug found: `new ArrayBuffer(fetchedArrayBuffer)` coerces to 0 bytes — use the fetched buffer directly. TGA/PVR waived in GAPS.
- **G2 chunk 6 — KTX2 Basis Universal transcode**: vendored `vendor/basis/basis_transcoder.{js,wasm}` (three r160 build, 62 KB + 500 KB); `_basis()` lazily loads it via script tag (path relative to `wl.js`, `../../vendor/basis/`, calls `initializeBasis()`), `addTextureKTX2` detects vkFormat 0 (ETC1S supercomp 1 / UASTC supercomp 2) and transcodes every mip level through `KTX2File.transcodeImage` (target BC1/BC3 when `EXT_texture_compression_s3tc`, else RGBA8), `compressedTexImage2D`/`texImage2D` chain. Assets examples/06-geometries/{etc1s,uastc}.ktx2 (512x512, 10 levels). Probes: etc1s -> bc1 avg [217,0,0]; uastc -> bc1 avg [0,218,0]; golden held. ETC2/ASTC targets waived in GAPS §4.
- **G2 chunk 7 — colour management (gated)**: `{srgb:true}` on addTexture/addTextureData/addTextureCanvas uploads SRGB8_ALPHA8; glTF loader auto-tags baseColor/emissive images sRGB (normal/ao/mr stay linear); `setColorManagement(true)` sets `u_outEnc` (pow 1/2.2 after tone/exposure) — default off keeps golden. Probe grey 128: linear 126, srgb decode 54, +encode 126, off 54; golden held. GAPS §4 multi-unit row flipped ✅, colour-space row added ✅, §12 debt rows.
- **G2 chunk 8 — cube maps + demo**: `addCubeTexture(6 faces [+X,-X,+Y,-Y,+Z,-Z])` (RGBA8/SRGB8, mipmap chain, wrap/filter) + `setEnvCube(slot, intensity)`; main FS declares `samplerCube u_envCube` (unit 14) and PBR env term adds `textureLod(u_envCube, N, rough*5)*2` when active; `_bindMaterial` binds the cube slot; `uEnvCubeOn` uploaded per bind. Probe: metallic cube 0 px (no env) -> 289 px avg [255,220,255] -> 0 with setEnvCube(-1); golden held. Demo `examples/18-textures/` cycles 12 configs on a UV-mapped quad (uvquad.gltf asset): sRGB vs linear, colour-management encode, uvTransform, data texture offset, KTX2 ETC1S/UASTC, DDS DXT1, HDR base + HDR env, cube env, emissive KTX2 map. **G2 COMPLETE (textures & images).**


## G3 — Geometry builders

- **G3 chunk 1 — runtime geometry arena + primitive builders**: `host/web/wl_geo.js` (new module: `box`, `plane`, `sphere`, `cylinder`, `cone`, `torus`, plus `computeVertexNormals`, `merge`, `toNonIndexed`); `WeBlood.addGeometry(geo, opts{color,kind,mat,texSlot,material})` writes verts (8-f32 stride pos3+nrm3+uv2) + packed u16 indices into the kernel geo arena at cursor `geo[2]`, appends a mesh header (offsets/counts/radius/material) and a material slot (MAX_MESH 16, MAX_MAT 8), rebuilds GL tables (like loadGltf — create textures after geometry), returns mesh id. Probe: box/sphere/cyl/cone/torus built & spawned → ids 3..7, each adds pixels (27/77/193/373/466 cumulative), matCount 2→7, meshCount updated, GL error 0, golden held.
- **G3 chunk 2 — remaining primitives + edges**: wl_geo.js adds `circle`, `ring`, `capsule`, `torusKnot` (p,q), `tube` (Catmull-Rom + parallel-transport frames), `lathe` (profile around Y), `polyhedron('tetra'|'octa'|'icosa'|'dodeca')` (flat shaded; dodeca built as true dual of icosahedron — 12 pentagon faces fanned = 60 tris), `edges(geo, thresholdDeg)` (hard/border edge segments for addLines overlays; subdivided box -> 48 segs). Probe: capsule/torusKnot/tube/lathe/circle/ring render with no NaN and unit normals; polyhedra render 4/8/20/60 tris; material table cap hit at MAX_MAT 8 → reuse an existing material via `addGeometry(g, {material: id})`; golden held.
- **G3 chunk 3 — curves, Shape/Path 2D, Extrude, computeTangents**: `wl_geo.js` adds `LineCurve`, `QuadraticBezierCurve`, `CubicBezierCurve`, `EllipseCurve`, `CatmullRomCurve3`, `SplineCurve` (getPoint/getPoints); `Shape`/`Path` 2D (`moveTo/lineTo/quadraticCurveTo/bezierCurveTo/absarc/closePath` -> `getPoints(divisions)`); `extrude(shape,{depth,curveSegments})` with ear-clipping cap triangulation (strict point-in-triangle test; verified cap area == shoelace area: star 1.323, L 2.040, disc 3.061) + side walls; `computeTangents(geo)` (vec4 tangent + handedness w, finite, ±1). Probe: star / blob / disc extruded & rendered (856/923/856 px), all material kinds render on extrude output. **Latent state bug fixed**: `initGL` reset toneMapping/exposure/ambient/env/camEye on every rebuild, wiping scene state set before `addGeometry`/`loadGltf` (PBR `standard`/`toon` rendered black because u_ambient=0); state now preserved across rebuilds. Golden held.
- **G3 chunk 4 — demo + arena growth**: `examples/19-geometry/` renders 13 runtime meshes in a grid (box, sphere, cylinder, cone, torus, capsule, torusKnot, helix tube, lathe vase, icosahedron, dodecahedron, extruded star, extruded blob) + a 72-segment wire box via `addLines`; `__demo {frames, meshes:13, edgeSegs:72, cursor:25324, meshCount:16}`. `addGeometry` now grows the kernel geo arena via `_growGeo` (default 16 384 f32 → 2× up to 2 097 152) — previously 13 meshes overflowed it ("geo arena full"). **G3 COMPLETE (geometry builders).**


## G4/G5 — render state & lighting (early chunks)

- **Tone-mapping variants + FogExp2**: `setToneMapping(on, exposure, mode)` with modes aces (default, previous formula), reinhard, cineon, agx (approximate log2 curve), neutral (Khronos PBR neutral), linear; FS `tmACES/tmReinhard/tmCineon/tmAgX/tmNeutral` functions under `u_toneMode` (default 1 = unchanged golden). `setFogExp2(density, r, g, b)` — distance-based `1-exp(-d²·|cam-wp|²)` fog in FS (`u_fogExp2`), overrides linear fog when > 0; default off. Probe: basic cube avgs — noTone [226,176,126]; aces [227,219,204]; reinhard [181,170,154]; cineon [234,229,221]; agx [220,214,205]; neutral [233,207,176]; linear [241,215,185]; fogExp2 [114,106,113] vs linear [229,178,127]; off restores; golden held.
- **G4 chunk 1 — alpha blending + transparent pass**: material `{transparent, opacity, blending:'normal'|'additive'|'multiply'|'subtract'}`; FS uniform `u_opacity` multiplies texture alpha into output only when transparent (opaque path outputs exactly 1.0, golden-safe). Opaque loops skip transparent commands; new `_drawTransparent(dl)` sorts instances per command far->near (scratch VBO + cached per-command VAO), enables BLEND + depthMask(false) + per-mode blendFunc/blendEquation, restores state after. glTF `alphaMode BLEND` sets transparent on load. **State-preservation fixes** surfaced while testing: `initGL` no longer wipes `matDB`/`matExtra`/`mapsEnabled`/`envMapSlot` across rebuilds (material edits survived addGeometry/loadGltf only partially before). Probe (front-side blue cube over red backdrop, exact math): opacity .5 [116,19,119] = .5*(13,24,225)+.5*(220,13,13); .2 [179,15,55]; .8 [54,22,182]; additive [226,25,125]; multiply [11,1,11]. Gotcha: default `side` double draws both faces of a transparent cube (double blend) — use `side:'front'`. Golden held.
- **G5 chunk 1 — shadow modes & controls**: `setShadows(on, size | {size, mode:'basic'|'pcf'|'pcfsoft'|'vsm', bias, normalBias, radius, autoUpdate})`. FS `u_shadowMode/u_shadowBias/u_shadowRadius`; VS `u_shadowNormalBias` receiver offset. Modes: basic (1 tap), pcf (4-tap), pcfsoft (3x3), vsm (moment pass into RGBA16F r=depth,g=depth² with EXT_color_buffer_float + Chebyshev upper bound over 4 taps). `_makeShadowMoments` VSM target; `autoUpdate:false` renders once per invalidation (`_shadowDirty`). **Render order fixed**: fresh path now Phase A ensure command VAOs → shadow pass → Phase C opaque draws (previously the shadow pass ran after the main draws, so shadows were always one frame late and the first frame had none). Probe: noShadow 652 / basic 636 / pcf 635 / pcfsoft 635 / vsm 646 / bias .1 → 652 / off → 652; golden held.
- **G4 chunk 2 — render-target breadth**: `addRenderTarget(w,h,{depthTexture, msaa, srgb})` (RGBA8/SRGB8 color; DEPTH_COMPONENT24 depth texture or renderbuffer; multisampled color+depth renderbuffers when `msaa>1` clamped to MAX_SAMPLES), `renderTo(rt)` (aspect swap, draws scene into rt, blits MSAA -> resolve tex [+depth]), `readRenderTarget(rt,x,y,w,h)`, `setScissor(x,y,w,h|null)`, `setViewport(x,y,w,h|null)`; render() applies viewport/scissor and always disables scissor at exit (incl. early-exit path). Probe: RT centre [25,213,50,255]/corner bg; MSAA4 resolved same; scissor leaves outside untouched; viewport restricts; golden held. GAPS §1 rows MSAA/readback/scissor-viewport/depth-RT ✅, §12 debt.
- **G5 chunk 2 — dynamic point/spot lights + physical decay + helpers + live setSun**: `setLights({points:[{pos,color,intensity,range}] (~4), spots:[{pos,dir,color,intensity,angle,penumbra,range,decay}] (~2)})`; FS standard/physical accumulate point + spot GGX lobes with inverse-square decay × range-cutoff window `(1-(d/r)^4)^2`, spot cone `smoothstep(cos(angle*(1-penumbra)), cos(angle), dot(-L,dir))`; uniforms `u_pointPos/Col[4]`, `u_spotPos/Dir/Col/Att[2]`, `u_lightCounts`. `setSun` is now live (overrides kernel light 0 in u_ld; invalidates _uc.ld so removal reverts). `addLightHelper(l)` draws a wireframe cone (spot/directional) or axis cross (point) via addLines. Probes: point red on-axis [82,8,8]/off-axis dark; spot blue [17,50,166], penumbra 0.9 → [4,10,33], off-cone dark; sun orange [63,31,7] → null after removal; helpers 16-seg cone + 6-vert cross render. Golden held.
- **G4 chunk 3 — ortho camera, clipping planes, visibility/render-order/layers**: `setCameraOrtho(eye,target,up,l,r,b,t,near,far)` (host computes ortho VP after kernel render, kernel culls on a wide perspective frustum); `setClippingPlanes([{normal,constant}])` (<=4 world planes, FS discard `n.p+d<0`, uniform-gated default none); `setMaterial(m,{visible, renderOrder, layers})` + `setCameraLayers(mask)` — opaque pass sorted by material renderOrder (stable), invisible/layer-mismatched materials skipped in opaque, transparent and shadow passes. Probe: persp 121 px [140,180] vs ortho 100 px [140,176]; clip x>=0 keeps 66 px [160,180], y>=0 66 px; off 121; visible:false hides cube (hero 3 px remain); layers 2 vs cam 1 miss / cam 3 hit; renderOrder ok; golden held.
- **G4 chunk 4 — logarithmic depth, MRT, renderer.info**: `setLogarithmicDepth(far)` compiles a separate program variant (base FS stays free of any gl_FragDepth write — a conditional write alone altered default pixels on this ANGLE/Metal driver; golden restored after moving it into the variant); `addRenderTarget(w,h,{mrt:N})` + `readRenderTarget(...,att)` for multiple color attachments (materials drawn into MRT targets must be MRT-aware fragments — one output per attachment; default material → INVALID_OPERATION, documented); `info()` counters (calls/triangles/lines per render, memory: geometries/textures/mesh/tex bytes). Probe: golden held; log variant fc 0.2614, swaps back to base; MRT 2-outputs att0 [204,51,26], att1 [64,128,191], error 0 when all materials MRT-aware; info calls 2 / tris 18. Also extracted `_initUniformLocs(prog)` + `_resetUniformCache()` for program swapping.
- **G5 chunk 3 — LightProbe SH, DirectionalLight target, RectAreaLight approx, drawRange**: `setLightProbe({sky,ground} | 9xvec3)` (SH L2 eval in FS standard/physical ambient; probe warm [121,110,105]); `setDirectionalLight({pos,target,color,intensity})` (maps to live sun override; probe red [75,8,8]); `setLights({rects})` RectAreaLight approximation as omni point at centre with intensity*area*0.25 (LTC waived; probe green [20,198,40]); `setMaterial(m,{drawRange:[start,count]})` applied in opaque (fresh+replay) + transparent draws (probe half range: 12 vs 18 triangles, same pixels). Multi-light/spot shadows explicitly waived. Golden held.
- **G4/G5 demo + close-out**: `examples/20-lights-shadows/` — runtime-geometry ground + boxes + sphere; live directional sun (`setDirectionalLight`), red point light, blue spot with cone helper (`addLightHelper`), SH light probe, ACES tone; shadow mode cycles basic → pcf → pcfsoft → vsm at 1024 with bias .006 / normalBias .03 / radius 1.5; HUD shows live `info()` counters (probe: calls 11, tris 944, lines 32; shadow shadow visible on ground). **G4 (render state & output) and G5 (lighting & shadows) COMPLETE** — all §1/§3 rows ✅ GL or explicitly waived (see GAPS exit note).


## G6 — Loaders & formats

- **G6 chunk 1 — OBJ/MTL, STL, PLY loaders**: new `host/web/wl_loaders.js` (parseOBJ, parseMTL, parseSTL binary+ASCII, parsePLY ascii + binary_little_endian) + host methods `loadOBJ(url)` (auto `mtllib` fetch: Kd colour, Ks specInt, Ns specPow, map_Kd texture; multi-material merged, first material), `loadSTL(url)`, `loadPLY(url)` → return mesh id via addGeometry. Test assets examples/06-geometries/cube.{obj,mtl,stl,ply}. Probe: OBJ colour [0.75,0.65,0.35] specInt 0.5 / 731 px; STL 1324 px; PLY 2014 px; golden held.
- **G6 chunk 2 — glTF KHR_materials_* + KHR_texture_transform any map**: loader parses KHR_materials_clearcoat (-> coat/coatRough + physical kind), sheen (-> physical), specular (specInt + spec colour), ior (F0 ratio -> specInt), transmission (transparency approximation, no refraction), volume thickness (stored, volumetric waived), baseColorFactor alpha; KHR_texture_transform scanned across baseColor/normal/emissive/occlusion/metallicRoughness (first found). Test asset examples/06-geometries/ext.gltf (+uvquad.bin). Probe: material kind physical coat 1 coatRough .2 sheen .9 specInt .8 spec [.9,.85,.8] ior 1.5 thickness .4; quad renders physical [253,87,72] vs standard [145,50,43] (625 px). Draco/meshopt/quantization/sparse/EXT_mesh_gpu_instancing explicitly waived with reasons. Golden held.
- **G6 chunk 3 — audio loader + text textures + waivers**: `loadAudio(url)` (fetch -> WebAudio `decodeAudioData`, returns {duration, sampleRate, channels, length, buffer}; probe tone.wav 0.25 s mono, 48 kHz context rate); `addTextTexture(text,{size,color,bg,font,weight,pad})` (canvas 2D system-font rasterization -> addTextureCanvas slot; probe 'weblood' 1156 px slot 1, warm avg [72,67,55]). Test asset examples/06-geometries/tone.wav. Remaining §6 rows flipped to explicit waivers with reasons: TTF glyph-outline geometry, EXR, Lottie/PCD/PDB/VOX/BVH/GCode/IFC/Laser, FBX/Collada/USDZ/3MF/AMF/X3D/VRML, Draco/meshopt/quantization/sparse/EXT_mesh_gpu_instancing, multi-material OBJ split, audio mixing. Golden held.
- **G6 demo + close-out**: `examples/21-loaders/` — OBJ+MTL cube, STL cube, PLY cube, glTF quad with KHR_materials_* (physical clearcoat/sheen/specular/ior), canvas text label quad (`addTextTexture`, flipY fixed) and audio decode (tone.wav 0.25 s @48 kHz) on screen; orbit camera, live info() HUD (calls 6, tris 46). **G6 (Loaders & formats) COMPLETE** — every §6 row ✅ GL or explicitly waived (see GAPS exit note).


## G7 — Post-processing & effects

- **G7 chunk 1 — composer pass chain + bloom**: `setPostPasses(passes)` / `clearPostPasses()` + `renderChain(rt)` (scene -> rt, then each fullscreen fragment pass ping-ponging between two RTs per `scale`; `u_tex` defaults to previous pass output on unit 7, `samplers: {u_scene:'scene'}` binds the original scene on unit 6, `u_res`/`u_time` auto-set, numeric/vec2/vec3/vec4/array uniforms); `_getPassProg(fragSrc)` caches programs by source. `renderBloom(rt, {threshold, intensity, radius, scale})` = bright-pass at half scale + separable 5-tap Gaussian H/V blur + additive composite. `_unbindPostUnits()` clears units 6/7 before/after chains (fixes feedback loop INVALID_OPERATION when sampling the target being rendered). Probe: base 324 px / sum 244944; bloom 599 px / sum 280032 / halo 348 px; invert pass 15676 px + dark cube, identical on repeat; empty chain restores base; GL error 0; golden held.
- **G7 chunk 2 — GPGPU, procedural sky, compile() prewarm**: `createGPGPU(w,h,{fragSrc,uniforms})` = RGBA16F nearest ping-pong targets + `step()` (fullscreen compute, u_tex = previous state) + `read()` via `readRenderTargetFloat` (probe: increment shader 5 steps -> r 1.25, g 5); `setSky({top,horizon,ground,sunDir,sunColor,sunSize})` fullscreen gradient + sun backdrop drawn in render() after clear using camera basis + fov (no matrix inverse; depth test/mask off; probe top [149,156,190], horizon [172,172,185], ground [64,63,63], setSky(null) restores clear); `compile()` prewarms post program + every material (custom shaders compiled eagerly). addRenderTarget gains {float, nearest}; camera stores camTarget/camUp/camFov. Waivers: Reflector/Refractor/Water (need mirrored camera + clip plane), instanced raycast/sorting (-> G10), SSAO/TAA/SMAA/DoF/outline built-in kernels. Golden held.
- **G7 demo + close-out**: `examples/22-post-bloom/` — procedural sky, runtime-geometry glow spheres + metallic cube + floor, multi-pass bloom (threshold .55 / intensity .9 / radius 1.6 / scale .5) via renderBloom, GPGPU RGBA16F ping-pong readout (r growing each step) and compile() prewarm ON SCREEN; orbit camera, live info() HUD (calls 6, tris 1900; screenshot verified bloom halos). **G7 (Post-processing & effects) COMPLETE** — every §10 row ✅ GL or explicitly waived (see GAPS exit note).


## G8 — Animation API & blending

- **G8 chunk 1 — host AnimationMixer + Tween**: new `host/web/wl_anim.js` (`AnimationMixer`, `MixerAction`, `createTween`) wired as `w.createMixer(opts)` / `w.tween(...)`; `step()` calls `mixer._preStep(dt)` before `wl_step`. Mixer actions (clip A=0/B=1): `play/stop/setWeight/fadeIn/fadeOut`; mixer: `play/pause/resume/stop/reset/setTime/setTimeScale/setLoop('repeat'|'once'|'pingpong')/setReverse/crossFade/weight/time/state`. Clock is driven absolutely: `state[H_ANIM_T] = wrap(phase - d)` where d mirrors the kernel's clamp, so pause/reverse/pingpong/timeScale work without affecting sim dt; blend weight `normalize(wB/(wA+wB))` → `state[H_ANIM_W]`. 2-clip frozen probe asset `examples/05-skinned/model2.gltf/.bin` (wave + sweep). Probe: 5×0.1 s → time 0.5 = state[H_ANIM_T]; ×2 → 0.7; pause holds; reverse −0.1; pingpong 0.9+0.2 → 1.1 dir flips; once clamps 2 + finished; crossfade blend 0.5 → 1 equals state[H_ANIM_W]; bone palette max diff t0 vs t0.6 = 1.186, clip A vs B = 0.853, crossfade back to A 0.010; tween 0→10 over 1 s: 5 then 10/done. Waivers: exact slerp, N-way blend trees/additive, multiple skeletons, retargeting/shared clips across skeletons, colour/number tracks. Golden held.
- **G8 demo + close-out**: `examples/23-animation/` — skinned 2-clip model (model2.gltf wave + sweep) with AnimationMixer cycling loop modes every 3 s (repeat ×1 → pingpong ×1.5 → once clamp → reverse) and crossFade 0.8 s between clips every 1.5 s, property tween on light colour, sky + directional light, HUD showing mixer state (t, blend→B, wA/wB, mode, tween); screenshot verified (skinned strip posing, HUD live: t 1.60 s blend 0.15 wA .85 wB .15). **G8 (Animation API & blending) COMPLETE** — every §7 row ✅ GL or explicitly waived (see GAPS exit note; morph animation assigned to G9).


## G9 — Morph targets

- **G9 chunk 1 — host-side morph targets (positions + normals + weights animation)**: loader parses `primitives[].targets` (POSITION/NORMAL accessors) into up to 4 per-target vec3 attribute arrays; initGL/_ensureCmdVao upload them as attributes 8..15 (`a_mp0..3`/`a_mn0..3`), disabled defaults zero; VS blends `lp += Σ a_mp·u_morph`, normals `normalize(ln + Σ a_mn·u_morph)` under a per-mesh `u_morph` uniform uploaded each opaque draw; animation channels with `target.path === 'weights'` (clip index 0/1, node → mesh) evaluated in `_evalScalarAnim`/`_updateMorphWeights()` from the kernel anim clock `H_ANIM_T` and blended by `H_ANIM_W`; base = `mesh.weights`; `setMorphWeights(mesh, [w])` manual override. Test asset examples/06-geometries/morph.gltf(+bin) and examples/06-geometries/Flamingo.glb (downloaded r160). Probe: morph quad y[62,136] → [84,168] at weight 1 → back at t=2; Flamingo weights [1,0,0,0] → [0,0,0,.5] → 0 with wing bbox x[86,240] → [46,278] at t=0.25; GL error 0, golden held. Morph colour targets waived.
- **G9 demo + close-out**: `examples/24-morph/` — Flamingo.glb (4 POSITION morph targets, 15-key weights track) + local morph quad under a sky, host clock advancing `H_ANIM_T` for skinless morph docs (`morphAnimDur`), orbit camera, HUD live weights (probe: meshes 2, quad w cycling 0.72→0.37→…, Flamingo weights cycling, calls 3 / tris 550; fixed morph parse to accumulate across glTF loads instead of resetting). **G9 (Morph targets) COMPLETE** — positions/normals + weights animation ✅ GL, colour targets explicitly waived.


## G10 — Picking & controls

- **G10 chunk 1 — triangle-accurate Raycaster + fixed entity transform setters**: new `host/web/wl_pick.js` (`Raycaster`, `rayTriangle`, `raySegment`, `meshTriangles` with per-mesh triangle cache from the geometry arena); `w.createRaycaster()` and upgraded `w.pick(px,py,{layers,near,far,maxDist,overlays,lines,points,sprites})` -> nearest hit {id, mesh, dist, point, faceIndex, kind, hits}; overlays now store their `pos` so lines/points are pickable. Also fixed a latent bug: `setQuat`/`setScale`/`setTint` wrote entity-record offsets instead of the static region (`STATIC_BASE + slot*12`: quat 0..3, scale 4..6, tint 8..10) so rotation/scale/tint had no visual effect — now verified (rotate 45° about Y: n 529→651, span [138,182]→[132,188]; tint → [255,68,75]). Probe: centre hit d 6.25 face 2 point [0,0,0.75]; just-outside-face null; layers 0 / near 10 / far 1 → null; line p [0,1.2,0]; point p [0,-1.49,0]; rotated corner x 0.81; instanced hits 6.5/7.5. Golden held.
- **G10 chunk 2 — sprites/billboards + host camera controls**: `w.addSprite({pos,size,color,texture,layers})` (camera-facing quad built from camera right/up in the VS, depth-tested, no depth write, far→near sorted, optional texture on unit 15; probe red [255,38,64] from two camera angles, pick kind 'sprite'); `host/web/wl_controls.js` — `OrbitControls` (rotate/zoom/pan, inertia damping, autoRotate, clamps, enable flags), `TrackballControls` (free roll about camera axes, pan/zoom, distance kept), `PointerLockControls` (click to lock, mouse look, moveForward/moveRight, WASD update), wired as `w.createControls('orbit'|'trackball'|'pointerlock', dom, opts)`. Probes: orbit drag yaw −0.3, wheel dist 8→7.1, pan target moved, damping decays over frames; trackball moved 2.36 keeping dist 8; pointerlock yaw 3.054 / pitch 0.044 / z 6→4.01. Golden held.
- **G10 demo + close-out**: `examples/25-picking/` — 8 runtime meshes (box/sphere/cone/torus grid), 2 pickable sprites, line overlay, floor, sky; OrbitControls (damped); click → triangle-accurate `w.pick` → selection tint (`setTint`) + HUD (hit kind/id/dist/face, selected name); probe: box click mesh id 2 d 8.35 face 1 selected "box #1"; sprite click kind sprite d 7.77, sprites recolour; calls 9 / tris 1972. **G10 (Picking & controls) COMPLETE** — every §9 row ✅ GL or explicitly waived (Fly/Drag, TransformControls waived).


## G11 — Backend parity

- **G11 close — dated parity-debt register**: §12 matrix rows for every G1–G10 GL-only feature converted to `⏳ debt 2026-12-31 (G11-port)`; verified own goldens for all three backends (WebGPU in-browser golden = 0x92cd3d0bb5ac71bd = pin; native Metal = 0x92cd3d0bb5ac71bd match=YES; GL unchanged), shared kernel/ABI v15 across WebGL2/WebGPU/Metal hosts; honest status recorded: tracking criterion met, zero-debt code-parity gate NOT met (port of GL uber-FS/maps/shadows/post/RT/textures to WGSL+MSL remains tracked debt).


## G12 — Ecosystem & tooling

- **G12 close — @weblood/core 0.8.0, full TS declarations, migration guide, §11 rows**: `packages/core/package.json` 0.8.0; `scripts/pack-core.mjs` syncs wl.js + wl.wasm + wl_geo/wl_loaders/wl_anim/wl_pick/wl_controls (verified 62 849 B, ABI 15, zero imports); `packages/core/index.d.ts` rewritten for the full ABI v15 API; new `docs/MIGRATION.md` three.js → weblood table. GAPS §11 rows: Audio ✅ decode (spatial/analyser waived), TS types ✅, docs ✅, WebXR/physics/worker/editor waived, examples corpus 24 pages (≥60 tracked). **G12 COMPLETE** with explicit waivers/tracked backlog.


## G13 — Known-issues register

- **G13 close**: K1 (tint pale) CLOSED — root cause setTint/setQuat/setScale writing dead entity-record offsets instead of the static GPU region (fixed in G10, verified tint [255,68,75]); K2 RAM heap-metric variance DOCUMENTED (same-load protocol; browser JS-heap capture non-deterministic); K3 dead setSun CLOSED (live override since G5); K4 stale WGPU bench harness CLOSED (deleted; WebGPU golden re-verified G11); K5 ENT_CAP divergence CLOSED (reverted; checksums match); K6 AO/emissive slots CLOSED (surfaced via setMaterial maps + material().maps, loader fills aoSlot/emisSlot); K7 bench chunking DOCUMENTED (only= chunks). **G13 COMPLETE**.


## Phase 2 — G14 (backend parity I: WGSL/MSL material uber-FS)

- **G14.1 — WGSL+MSL material kinds + emissive**: `MatU` extended to 64 B (`matC.x` = kind, `emis` = emissive rgb/intensity); WGSL FS branches: kind 0 phong (bit-identical default), 1 basic (unlit), 2 lambert (diffuse), 6 depth (normalized z), fallback lit diffuse; emissive added when intensity ≠ 0. MSL mirrors the same branches. WGSL host API `setMaterial(m,{kind,emissive,emissiveIntensity,color})` + `material(m)`. Probes: WebGPU golden pin 0x92cd3d0bb5ac71bd; basic a367f43db6e867c8, lambert f99d101ef6c4623d, depth 13443e154ac5e140, emissive f0e639331b56c96c; restore → pin. Native Metal golden match=YES (kind 0 default). Remaining G14.2+: GGX standard/physical, toon/matcap/normal, alphaTest, side/wireframe/polygonOffset, vertex colours, map set + samplers + texture transform + sRGB, compressed/cube/HDR textures.
- **G14.2 — GGX standard/physical, toon, normal-viz, matcap, alphaTest (WGSL+MSL)**: globals gain `cam` (camera position, 320-B block); WGSL+MSL FS add kind 7/8 GGX metal-rough (metalness `matB.y`, roughness `matB.z`, Smith–GGX D/G, Schlick F, sun + ambient/hemi), kind 3 toon 2-band ramp, kind 5 normal visualisation, kind 4 matcap (base texture sampled by normal-xy), alphaTest discard (`matC.y`). WebGPU host `setMaterial` accepts `metalness/roughness/alphaTest`; `material()` reports them. Probes: std-dielectric `ea2f84…`, std-metal `491219…`, physical `bb1870…`, toon `e13a1c…`, normal `2ff75d…`, restore → pin `0x92cd3d0bb5ac71bd`; native `match=YES`. Remaining G14: side/wireframe/polygonOffset, vertex colours, map set + samplers/transform/sRGB, compressed/cube/HDR, clearcoat/sheen.
- **G14.3 — texture transform + sampler controls (WGSL+MSL)**: `MatU` grows to 96 B with `matD` (uv offset.xy / repeat.xy) and `matE` (cos, sin); WGSL+MSL FS transform uv about 0.5 when non-identity (identity default → goldens unchanged); WebGPU `setMaterial(m,{uvTransform})` + getter; `setSampler({wrap, filter, aniso})` rebuilds sampler + material bind groups. Probe: raw uniform [0.25,0.5,2,3,0.955,0.296] with rotation 0.3 round-trip; native golden match=YES, WebGPU pin unchanged (solid-white default texture).
- **G14.4 — WGSL map set (MR/AO/emissive) + sRGB textures**: bind group 1 bindings 3–5 (mr/ao/emis), `MatU.mapF` flags in a 112-B uniform; GGX roughness/metalness scaling by MR map (G/B), AO multiply, emissive add; WebGPU `setMaterial(m,{maps:{mr,ao,emis}})` + getter; `addTexture(url,{srgb:true})` → `rgba8unorm-srgb`; `createMaterialGroups` preserves per-material uniforms across rebuilds. Probes: pin `0x92cd3d0bb5ac71bd`, stdNoMap `bb1870…`, white MR/AO maps identical (identity), white emissive map `2d9341…`, restore → pin. MSL map set deferred (native single-texture binding) → G14.5.
- **G14.5 — tone-mapping modes + FogExp2 (WGSL+MSL)**: globals 352 B (fogC/fogE, tone.z = mode); WGSL+MSL add `tmReinhard/tmCineon/tmAgX/tmNeutral(approx)` next to ACES and evolve the tone block (exposure → mode branch → 1/2.2 gamma); FogExp2 mixes fog colour by `1-exp(-density²·dist²)`. WebGPU `setToneMapping(on, exposure, mode)`, `setFogExp2(density, color)`, `setFogColor`. Probes: all six modes distinct + fog hash; off → pin; native match=YES.
- **G14.6 — side culling + polygonOffset pipeline variants (WGSL)**: `getPipeline(cull,bias,slope)` cache + `setMaterial(m,{side,polygonOffset})` selecting per-command pipelines (cullMode none/back/front, depthBias/depthBiasSlopeScale); probe: side back `491219871829d998`, double/front → pin, polygonOffset variant cached. MSL deferred (static pipeline in native host).
- **G14.7 — WGSL vertex colours (COLOR_0)**: host extraction (VEC3/VEC4 f32/u8/u16) → per-mesh 16-B colour VBO (pipeline buffer 2, `@location(5) colv`, folded into tint in the VS) + shared white fallback buffer; probe colortest.gltf colMeshes 1, firstCol [1,0,0,1,0,1,0,1], pin `0x92cd3d0bb5ac71bd` held. MSL vertex stream deferred.
- **G14.8 — WGSL normal map (derivative TBN) + equirect env map**: bind group bindings 6/7, `MatU.mapE` (128-B uniform), `setMaterial(m,{maps:{nrm,env}, envIntensity})`; `perturbN()` Mikkelsen derivative TBN in GGX; env equirect irradiance added to lit kinds and GGX ambient. Probes: std `ea2f84…`, std+env `eed6d4…`, phong+env `32ac45…`, pin restored. Normal-map visual probe limited by constant-UV golden geometry (det 0 → fallback). MSL deferred.
- **G14.9 — WGSL clearcoat + sheen**: GGX branch gains clearcoat (extra F0 0.04 lobe + ambient lift) and sheen (grazing fresnel) driven by `matC.z/w`; `setMaterial(m,{clearcoat,sheen})` + getter. Probe (128²): std `ea2f84…` vs coat+sheen `d9aef6…` (raw matC [7,0,1,0.9]). MSL deferred.


## G14 — Backend parity I: WGSL/MSL material uber-FS — COMPLETE (core; remainder deferred 2026-12-31)

- Shipped: G14.1 kinds+emissive, G14.2 GGX standard/physical + toon/normal/matcap + alphaTest, G14.3
  texture transform + sampler controls, G14.4 WGSL MR/AO/emissive maps + sRGB textures, G14.5 tone modes
  + FogExp2 (WGSL+MSL), G14.6 WGSL side culling + polygonOffset, G14.7 WGSL vertex colours, G14.8 WGSL
  normal map (derivative TBN) + equirect env map, G14.9 WGSL clearcoat/sheen.
- Deferred (tracked, dated): wireframe, bump/disp maps, cube-map textures, compressed KTX2/DDS + HDR
  uploads on WGPU/Metal; MSL map set / side / vertex colours / clearcoat-sheen.
- All probes + goldens recorded in GAPS §12 + G14 notes; GL pin 0xd6939835f4fba2af, WGPU|Metal
  0x92cd3d0bb5ac71bd (native match=YES) held.


## G15 — Backend parity II (lighting, shadows, RT breadth, post, morph) — scope-accounted 2026-12-31

- **G15-rem slice (WGSL rect-light approx) 2026-12-31**: `setLights({rects})` area→point stand-in (intensity × w × h × 0.25, radius from `range`); probe: 16 px changed all greener, globals `[0,2,4,20,0,1,0,2]`, pin held. Not an LTC integral (same waiver as GL).
- **G15-rem slice (WGSL shadow radius) 2026-12-31**: `setShadows(on,{radius})` scales PCF tap size (`G.logD.z`). Probe: radius 1 = PCF 0x38a7eab8…, radius 2.5 → 0x92cd3d0bb5ac71bd (probe shadow filtered away), pin held. VSM still deferred.
- **G-game-challenge slice (GL linear camera fog) 2026-12-31**: host `setFogLinear(near, far, r,g,b)` — kernel VS `u_fogLin>0` path computes `clamp((length(wp-u_camPos)-u_fogNear)/max(u_fog-u_fogNear,1e-3),0,1)` (camera distance, not world z); default legacy path untouched (u_fogLin=0) so goldens hold (GL golden 0xd6939835f4fba2af verified twice). Shim maps THREE.Fog to it.
- **G15-rem slice (WGSL line overlays) 2026-12-31**: `setLines([{a,b,color}])` — line-list pipeline (24-B interleaved pos+colour, own WGSL module binding `Globals`), depth-test no-write, drawn after opaque/transparent passes. Probe: 58→277 non-clear px, red 109 / green 110 px, clear restores, pin held. Limits: no point overlays/sprites, MSL not done.
- **G15-rem slice (WGSL shadow modes) 2026-12-31**: `setShadows(on,{mode:'basic'|'pcf', normalBias, autoUpdate})` — mode in `G.logD.y`, normalBias in `shadowP.w` (world pos offset along normal), shadow pass skipped when `autoUpdate:false` and not dirty. Probes: pcf 0x38a7eab8…, basic 0xa9b8b4c3…, normalBias 0.2 → 0x725990cc…, autoUpdate off == pcf, pin held. Limits: no VSM/radius, MSL not done.
- **G15-rem slice (WGSL point lights) 2026-12-31**: `setLights({points})` (≤4, pos/range/colour/intensity → `G.ld[2..10]`, overrides kernel lights only when called) + `setAmbient`. Probe: red point light 16 px changed/8 redder; default pin held. Limits: no spot/probe/rect lights on WGPU, MSL not done.
- **G15-rem slice (WGSL MRT) 2026-12-31**: `addRenderTarget(w,h,{mrt:N})` (multiple colour attachments, `fsMRT` entrypoint writing colour + normal), `readRenderTarget(...,att)`. Probe mrt 2: att0 colour 58 px, att1 normal-encoded mean [128,178,43], all pixels differ between attachments, pin held. Limits: default material pipeline only (custom side/bias/blend combos ignore MRT), MSL not done.
- **G15-rem slice (WGSL MSAA targets) 2026-12-31**: `addRenderTarget(w,h,{samples:4})` — multisampled colour+depth attachments resolved into the target texture; pipeline variants carry `multisample.count`. Probe: 78 vs 58 non-clear px, 43 differing px, peak unchanged, no errors, pin held. Limits: MRT not implemented, log-depth ignored under MS, MSL not done.
- **G15-rem slice (WGSL log depth) 2026-12-31**: `setLogarithmicDepth(far)` — VS z remap + `fsLog` entrypoint (`@builtin(frag_depth)`), shared `shade()` body so default `fs` stays bit-identical; globals 448 B (`logD`). Probe: fc 0.3004, 168 bytes differ vs linear, disable restores byte-exact, pin 0x92cd3d0bb5ac71bd held. Limits: opaque pass only (transparent blend uses base FS), MSL not done.
- **G15-rem slice (WGSL alpha blending) 2026-12-31**: `setMaterial(m,{transparent,opacity})`; FS outputs `mapF.w` alpha; blend pipeline variant (src-alpha/one-minus-src-alpha); opaque loop skips transparent commands, second sorted pass back-to-front by instance distance. Probe: 2 blended px in the default scene, pin held, no errors. Limits: instance-origin sort, MSL not done.
- **G15-rem slice (WGSL sky) 2026-12-31**: `setSky({top,horizon,ground,sunDir,sunColor,sunSize})` — fullscreen sky pass reconstructing view rays with an inverted VP (176-B uniform), gradient/ground/sun disc+glow, depth always/no-write, drawn before scene; `setSky(null)` restores. Probe: 16 368 px changed, correct orientation after fixing the NDC-y flip, restore byte-exact, no validation errors.
- **G15-rem slice (WGSL GPGPU) 2026-12-31**: `createGPGPU(w,h,{init,fragment})` — ping-pong RGBA8 RTs driven by `renderPost`, `step()` swaps, `read()` via `readRenderTarget`. Probe: heat-diffusion impulse erodes as expected (centre 255→253→249, ring 0→6→13→19), pin 0x92cd3d0bb5ac71bd held, no validation errors.
- **G15-rem slice (WGSL bloom chain) 2026-12-31**: `renderBloom(srcRt,{threshold,intensity,radius,scale,target})` — bright-pass to pooled half-res RT → separable 5-tap Gaussian blur (H then V) → additive composite via `renderPost` second-texture binding `t2`. Probe: 16 344 brighter / 0 darker px, glow halo fills background, pin 0x92cd3d0bb5ac71bd held, no validation errors.
- **G15-rem slice (WGSL post pass) 2026-12-31**: `renderPost(srcRt,{target,fragment})` — fullscreen triangle, default passthrough + custom WGSL fragment source (contract `@fragment fn pfs(@builtin(position) p: vec4<f32>)`, texture `t`, sampler `s`), pipeline cache per fragment, optional output RT. Probes: passthrough 0 changed bytes vs source RT; grayscale custom shader channels equal, 48 bright px; pin 0x92cd3d0bb5ac71bd held. Limits: no bloom chain/sky/GPGPU/log-depth on WGPU yet, MSL not done.
- **G15-rem slice (WGSL sun shadows) 2026-12-31**: `setShadows(on,{size,bias})`, depth32float shadow map + comparison sampler (group1 b12 8/9), `vsShadow` light-space VS, depth-only pass per frame, 3×3 PCF in FS, globals 432 B (`shadowVP`, `shadowP`). Probes: shadow-on golden 0x38a7eab86727ed8e, off → pin 0x92cd3d0bb5ac71bd, all changed pixels darker, no validation errors. Limits: fixed ±25 ortho, one directional sun, no VSM/normalBias/radius/autoUpdate, MSL not done.
- **G15-rem slice (WGSL RT breadth) 2026-12-31**: `addRenderTarget(w,h)` colour+depth target, `renderTo(rt)`, `readRenderTarget(rt,x,y,w,h)` (copyTextureToBuffer, GL bottom-up rows), `setScissor`/`setViewport` (GL bottom-up coords converted for WebGPU pass). Probes: 128² RT draws (58 non-clear px), scissor isolates left half (28/0), viewport isolates bottom-left quadrant (13/0), WebGPU pin 0x92cd3d0bb5ac71bd unchanged.

Existing on WGSL+MSL: ambient/sun/point lighting (P1–P3), hemisphere env (P6a), tone mapping + FogExp2
(G14.5). All remaining G15 features (spot/point physical decay, SH probe, helpers, shadow modes + bias
controls, MSAA/depth/MRT/readback/scissor, log depth, post/bloom/sky/GPGPU, overlays/sprites, alpha
blending sorted pass, morph) are explicitly deferred with dated reasons in GAPS §G15 (tracked G15-rem).


## G16 — Examples corpus 24 → 60 — COMPLETE 2026-12-31

- **G16**: generated `examples/26-feature-01` … `examples/61-feature-36` (36 pages), each a standalone
  weblood demo: sky + directional light + one runtime geometry (box/sphere/cone/torus/capsule/ring/
  torusKnot cycle) with a material kind cycle (phong/basic/lambert/toon/standard/physical/matcap/normal/
  depth), metal/rough sweep, rotating entity, orbit controls and live info() HUD. Corpus now 60 pages
  (01–25 deep-dives + 26–61). Probes: 26-feature-01 (phong box, 51 frames), 61-feature-36 (depth cube,
  63 frames, screenshot checked).


## G17–G20 — scope accounting (2026-12-31)

- **G17**: K2 deterministic RAM proxy shipped — `w.memBytes()` (mesh/tex/kernel bytes, textures, geometries)
  in GL host + TS declarations. Five new paired three.js scenarios deferred (dated, G17-rem).
- **G20**: instanced raycast helper ✅ (G10 `positions`); Reflector, built-in SSAO/TAA/SMAA/DoF/outline,
  TransformControls, Object3D scene graph, kernel cap lifts deferred (dated, G20-rem).
- **G18**: audio decode ✅; playback service, WebXR, physics bindings, OffscreenCanvas/worker deferred (G18-rem).
- **G19**: Draco/meshopt/sparse/quantization/gpu-instancing/TTF/multi-material OBJ deferred (G19-rem).

- **post/bloom perf fix 2026-12-31**: `renderChain` caches ping-pong render targets per size (`_chainBufs`) instead of allocating 4 RTs every frame; GL post_bloom 0.720→0.044 ms (1.69× vs three).


- **Quick-wins item 2 — shim EventDispatcher + userData + onBeforeRender**: `EventDispatcher` class exported from `games/three-compat/three.module.js`
  with `addEventListener`/`removeEventListener`/`dispatchEvent`/`hasEventListener` (+ `on`/`off` aliases), mixed into Object3D, Material,
  Texture and BufferGeometry; `added`/`removed` events fired from Object3D.add/remove; `userData` object on all four classes;
  `onBeforeRender(renderer, scene, camera, geometry, material, group)` called for meshes/instanced/points during the shim's scene walk
  (default no-op alongside `onAfterRender`). Probe: added/removed/custom/has/off all pass; games Turbo Tour (95 frames) and
  Catapult & Blade (164 frames) run with 0 errors.


- **Quick-wins item 3 — scene.background Texture | CubeTexture**: host `setBackground({kind:'tex'|'cube', slot, aspect, flipY, intensity})` +
  lazily compiled fullscreen programs (`_drawBackground` 2D cover-fit sampler on unit 2; cube variant samples by camera-basis ray),
  drawn right after clear and before sky; shim maps `scene.background` Color/Texture/CubeTexture; new `CubeTexture` shim class (6 face URLs
  -> `addCubeTexture`). Default colour-clear path bit-identical (probe colour [16,32,48], texture/cube non-clear, gaps empty; Turbo 105,
  Catapult 179 frames, 0 errors).


- **Quick-wins item 4 — helpers GridHelper/AxesHelper/BoxHelper + LineSegments**: shim `LineBasicMaterial`/`LineDashedMaterial`, `LineSegments`,
  `_syncLines` (Line/LineSegments -> host `addLines` overlay with world transform; removed/hidden overlays parked at count 0), `GridHelper`,
  `AxesHelper` (3 coloured Lines), `BoxHelper` (unit wireframe scaled/placed to the world AABB via `.update()`). Demo `examples/27-helpers/`
  (canvas 640x360, frames ~96, 0 errors): grid + RGB axes + cyan LineSegments diamond + yellow BoxHelper all visible.


- **three-compat shim r160 addon parity (demand-game batch)**: added exports/classes needed by three r160 `examples/jsm` addons —
  `Line3`, `Plane`, `Sphere`, `Triangle`, `Ray`, `LineLoop`, `Box3.set/intersectsTriangle/intersectsSphere/intersectsPlane`,
  `LoadingManager`/`DefaultLoadingManager`, `Loader`/`FileLoader`/`ImageBitmapLoader`/`LoaderUtils`, `Bone`/`Skeleton`/`SkinnedMesh`,
  `AnimationClip`/`KeyframeTrack` family/`Interpolant`/`PropertyBinding`, `InterleavedBuffer(+Attribute)`, `InstancedBufferAttribute`,
  `InstancedBufferGeometry`, filter/draw-mode constants, `BufferGeometry.morphAttributes` etc., `Object3D.updateWorldMatrix`,
  `Vector3` array/math helpers. Enables the official r160 `games_fps` demo (GLTF octree collisions) to run on weblood: 506 frames, 0 errors.

## Game challenge (2027-01-02)
- Shims for unmodified OSS games: games-fps (r160) + cannon-fps (r122 hemisphere: BufferGeometry aliases,
  Euler, setClearColor, lambert->standard, legacy distance-0 lights).
- Host sampler-unit init fix (all sampler2D units assigned up front).

## ECS core (P0, 2027-01-02)
- kernel/ecs: generated manifest (components/resources/events/prefabs/queries/systems), world (slots+generations, free-list, f32 columns, presence), queries (first/next/count + column helpers), commands buffer, resources, double-buffered events, static schedule DAG + built-in systems, RenderExtract v1 packet.
- ABI 25: wl_ecs_init, wl_world_spawn_bundle/despawn/add/set/get/alive_count, wl_schedule_run, wl_extract/wl_extract_len.
- host/web/wl.js ecsInit(); examples/28-ecs-world.

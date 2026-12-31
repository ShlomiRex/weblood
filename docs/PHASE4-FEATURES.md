# Phase 4 — feature unlocking (three.js parity order)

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
- 4.4b-remaining (next): fix the loader's skin/animation path for
  skins[]-referenced docs (Flamingo.glb → 30+ joint skin, LINEAR tracks) and
  add 2-clip crossfade blending (anim block holds 1 clip today).
  NOTE: r160 Flamingo.glb (skinned, multi-clip) is rejected by the current
  kernel loader and the failure surfaces as the grow-retry trapping in
  `_growGeo` — fix that error path (distinguish 'doc rejected' from 'region too
  small') before/with 4.4b. Growing STATE_FLOATS (>32-joint palette) must be
  checked for the native-vs-wasm checksum divergence seen at v12.

## 4.5 Misc
- Lines / points / sprites, raycast picking.

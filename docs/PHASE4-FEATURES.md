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

## 4.4 Animation for character games
- GLB container, >32 joints (raise ANIM caps), animation blending.

## 4.5 Misc
- Lines / points / sprites, raycast picking.

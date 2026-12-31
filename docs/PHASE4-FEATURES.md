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

## 4.2 Shadows (shadow maps) — NEXT
- Kernel: light-space matrix for the sun (view staged in the view region),
  caster draw list; host depth-only pipeline + PCF sample in the lit shader.

## 4.3 PBR-ish materials
- Normal / metalRough / AO / emissive maps + tone mapping; decode all maps
  again for docs that use them (RAM grows then, offset by 4.1/4.2 wins).

## 4.4 Animation for character games
- GLB container, >32 joints (raise ANIM caps), animation blending.

## 4.5 Misc
- Lines / points / sprites, raycast picking.

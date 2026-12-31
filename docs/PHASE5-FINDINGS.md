# Phase 5 — production host (in progress)

## 5.2 npm package @weblood/core (v0.7.0) — DONE

- `packages/core/`: `package.json` (ESM, exports map, files list), `index.js`
  (re-exports wl.js + default Weblood), `index.d.ts` (hand-written types for the
  full ABI constant table + Weblood API), `README.md`, plus synced copies of
  `wl.js` and `wl.wasm`.
- `scripts/pack-core.mjs` — copies host files into the package, asserts the wasm
  is zero-import and that package minor == `wl_version()`.
- Verified: `npm pack` = 6 files, 27.2 kB tarball; scratch project
  `npm install <dir>` → `import { Weblood, ABI } from '@weblood/core'` works;
  the shipped wasm instantiates, reports ABI 7, runs 600 deterministic steps and
  emits the collision event (SMOKE OK).
- Note: `npm install <path>` symlinks; publish uses the files list.

## 5.3 Host services — DONE (ABI v7)

- Kernel→host **event ring** in the state region: 64 events × `[type, a, b, 0]`
  starting at offset 294 944; count at header offset 20 (STATE_FLOATS 294 944 →
  295 200). Hook: `ev.COLLISION = 1` (a = player x, b = obstacle z), emitted
  exactly once per crash (guarded on the alive 1→0 transition).
- Host: `enableGamepad()` / `pollGamepad()` (left stick → LEFT/RIGHT bits, A →
  RESTART; raw axes also written to input[4..5]); `drainEvents()`; `unlockAudio()`
  + `beep(type)` (WebAudio synth: collision = descending sawtooth blip).
- Example 02 now unlocks audio on first key/click, drains events each frame and
  beeps on collision; gamepad enabled.
- Checksum re-pinned for the larger hashed state: `17807658503570470610`
  (`0xf721830f5ac836d2`). Kernel 41,923 B. 53 tests.

### Finding: the tunnel runner's obstacles form a wall
All 500 obstacles spawn in the first ~2 steps at the same z (spawn budget 256/step),
so the "field" is a solid wall that arrives at once (~250 contacts at the crash
step) — this flooded the event ring to 64 before the transition guard. The gameplay
spawner should stagger z per spawn index (and/or start with a small initial budget);
doing so changes the sim checksum, the golden hash and the twin comparison, so it is
deliberately left for an explicit gameplay pass. The three.js twin shares the same
rules, so benchmark ratios are unaffected.

## 5.4 Examples — 01 and 03 built; docs site pending

- `examples/01-hello-triangle/` — smallest scene: load, cap 0, hero pyramid, orbit.
- `examples/03-lit-scene/` — no glTF: host-uploaded texture via `addTexture()` +
  `setMaterialTex(0, slot)`, grid of textured floor quads (mesh 2), 25 matte cubes
  (mesh 0, share material 0 → also textured), pyramid hero; 62 visible, ABI 7.
- Docs site (static HTML or mdBook from docs/) still to do in 5.4.

## Next: 5.1 WebGPU backend

- `host/web/wl_wgpu.js` + WGSL: same drawlist → instanced render passes; static slot
  texture → texture_2d<f32> + textureLoad; VP + lights → uniform buffer;
  `WeBlood.load(canvas, { backend: 'webgpu' | 'webgl2' })` with fallback;
  golden-hash parity check; scenario suite backend dimension.

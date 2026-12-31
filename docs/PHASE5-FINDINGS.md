# Phase 5 — production host (in progress)

> Pins quoted below (`0xa781995fd824a07c`, `17807658503570470610`) are as of Phase 5;
> the Phase 6 spawner stagger re-pinned them to `0x57c67b4fd2a0fbf` /
> `14764265917262124552` — see docs/PHASE6-FINDINGS.md.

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

## 5.1 WebGPU backend — DONE (`host/web/wl_wgpu.js`)

- Same kernel, same ABI v7, same drawlist — a second submit path: WGSL pipeline,
  vertex layout pos3+nrm3+uv2 (stride 32) + instance (pos3, slot, stride 16),
  depth24plus, `cullMode: 'none'`, `depthCompare: 'less-equal'` (matches the GL host).
- Static per-slot data goes through a **read-only storage buffer** (`array<vec4<f32>>`,
  3 vec4 per slot) in the vertex stage instead of the float texture: `queue.writeBuffer`
  has no 256-byte row constraint (a 3×8192 RGBA32F texture would, and `writeTexture`
  can't be used per-row), and it is simpler to bind. Dirty-band upload is identical
  to the GL host (H_DIRTY_MIN/MAX).
- Globals (VP + 11 light vec4 = 240 B) live in a uniform buffer written per frame;
  materials are per-material bind groups (matA/matB uniform + texture + sampler),
  rebuilt by `createMaterialGroups()` after geo/texture changes.
- `golden()` is **async** on WebGPU (readback needs `mapAsync`): renders 60 frames to an
  offscreen same-format target, copies to a buffer (bytesPerRow 256-aligned), swaps
  BGRA→RGBA and hashes bottom-up like `gl.readPixels`.
- `host/web/engine.js`: `loadEngine(canvas, { backend: 'auto' | 'webgpu' | 'webgl2' })`
  with automatic WebGL2 fallback; concrete hosts remain importable (`wl.js`, `wl_wgpu.js`).
- `bench/wgpu.html` + `bench/wgpu.js`: both hosts side by side, golden parity +
  tunnel frame CPU per backend. **Golden hash is pixel-identical across backends**:
  `0xa781995fd824a07c` on both WebGL2 and WebGPU (same lighting math, same raster
  result here). Measured submit CPU (ms/frame, GL / GPU): N=500 0.011 / 0.019,
  N=2000 0.027 / 0.116, N=8000 0.088 / 0.189 → WebGPU is **1.7–4.3× more expensive on
  CPU** in this Chromium (encoder + render-pass creation per frame + per-command bind
  calls are the fixed JS/native overhead; GPU-side is equivalent). So **WebGL2 stays
  the default**, WebGPU is opt-in; the committed gate is golden parity + submit ≤ 5×
  WebGL2 (regression guard), PASS.
- Limits: one pipeline + one pass; depth24plus only; textures rgba8unorm only; no
  mipmap generation (images uploaded at base level); no MSAA; golden is async.

## 5.4 Docs site — DONE

- `site/index.html` — static docs & demos landing page (examples 01–04, bench pages,
  ABI/architecture/findings/results links). No build step: serve the repo with
  `python3 -m http.server 8131` and open `/site/index.html`.

## Phase 5 summary — all four streams delivered

5.1 WebGPU host (opt-in, golden parity) · 5.2 npm `@weblood/core` v0.7.0 · 5.3 events +
gamepad + WebAudio (ABI v7) · 5.4 examples 01/03 + docs site. 53 tests, kernel
41,923 B, checksum `17807658503570470610`, golden hash `0xa781995fd824a07c` on both
backends. Next: Phase 6 (native target, replay/netcode, skinning) — or the gameplay
pass on the tunnel spawner wall flagged above.

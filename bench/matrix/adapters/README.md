# bench/matrix adapters (W3.2)

An adapter supplies `runBlock(side, round, {blockFrames, warmupFrames}) -> {samples, drainMs?, metrics?, gpuString?}`
for `bench/matrix/runner.mjs runPaired()`:

- **web engines (weblood, three, babylon, playcanvas)**: follow the existing top-level-navigation protocol —
  each side is loaded as a top-level page (weblood on :8131 after `/sw-helper.html`, three on :8132; no
  two-GL-context pages), 40-frame warmup, then 200-frame blocks; per block `gl.finish()` + 1x1 `readPixels`
  drain and record `drainMs`; sample per frame = rAF callback duration (or GL/engine submit metric explicitly
  named in `metrics`). `bench/game-frame.html` / `bench/game.js` probes are the reference implementations.
- **desktop engines (bevy, native weblood)**: spawn the bench binary, parse its JSON + GPU timestamp
  (Metal/wgpu), same block/drain semantics (device poll + readback instead of gl.finish).
- **js reference**: plain JS arrays ceiling for ECS micro comparisons.

Adapter contract: identical scene/data for every side, order-balanced rounds handled by the runner, never
tune a scenario for one engine, losses are reported in `comparison` + `notes`.

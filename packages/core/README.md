# @weblood/core

weblood engine host — a thin WebGL2 host (one JS module) over a zero-import
WebAssembly kernel written in Blood. GPU instancing everywhere; deterministic
fixed-step simulation; versioned flat-memory ABI (v7).

```js
import { Weblood, ABI } from '@weblood/core';

const canvas = document.querySelector('canvas');
const w = await Weblood.load(canvas);           // fetches the packaged wl.wasm
w.resize(innerWidth, innerHeight, devicePixelRatio);
w.setCamera([0, 1, -4], [0, 0, 10], [0, 1, 0], 1.0472, 0.3, 60);
w.setKey(ABI.KEY_LEFT, true);

function frame(t) {
  w.step(1 / 60);
  for (const ev of w.drainEvents()) if (ev.type === 1) w.beep(1);
  w.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

## API surface

- `WeBlood.load(canvas, { wasmUrl?, seed? }) -> Promise<Weblood>`
- `reset(seed?)`, `step(dt)`, `render()`, `resize(cssW, cssH, dpr?)`
- `setCamera(eye, target, up, fov, near, far)`, `setKey(bit, down)`
- `enablePointerLock()`, `enableGamepad()`
- `hero(mesh, scale)`, `spawn(mesh, x, y, z, scale)` — showcase hooks
- `loadGltf(jsonUrl, binUrl)` — glTF 2.0 in the kernel (nodes, UVs, textures)
- `addTexture(url)`, `setMaterialTex(matId, slot)` — host-decoded textures
- `drainEvents()` — kernel→host events (`{type, a, b}`; 1 = collision)
- `unlockAudio()`, `beep(type)` — synthesized WebAudio
- `golden(w?, h?)` — golden-image hash for regression tests
- `ABI` — the flat-memory layout constant table (f32 offsets/strides)

Full ABI contract: see `docs/ABI.md` in the weblood repository.
Examples: tunnel runner, glTF showcase, lit scene in the repository's `examples/`.

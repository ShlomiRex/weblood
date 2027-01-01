# Recipe: orbit-camera — host OrbitControls + ECS extract

**Goal:** drive the camera with `wl_controls.OrbitControls` (drag rotate / wheel zoom / right-drag pan /
autoRotate / damping) while still rendering ECS entities through `mirrorExtract`. Fixture:
`examples/agent-recipes/orbit-camera/`.

```js
import { Weblood, ecsInit, mirrorExtract } from '../../../host/web/wl.js';
import { OrbitControls } from '../../../host/web/wl_controls.js';
const w = await Weblood.load(canvas);
const controls = new OrbitControls(canvas, { target: [0, 0, 0], dist: 9, pitch: 0.35, autoRotate: true, enableDamping: true });
const ecs = ecsInit(w, 1024);
const ids = [];                               // persistent mirror ids across frames
function frame() {
  const dt = 1 / 60;
  ecs.run(dt);
  mirrorExtract(w, ecs.extract(), ids);
  controls.update(dt);
  w.setCamera(controls.eye(), controls.target, [0, 1, 0], 1.0472, 0.1, 200);
  w.step(dt); w.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

**API facts (verified in source):** `new OrbitControls(dom, opts)` — opts `target`, `dist`/`distance`,
`pitch`, `minDistance/maxDistance`, `minPolarAngle/maxPolarAngle`, `enableRotate/Zoom/Pan`, `enableDamping`,
`dampingFactor`, `autoRotate`, `autoRotateSpeed`, `rotate/zoom/panSpeed`; methods `eye()`, `target` (array,
mutated by pan), `update(dt)`. Pass `controls.eye()` → `w.setCamera(eye, target, up, fov, near, far)`.
`PointerLockControls` and `TrackballControls` live in the same module.

**Run & verify:** open `http://127.0.0.1:8131/examples/agent-recipes/orbit-camera/index.html` (after
`/sw-helper.html` once). Probe `window.__demo`: `{frames, err: null, entities: 60, records: 60, calls <= 4,
eye: [x,y,z]}` — with `autoRotate` the `eye` values change across frames (poll twice ~2 s apart and compare).

**Pitfalls:** call `controls.update(dt)` every frame (damping/autoRotate only advance there); `controls.target`
is the live array — don't replace it; `mirrorExtract` needs a persistent `ids` array across frames (a fresh `[]`
per frame re-spawns every record).

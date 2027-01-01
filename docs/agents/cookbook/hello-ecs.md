# Recipe: hello-ecs — smallest weblood ECS scene

**Goal:** spawn 200 entities from a prefab, move them with the scheduled `move_posvel`/`drag_velocity`
systems, and draw them by mirroring the RenderExtract v1 records. Fixture: `examples/agent-recipes/hello-ecs/`.

**Minimal code (the whole loop):**

```js
import { Weblood, ecsInit } from '../../../host/web/wl.js';
const w = await Weblood.load(canvas);
const ecs = ecsInit(w, 1024);                       // world/res/events/commands + extract buffers
const C_TRANSFORM = 0, C_MESHREF = 2, C_VELOCITY = 10, PREFAB_CRATE_1B = 2;
const h = ecs.spawn(PREFAB_CRATE_1B);               // 1-based prefab id (Crate = 1 -> 2); 0 = plain
ecs.set(h, C_TRANSFORM, 0, 3.0);                    // Transform.x
ecs.add(h, C_VELOCITY); ecs.set(h, C_VELOCITY, 0, -1.5);
function frame() {
  ecs.run(1 / 60);                                  // schedule: time_tick, drag_velocity, move_posvel, [health_decay gated]
  const ex = ecs.extract();                         // header + 12-float records [mesh, material, x,y,z, qx,qy,qz,qw, sx,sy,sz]
  for (let i = 0; i < ex.count; i++) { const o = i * 12; w.setPos(i + 1, ex.rec[o + 2], ex.rec[o + 3], ex.rec[o + 4]); }
  w.setCamera([0, 5, 12], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 100);
  w.step(1 / 60); w.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```
(The full fixture mirrors `w.spawn(mesh, …)` once per record index, then `setPos/setQuat/setScale`; it also cycles
builtin meshes 0..2 and uses `i % 3` for variety.)

**Files:** `examples/agent-recipes/hello-ecs/{index.html,game.js}` (component ids from `kernel/ecs/gen/comp_ids.blood`).

**Run & verify:**
```sh
# serve repo root on :8131, open http://127.0.0.1:8131/examples/agent-recipes/hello-ecs/index.html
# probe: window.__demo -> {frames >= 100 after 10 s (throttled), err: null, entities: 200, records: 200, calls <= 4, tris ~1500}
node scripts/doctest.mjs --fast
node scripts/doc-walkthrough.mjs
```
Expected probe after ~10 s (headless): `frames ~110`, `err: null`, `entities: 200`, `records: 200`, `calls` 3, `tris` ~1548 (verified).

**Pitfalls:**
- `ecs.spawn(prefab)` is **1-based** (0 = plain entity); prefab `Crate` is 1 (0-based) → pass 2.
- Component ids/offsets come from the generated manifest — read them from `docs/agents/api/ecs.md` or
  `wl.ecs.gen.COMP_*`; do not hardcode numbers from memory when the manifest changes.
- `ecs.extract()` returns `{ n, count, rec }`; `rec` is 12 floats per record, header is 8 floats (not in `rec`).
- HealthDecay excludes entities with Velocity (query `without = ["Velocity"]`), so moving entities keep hp 100.
- Headless rAF is throttled; judge progress by `frames`, not fps.

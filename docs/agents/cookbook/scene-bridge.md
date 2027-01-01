# Recipe: scene-bridge — diffing three-like objects → ECS entities (P1.6 building block)

**Goal:** feed a plain JS list of scene objects into the ECS and let a bridge do the diffing —
spawning new keys, writing **only changed fields** (so change ticks are meaningful), despawning removed
keys. Fixture: `examples/agent-recipes/scene-bridge/`.

```js
import { SceneBridge } from '../../../host/web/wl_scene_bridge.js';
const ecs = ecsInit(w, 1024);
const bridge = new SceneBridge(ecs);
function frame() {
  const n = bridge.sync([
    { key: 'crate0', mesh: 1, material: 0, pos: [x, y, z], quat: [0, 0, 0, 1], scale: 1, visible: true, flags: 1 },
  ]);
  // ... ecs.run(dt); mirrorExtract(w, ecs.extract(), ids); w.render();
}
```

- Object descriptor: `key` (required), `mesh`, `material`, `pos` (3), `quat` (4), `scale` (number or 3),
  `visible`, `flags` (Visibility: bit0 visible, bit1 transparent, bit2 overlay).
- New keys spawn from the Crate prefab (1-based id 2); only non-default transform fields are written on creation.
- Removed keys are despawned at the end of `sync`.
- `bridge.stats` → `{ spawned, updated, despawned, fieldsWritten }`; `bridge.count()`, `bridge.handle(key)`.

**Verified (browser, fixture):** 28 moving crates → 28 entities / 28 records, **56 fields written per frame**
(x and z changed, y constant — diffing works), `30 spawned, 2 despawned` after the list shrank, 269 frames
err null, calls 3.

**Pitfalls:** keys must be stable strings (a new key = a new entity); mutating `pos`/`quat` arrays in place is
fine — the bridge snapshots them; everything goes through `ecs.set`, so ticks are stamped only for fields you
actually changed.

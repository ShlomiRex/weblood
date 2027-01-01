# Recipe: changed-ticks — states, run conditions and change ticks

**Goal:** drive `GameState` from the host and read per-component change ticks stamped by the ECS.
Fixture: `examples/agent-recipes/changed-ticks/`.

```js
import { Weblood, ecsInit } from '../../../host/web/wl.js';
const w = await Weblood.load(canvas);
const ecs = ecsInit(w, 1024);
ecs.setState(1);                         // Playing (host wrapper for wl_state_set)
const h = ecs.spawn(2);                  // 1-based prefab Crate
ecs.set(h, 0, 0, 1.5);                   // stamps Touched/Transform tick = current schedule frame
ecs.add(h, 10);                          // Velocity (id 10), default 0
function frame() {
  ecs.run(1 / 60);                       // bumps frame, runs scheduled systems; health_decay runs only when state == 1
  const changed = ecs.tick(h, 0) > lastFrame;   // host wrapper for wl_world_tick: frame of last add/set
  lastFrame = frames;                           // compare against a frame counter kept by the game
  ecs.setState(ecs.getState() === 1 ? 0 : 1);   // emits StateChanged event when it actually changes
  w.step(1 / 60); w.render();
  requestAnimationFrame(frame);
}
```

**Semantics (verified in kernel tests):**
- `add`/`set` through the ABI stamp `tick(component) = frame`; `remove`/`despawn` clear it.
- Systems that write columns directly (`move_posvel` etc.) do **not** bump ticks in P1 — only ABI
  add/set do; generated `q_<Name>_changed_{first,next,count}(w, cap, since)` filters on those ticks.
- `ecs.setState(s)` returns 1 only when the state changed; schedules with `run_if_state` skip gated
  systems (manifest: `health_decay` has `run_if_state = 1`; `ecs.run()` returns the executed count).
- `ecs.state()`/`getState()` value is the GameState resource default 0 ("Menu").

**Run & verify:** open `http://127.0.0.1:8131/examples/agent-recipes/changed-ticks/index.html` on :8131
(after `/sw-helper.html` once). Probe `window.__demo`: `{frames >= 100 after 10 s, err: null, entities >= 40,
records == entities, state 0 or 1, spawnedTotal 40..120, calls <= 4}` — spawns one crate every 30 frames while
state 1; toggles state every 240 frames. Verified: 143 frames in 12 s → entities 45, records 45, state 1, spawnedTotal 45, calls 3, err null.

**Pitfalls:** prefab ids are 1-based; `ecs.tick(h, comp)` returns 0 for dead handles/out-of-range comps;
component ids come from `docs/agents/api/ecs.md` (Touched = 12, Health = 11).

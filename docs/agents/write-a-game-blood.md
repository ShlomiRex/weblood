# Write a game with the weblood ECS (Blood-native lane A)

Status: the ECS core is live (ABI 25) but the `weblood` CLI/templates (W5) and App/Plugin builder (P1)
are not shipped yet — today you drive the ECS through `host/web/wl.js`'s `ecsInit` binding (see
`examples/28-ecs-world/game.js`) and add Blood systems through the manifest + `gen_ecs.mjs`.

## 1. Declare your world

Edit `kernel/ecs/components.toml` (or use `node scripts/gen_ecs.mjs --dir <your-project>` for a
project manifest):

```toml
[[component]]
name = "Position"
fields = ["x", "y", "z"]
default = [0.0, 0.0, 0.0]

[[component]]
name = "Velocity"
fields = ["x", "y", "z"]
default = [0.0, 0.0, 0.0]

[[query]]
name = "PosVel"
reads = ["Velocity"]
writes = ["Position"]

[[system]]
name = "move_posvel"
set = "FixedUpdate"
reads = ["Velocity"]
writes = ["Position"]
impl = "wl.ecs.systems.move_posvel"
```

Then regenerate and check:

```sh
node scripts/gen_ecs.mjs            # writes kernel/ecs/gen/{comp_ids,queries,systems}.blood
node scripts/gen_ecs.mjs --check    # CI drift gate
blood check && blood test
```

## 2. Write the system (Blood)

Systems live in `kernel/ecs/systems.blood` (or any wl.* module) with a uniform signature:

```blood
pub fn move_posvel(mut w: [f32], cap: u64, mut r: [f32], mut ev: [f32], mut q: [f32], dt: f32) {
    let cp: u64 = wl.ecs.genqueries.q_PosVel_col_Position(cap)
    let cv: u64 = wl.ecs.genqueries.q_PosVel_col_Velocity(cap)
    let s: u64 = wl.ecs.genqueries.q_PosVel_first(w, cap)
    while s < cap {
        let ip: u64 = cp + s * 3u64
        let iv: u64 = cv + s * 3u64
        w[ip] = w[ip] + w[iv] * dt
        s = wl.ecs.genqueries.q_PosVel_next(w, cap, s)
    }
    let _ = r; let _ = ev; let _ = q
}
```

Rules: no `let mut` for locals; `mut` only at call sites on slice params; array lengths literal; use
`wl.ecs.world.get/set` or the generated column bases (slot-indexed rows, stride from the manifest).

## 3. Spawn + run + render (host JS)

```js
import { Weblood, ecsInit } from '../../host/web/wl.js';
const w = await Weblood.load(canvas);
const ecs = ecsInit(w, 4096);                         // allocates world/res/events/commands + extract
const h = ecs.spawn(2);                               // 1-based prefab id (Crate = 1 -> 2); 0 = plain
ecs.set(h, 0, 0, 3.0);                                // comp 0 = Transform, field 0 = x
ecs.add(h, 10);                                       // comp 10 = Velocity
ecs.set(h, 10, 0, 2.0);                               // vx
function frame() {
  ecs.run(1 / 60);                                    // schedule: time_tick, drag, move_posvel, health
  const ex = ecs.extract();                           // header + 12-float records
  // mirror `ex.rec` into host draws with w.spawn/w.setPos/w.setQuat/w.setScale (see examples/28-ecs-world)
  w.setCamera([0, 3, 10], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 200);
  w.step(1 / 60); w.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Full working reference: `examples/28-ecs-world/` (1200 entities, 3 draw calls, extract-driven draws, 0 errors).

## 4. Verify

```sh
export PATH="$HOME/.local/blood:$PATH"
blood test
node tests/abi/abi-contract.mjs
node scripts/gen-agent-docs.mjs --check
# browser: http://127.0.0.1:8131/examples/28-ecs-world/index.html -> window.__demo
# {frames > 600, err: null, entities, records, calls, tris}
```

## 5. Benchmarks (do not tune scenarios)

- Quick micro: `node bench/matrix/stats.test.mjs` shows the stats helpers available for a harness.
- Engine suites: `bench/examples.html?proto=paired&rounds=3&blocks=20&only=<ids>` (three r160 vs weblood),
  `bench/game-frame.html?game=games-fps` (pairs games), `bench/campaign.html?engine=blood` (capacity,
  instancing, lights, VRAM). Report medians + p95 + GPU string + protocol; never quote undrained sub-ms.

## Not yet available (plan)

`weblood new/dev/build/test` CLI, templates (`3d`/`fps`/`platformer`), App/Plugin builder, change ticks
(`Added/Changed`), hooks/observers, states, AssetId handles, Inspector HUD — all in
`docs/PLAN_BEVY_TRANSITION.md` (W5, P1).

# Recipe: inspector — minimal HUD overlay (P6.5)

**Goal:** drop a read-only stats overlay on any weblood page with two lines. Fixture:
`examples/agent-recipes/inspector/`.

```js
import { InspectorHud } from '../../../host/web/wl_hud.js';
import { ecsInit } from '../../../host/web/wl.js';
const ecs = ecsInit(w, 1024);
const insp = new InspectorHud(w, ecs);       // appends a fixed <pre id="wl-hud"> to document.body
function frame() {
  // ... ecs.run / mirrorExtract / w.render ...
  insp.update();                             // call once per frame; refreshes every 10 frames
  requestAnimationFrame(frame);
}
```

**Shows:** frames, fps (EMA of rAF delta), live entities (`ecs.alive()`), extract counts with phase split
(`extract N (o<opaque> t<transparent> v<overlay>)`), render calls/triangles (`w.info().render`), JS heap
when `performance.memory` exists, plus a per-entity table of the first `opts.entities` extract records
(default 8, `entities: 0` disables): `#i m<mesh> (x,y,z) <phase>`. No wasm or kernel involvement;
`insp.destroy()` removes the element and the key listener. Press **H** to hide/show the HUD (`opts.toggleKey` changes
the key, `null` disables it); `insp.setSelect(i)` marks row `i` with ` *` and `insp.getSelect()` reads it;
**ArrowDown/ArrowUp** cycle the selection (-1 = none; `opts.navKeys: false` disables).

**Run & verify:** open `http://127.0.0.1:8131/examples/agent-recipes/inspector/index.html` (after
`/sw-helper.html` once); probe `window.__demo` and `document.getElementById('wl-hud').textContent`.
Verified headless: `frames 190  fps 25.8 / entities 200 / extract 200 (o200 t0 v0) / calls 3 tris 1620 heap 2.3MB`,
`__demo` 195 frames err null. With the entity table: `#0 m0 (3.00,-0.50,0.00) opaque`, `#1 m1 (3.40,-0.20,0.11) opaque`, … (8 rows verified). Toggle verified: before `shown` → key `h` → `hidden` → key `H` → `shown` (181 frames err null). Keyboard
selection verified: ArrowDown → `#0 … *`, ArrowDown → `#1 … *`, ArrowUp×2 → no selection.

**Pitfalls:** the fixture names its HUD instance `insp` because `hello-ecs` already uses `hud` for its own
text div; `insp.update()` must run every frame for the fps EMA to mean anything (a hidden tab throttles rAF
and the fps line shows it).

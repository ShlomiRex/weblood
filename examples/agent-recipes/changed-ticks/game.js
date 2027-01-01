// Recipe: changed-ticks — states (GameState + run_if_state) and per-component change ticks (W7.3).
// 40 initial Crate entities; while GameState == 1 (Playing) a new crate spawns every 30 frames up to 120;
// every 240 frames the state toggles 1 <-> 0 so you can read the schedule gating behavior in the probe.
import { Weblood, ecsInit } from '../../../host/web/wl.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));

const C_TRANSFORM = 0, C_MESHREF = 2, C_VELOCITY = 10, PREFAB_CRATE_1B = 2;
const ecs = ecsInit(w, 1024);
const handles = [];
function spawnCrate(i) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  const a = (i / 40) * Math.PI * 2, r = 2.5 + (i % 6) * 0.5;
  ecs.set(h, C_TRANSFORM, 0, Math.cos(a) * r); ecs.set(h, C_TRANSFORM, 1, -0.4 + (i % 3) * 0.4); ecs.set(h, C_TRANSFORM, 2, Math.sin(a) * r);
  ecs.set(h, C_MESHREF, 0, i % 3); ecs.set(h, C_MESHREF, 2, 1);
  ecs.add(h, C_VELOCITY);
  ecs.set(h, C_VELOCITY, 0, -Math.sin(a) * 1.2); ecs.set(h, C_VELOCITY, 2, Math.cos(a) * 1.2);
  handles.push(h);
}
for (let i = 0; i < 40; i++) spawnCrate(i);
ecs.setState(1);                        // Playing: health_decay (run_if_state = 1) is now scheduled
const mirrorIds = [];
let frames = 0, lastCheck = 0;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0, state: 0, changed: 0, spawnedTotal: 0 };
function frame() {
  try {
    if (frames % 30 === 0 && handles.length < 120 && ecs.getState() === 1) spawnCrate(handles.length);
    if (frames % 240 === 0 && frames > 0) ecs.setState(ecs.getState() === 1 ? 0 : 1);
    ecs.run(1 / 60);
    const ex = ecs.extract(), rec = ex.rec, cnt = ex.count;
    for (let i = 0; i < cnt; i++) {
      const o = i * 12, mesh = rec[o] | 0, x = rec[o + 2], y = rec[o + 3], z = rec[o + 4];
      let id = mirrorIds[i];
      if (id === undefined) { id = w.spawn(mesh, x, y, z, 1); mirrorIds[i] = id; }
      w.setPos(id, x, y, z); w.setScale(id, rec[o + 9], rec[o + 10], rec[o + 11]);
      w.setQuat(id, rec[o + 5], rec[o + 6], rec[o + 7], rec[o + 8]);
    }
    const t = performance.now() * 0.001;
    w.setCamera([Math.sin(t * 0.25) * 10, 4.5, Math.cos(t * 0.25) * 10], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 100);
    w.step(1 / 60); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.entities = ecs.alive(); d.records = cnt; d.state = ecs.getState(); d.spawnedTotal = handles.length;
    if (frames % 10 === 0) {
      // change ticks: Crate's Transform was stamped by ecs.set at spawn; count entities stamped after the
      // previous check frame (= freshly spawned / written through the host API this window).
      let changed = 0; for (const h of handles) if (ecs.tick(h, C_TRANSFORM) > lastCheck) changed++;
      d.changed = changed; lastCheck = frames;
      const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles;
      hud.textContent = `changed-ticks — state ${d.state}, ${d.entities} entities, ${d.changed} changed/10f, calls ${ri.calls}, frames ${frames}`;
    }
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

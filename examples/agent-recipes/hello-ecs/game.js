// Recipe: hello-ecs — smallest weblood ECS scene (W7.3 fixture).
// 200 prefab Crate entities; schedule moves them (move_posvel + drag); host mirrors RenderExtract v1 records.
import { Weblood, ecsInit } from '../../../host/web/wl.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
addEventListener('resize', () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2)));

const C_TRANSFORM = 0, C_MESHREF = 2, C_VELOCITY = 10, PREFAB_CRATE_1B = 2;   // ids from kernel/ecs/gen/comp_ids.blood
const ecs = ecsInit(w, 1024);
for (let i = 0; i < 200; i++) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  const a = (i / 200) * Math.PI * 2, r = 3 + (i % 8) * 0.4;
  ecs.set(h, C_TRANSFORM, 0, Math.cos(a) * r); ecs.set(h, C_TRANSFORM, 1, -0.5 + (i % 4) * 0.3); ecs.set(h, C_TRANSFORM, 2, Math.sin(a) * r);
  ecs.set(h, C_MESHREF, 0, i % 3); ecs.set(h, C_MESHREF, 1, 0); ecs.set(h, C_MESHREF, 2, 1);
  ecs.add(h, C_VELOCITY);
  ecs.set(h, C_VELOCITY, 0, -Math.sin(a) * 1.5); ecs.set(h, C_VELOCITY, 2, Math.cos(a) * 1.5);
}
const mirrorIds = [];
let frames = 0;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0 };
function frame() {
  try {
    ecs.run(1 / 60);
    const ex = ecs.extract(), rec = ex.rec, cnt = ex.count;
    for (let i = 0; i < cnt; i++) {
      const o = i * 12;
      const mesh = rec[o] | 0, x = rec[o + 2], y = rec[o + 3], z = rec[o + 4];
      let id = mirrorIds[i];
      if (id === undefined) { id = w.spawn(mesh, x, y, z, 1); mirrorIds[i] = id; }
      w.setPos(id, x, y, z);
      w.setQuat(id, rec[o + 5], rec[o + 6], rec[o + 7], rec[o + 8]);
      w.setScale(id, rec[o + 9], rec[o + 10], rec[o + 11]);
    }
    const t = performance.now() * 0.001;
    w.setCamera([Math.sin(t * 0.3) * 12, 5, Math.cos(t * 0.3) * 12], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 100);
    w.step(1 / 60); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.entities = ecs.alive(); d.records = cnt;
    if (frames % 10 === 0) { const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles; hud.textContent = `hello-ecs — ${d.entities} entities, ${cnt} records, calls ${ri.calls}, frames ${frames}`; }
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

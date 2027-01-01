// Examples 28 — ECS world demo (P0.9): entities are spawned/updated/iterated by the generated
// ECS (world + columns + queries + schedule), the frame is built by RenderExtract v1, and the
// host only reads the extract packet to mirror records into engine draws.
import { Weblood, ecsInit } from '../../host/web/wl.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
const DPR = () => Math.min(devicePixelRatio || 1, 2);
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, DPR());
addEventListener('resize', () => w.resize(innerWidth, innerHeight, DPR()));

// Generated ids (kernel/ecs/gen/comp_ids.blood): Transform=0, MeshRef=2, Visibility=4,
// Velocity=10; prefab Crate=1 (0-based) -> 1-based 2 for wl_world_spawn_bundle.
const C_TRANSFORM = 0, C_MESHREF = 2, C_VIS = 4, C_VELOCITY =10;
const PREFAB_CRATE_1B = 2;
const ecs = ecsInit(w, 4096);
const N = 1200;
const handles = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  handles[i] = h;
  const a = (i / N) * Math.PI * 2, r = 6 + (i % 24) * 0.6;
  ecs.set(h, C_TRANSFORM, 0, Math.cos(a) * r);       // x
  ecs.set(h, C_TRANSFORM, 1, -0.6 + (i % 8) * 0.5);  // y
  ecs.set(h, C_TRANSFORM, 2, Math.sin(a) * r);       // z
  const s = 0.35 + (i % 5) * 0.06;
  ecs.set(h, C_TRANSFORM, 7, s); ecs.set(h, C_TRANSFORM, 8, s); ecs.set(h, C_TRANSFORM, 9, s);
  ecs.set(h, C_MESHREF, 0, i % 3);                   // mesh 0..2 (kernel builtin meshes)
  ecs.set(h, C_MESHREF, 1, 0);                       // material 0
  ecs.set(h, C_MESHREF, 2, 1);                       // visible
  ecs.add(h, C_VELOCITY);
  ecs.set(h, C_VELOCITY, 0, -Math.sin(a) * 2.0);     // tangential-ish velocity (FixedUpdate moves)
  ecs.set(h, C_VELOCITY, 1, 0);
  ecs.set(h, C_VELOCITY, 2, Math.cos(a) * 2.0);
}
const mirrors = new Int32Array(0); // host entity ids per record (grown lazily)
let mirrorCount = 0;
const mirrorIds = [];
let frames = 0, cpuSum = 0, cpuN = 0, lastT = performance.now();
window.__demo = { frames: 0, err: null, entities: 0, calls: 0, tris: 0, records: 0 };
hud.textContent = '';

function frame() {
  try {
    const t0 = performance.now();
    ecs.run(1 / 60);                                   // time_tick, drag_velocity, move_posvel, health_decay
    const ex = ecs.extract();                          // RenderExtract v1 packet
    const rec = ex.rec, RC = 12, cnt = ex.count;
    for (let i = 0; i < cnt; i++) {
      const o = i * RC;
      const mesh = rec[o] | 0, x = rec[o + 2], y = rec[o + 3], z = rec[o + 4];
      const qx = rec[o + 5], qy = rec[o + 6], qz = rec[o + 7], qw = rec[o + 8];
      const sx = rec[o + 9], sy = rec[o + 10], sz = rec[o + 11];
      let id = mirrorIds[i];
      if (id === undefined) { id = w.spawn(mesh, x, y, z, 1); mirrorIds[i] = id; }
      w.setPos(id, x, y, z);
      w.setQuat(id, qx, qy, qz, qw);
      w.setScale(id, sx, sy, sz);
    }
    const t = performance.now() * 0.001;
    w.setCamera([Math.sin(t * 0.25) * 26, 9.5, Math.cos(t * 0.25) * 26], [0, 0, 0], [0, 1, 0], 1.0472, 0.1, 200);
    w.step(1 / 60);
    const calls = w.render();
    frames++;
    cpuSum += performance.now() - t0; cpuN++;
    const d = window.__demo;
    d.frames = frames; d.entities = ecs.alive(); d.records = cnt; d.info = w.info().render;
    d.cpu = +(cpuSum / cpuN).toFixed(3);
    if (frames % 10 === 0) {
      const i = w.info().render;
      d.calls = i.calls; d.tris = i.triangles;
      hud.textContent = '28-ecs-world — ' + d.entities + ' ECS entities, ' + cnt + ' extract records\n' +
        'calls ' + i.calls + '  tris ' + i.triangles + '  cpu ' + d.cpu + ' ms  frames ' + frames;
    }
  } catch (err) {
    const d = window.__demo; d.err = String(err && (err.stack || err)); hud.textContent = 'ERROR: ' + d.err;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

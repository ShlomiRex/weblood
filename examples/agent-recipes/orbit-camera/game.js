// Recipe: orbit-camera — wl_controls OrbitControls + ECS RenderExtract (W7.3).
// Drag to rotate, wheel to zoom, right-drag to pan; autoRotate keeps the camera moving in the probe.
import { Weblood, ecsInit, mirrorExtract } from '../../../host/web/wl.js';
import { OrbitControls } from '../../../host/web/wl_controls.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));

const controls = new OrbitControls(canvas, { target: [0, 0, 0], dist: 9, pitch: 0.35, autoRotate: true, autoRotateSpeed: 0.6, enableDamping: true });
const C_TRANSFORM = 0, C_MESHREF = 2, C_VELOCITY = 10, PREFAB_CRATE_1B = 2;
const ecs = ecsInit(w, 1024);
for (let i = 0; i < 60; i++) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  const a = (i / 60) * Math.PI * 2, r = 1.5 + (i % 5) * 0.7;
  ecs.set(h, C_TRANSFORM, 0, Math.cos(a) * r); ecs.set(h, C_TRANSFORM, 1, -0.5 + (i % 3) * 0.5); ecs.set(h, C_TRANSFORM, 2, Math.sin(a) * r);
  ecs.set(h, C_MESHREF, 0, i % 3); ecs.set(h, C_MESHREF, 2, 1);
  ecs.add(h, C_VELOCITY);
  ecs.set(h, C_VELOCITY, 0, -Math.sin(a) * 0.6); ecs.set(h, C_VELOCITY, 2, Math.cos(a) * 0.6);
}
const mirrorIds = [];
let frames = 0, lastEye = null;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0, eye: null };
function frame(now) {
  try {
    const dt = 1 / 60;
    ecs.run(dt);
    const ex = ecs.extract();
    mirrorExtract(w, ex, mirrorIds);
    controls.update(dt);
    const eye = controls.eye();
    w.setCamera(eye, controls.target, [0, 1, 0], 1.0472, 0.1, 200);
    w.step(dt); w.render();
    frames++;
    const d = window.__demo; d.frames = frames; d.entities = ecs.alive(); d.records = ex.count; d.eye = eye.map((v) => +v.toFixed(2));
    if (frames % 10 === 0) { const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles; hud.textContent = `orbit-camera — ${d.entities} entities, eye ${d.eye.join(',')}, calls ${ri.calls}, frames ${frames}`; }
    lastEye = eye;
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

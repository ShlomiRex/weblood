// __NAME__ — first-person starter: PointerLockControls + ECS crates (templates/fps).
import { Weblood, ecsInit, mirrorExtract } from '../../host/web/wl.js';
import { PointerLockControls } from '../../host/web/wl_controls.js';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
canvas.width = innerWidth; canvas.height = innerHeight;
const w = await Weblood.load(canvas);
w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
const controls = new PointerLockControls(canvas, { pos: [0, 1.6, 8], speed: 5 });
const keys = {};
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

const C_TRANSFORM = 0, C_MESHREF = 2, PREFAB_CRATE_1B = 2;
const ecs = ecsInit(w, 1024);
// simple arena: a ring of crates + a floor of wider crates
for (let i = 0; i < 48; i++) {
  const h = ecs.spawn(PREFAB_CRATE_1B);
  const a = (i / 48) * Math.PI * 2, r = 6 + (i % 4) * 1.5;
  ecs.set(h, C_TRANSFORM, 0, Math.cos(a) * r); ecs.set(h, C_TRANSFORM, 1, 0.5 + (i % 3) * 0.5); ecs.set(h, C_TRANSFORM, 2, Math.sin(a) * r);
  ecs.set(h, C_MESHREF, 0, i % 3); ecs.set(h, C_MESHREF, 2, 1);
}
const mirrorIds = [];
let frames = 0;
window.__demo = { frames: 0, err: null, entities: 0, records: 0, calls: 0, tris: 0, pos: null, yaw: 0 };
function frame() {
  try {
    const dt = 1 / 60;
    controls.update(dt, { w: keys.w || keys.arrowup, s: keys.s || keys.arrowdown, a: keys.a || keys.arrowleft, d: keys.d || keys.arrowright });
    ecs.run(dt);
    const ex = ecs.extract();
    mirrorExtract(w, ex, mirrorIds);
    w.setCamera(controls.eye(), controls.target(), [0, 1, 0], 1.0472, 0.1, 200);
    w.step(dt); w.render();
    frames++;
    const st = controls.state(), d = window.__demo;
    d.frames = frames; d.entities = ecs.alive(); d.records = ex.count; d.pos = st.pos.map((v) => +v.toFixed(2)); d.yaw = +st.yaw.toFixed(3);
    if (frames % 10 === 0) { const ri = w.info().render; d.calls = ri.calls; d.tris = ri.triangles; hud.textContent = `__NAME__ — click to look · WASD to move · ${d.entities} crates · pos ${d.pos.join(',')} · frames ${frames}`; }
  } catch (err) { window.__demo.err = String(err && (err.stack || err)); hud.textContent = 'ERROR ' + window.__demo.err; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

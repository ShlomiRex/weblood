// Phase 4.2 demo — sun shadow map on the ported instancing scene (1 000 Suzanne
// instances on a ground quad). Key S toggles shadows.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.02, 0.03).setFog(300, 0.02, 0.02, 0.03).setAmbient(0.35, 0.35, 0.4);
const first = w.meshCount;
await w.loadGltf('../08-instanced-suzanne/model.gltf', '../08-instanced-suzanne/model.bin');
// ground: builtin quad mesh (id 2) scaled up
w.spawn(2, 0, -6, 0, 70);
let a = 1337;
const rng = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
for (let i = 0; i < 1000; i++) {
  const x = rng() * 40 - 20, y = rng() * 40 - 20, z = rng() * 40 - 20;
  let qx = rng() * 2 - 1, qy = rng() * 2 - 1, qz = rng() * 2 - 1, qw = rng() * 2 - 1;
  const l = Math.hypot(qx, qy, qz, qw) || 1; qx /= l; qy /= l; qz /= l; qw /= l;
  const id = w.spawn(first, x, y, z, rng());
  w.setQuat(id, qx, qy, qz, qw);
  const c = 0.55 + rng() * 0.45; w.setTint(id, c * 0.9, c * 0.85, c);
}
let shadows = true;
w.setShadows(true, 1024);
addEventListener('keydown', e => { if (e.key === 's' || e.key === 'S') { shadows = !shadows; w.setShadows(shadows, 1024); } });
const orbit = makeOrbit(canvas, { yaw: 0.6, pitch: 0.25, dist: 46, minD: 5, maxD: 200 });
let frames = 0, t0 = performance.now();
function frame() {
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 70 * Math.PI / 180, 1, 400);
  w.render();
  frames++;
  window.__demo = { frames, shadows, vis: w.state[ABI.H_VISIBLE] };
  if ((frames & 15) === 0) { hud.textContent = `weblood · phase 4.2 shadows (${shadows ? 'ON' : 'off'}) — sun shadow map 1024², 2×2 PCF, ${w.state[ABI.H_VISIBLE] | 0} instances\npress S to toggle shadows   drag = orbit   wheel = zoom   cpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms`; t0 = performance.now(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

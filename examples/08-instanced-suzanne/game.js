// Port of three.js webgl_instancing_performance: 1 000 Suzanne instances with
// the example's randomizeMatrix() transforms; camera fov 70, slow auto-orbit.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.02, 0.03);
w.setFog(150, 0.02, 0.02, 0.03);
w.setAmbient(0.4, 0.4, 0.45);
const first = w.meshCount;
await w.loadGltf('./model.gltf', './model.bin');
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
const orbit = makeOrbit(canvas, { yaw: 0, pitch: 0.2, dist: 46, minD: 5, maxD: 120 });
let frames = 0, t0 = performance.now();
function frame() {
  orbit.yaw += 0.002;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 70 * Math.PI / 180, 1, 200);
  w.render();
  frames++;
  if ((frames & 15) === 0) { hud.textContent = `weblood · webgl_instancing_performance port (1 000 Suzanne instances) — ABI ${w.abi}\ncpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms   visible ${w.state[ABI.H_VISIBLE] | 0}   (drag = orbit, wheel = zoom)`; t0 = performance.now(); }
  window.__demo = { frames, visible: w.state[ABI.H_VISIBLE] };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

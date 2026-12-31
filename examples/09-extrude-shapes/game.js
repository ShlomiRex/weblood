// Port of three.js webgl_geometry_extrude_shapes: red closed-spline tube, orange
// zig-zag spline tube, bevelled extrusion; camera (0,0,500) fov 45.
import { Weblood, ABI } from '../../host/web/wl.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const fit = () => w.resize(innerWidth, innerHeight, dpr());
fit(); addEventListener('resize', fit);
w.setClear(0x22 / 255, 0x22 / 255, 0x22 / 255);
w.setFog(1500, 0x22 / 255, 0x22 / 255, 0x22 / 255);
w.setAmbient(0.35, 0.35, 0.35);
const meta = await (await fetch('./meta.json')).json();
const first = w.meshCount;
await w.loadGltf('./model.gltf', './model.bin');
meta.positions.forEach((p, i) => { const id = w.spawn(first + i, p[0], p[1], p[2], 1); const c = meta.tints[i]; w.setTint(id, c[0], c[1], c[2]); });
const orbit = makeOrbit(canvas, { yaw: 0.6, pitch: 0.15, dist: 520, minD: 150, maxD: 1200 });
let frames = 0, t0 = performance.now();
function frame() {
  orbit.yaw += 0.0015;
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 1, 2000);
  w.render();
  frames++;
  if ((frames & 15) === 0) { hud.textContent = `weblood · webgl_geometry_extrude_shapes port — ABI ${w.abi}\ncpu/frame ${((performance.now() - t0) / 16).toFixed(3)} ms   visible ${w.state[ABI.H_VISIBLE] | 0}   (drag = orbit, wheel = zoom)`; t0 = performance.now(); }
  window.__demo = { frames, visible: w.state[ABI.H_VISIBLE] };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

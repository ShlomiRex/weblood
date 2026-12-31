// weblood example 39 — material kind "standard" on a runtime torusKnot (Phase-2 corpus page).
import { Weblood } from '../../host/web/wl.js';
import * as G from '../../host/web/wl_geo.js';
import { makeOrbit } from '../orbit.js';
const canvas = document.getElementById('c'), hud = document.getElementById('hud');
const w = await Weblood.load(canvas, { wasmUrl: '../../host/web/wl.wasm' });
const fit = () => w.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
fit(); addEventListener('resize', fit);
w.setClear(0.02, 0.025, 0.04); w.setAmbient(0.45, 0.48, 0.55);
w.setSky({ top: [0.07, 0.11, 0.26], horizon: [0.45, 0.38, 0.36], ground: [0.04, 0.04, 0.05], sunDir: [-0.4, 0.25, -0.9], sunColor: [1.0, 0.7, 0.4], sunSize: 0.9994 });
w.setDirectionalLight({ pos: [4, 6, 5], target: [0, 0, 0], color: [1.0, 0.94, 0.85], intensity: 1.2 });
const mesh = w.addGeometry(G.torusKnot(0.55, 0.2, 48, 8), { color: [0.35, 0.8, 0.55], kind: 'standard', mat: { metalness: 0.7, roughness: 0.35 } });
const ent = w.spawn(mesh, 0, 0.2, 0, 1.3);
const orbit = makeOrbit(canvas, { yaw: 1.5, pitch: 0.35, dist: 5.2, minD: 2, maxD: 20, target: [0, 0.2, 0] });
let frames = 0;
function frame() {
  frames++;
  const t = frames * 0.012;
  if (!window.__staticRot) w.setQuat(ent, 0, Math.sin(t), 0, Math.cos(t));
  w.setCamera(orbit.eye(), orbit.target, [0, 1, 0], 45 * Math.PI / 180, 0.1, 200);
  w.render();
  window.__demo = { frames, kind: 'standard', geo: 'torusKnot', calls: w.info().render.calls, tris: w.info().render.triangles };
  hud.textContent = `weblood · example 39 — kind ${'standard'} · torusKnot · metal 0.7 / rough 0.35\ncalls ${w.info().render.calls} · tris ${w.info().render.triangles}   drag = orbit`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
